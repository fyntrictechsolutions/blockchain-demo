import json
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
import tempfile
from unittest.mock import MagicMock, Mock, patch

from django.test import SimpleTestCase
from django.urls import reverse
from rest_framework.test import APITestCase
from web3.exceptions import TransactionNotFound

from accounts.models import Company, User
from catalog.models import Batch, Product, ProductGrade
from .models import ChainTx
from .services import (
    _load_contract_abi,
    _normalize_private_key,
    check_transaction_receipt,
    normalize_transaction_hash,
)


class ChainTransactionAccessTests(APITestCase):
    def setUp(self):
        self.company = Company.objects.create(
            company_name='Transaction Manufacturer',
            company_type=Company.CompanyType.MANUFACTURER,
        )
        self.other_company = Company.objects.create(
            company_name='Other Manufacturer',
            company_type=Company.CompanyType.MANUFACTURER,
        )
        self.manufacturer = User.objects.create_user(
            username='transaction_manufacturer',
            email='transaction_manufacturer@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
            company=self.company,
        )
        self.other_manufacturer = User.objects.create_user(
            username='other_manufacturer',
            email='other_manufacturer@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
            company=self.other_company,
        )
        product = Product.objects.create(
            product_company=self.company,
            product_name='Transaction Steel',
        )
        grade = ProductGrade.objects.create(
            grade_product=product,
            grade_name='Fe500',
            grade_price_per_tonne=Decimal('50000.00'),
        )
        batch = Batch.objects.create(
            batch_code='CHAIN-BATCH-1',
            batch_product=product,
            batch_grade=grade,
            batch_quantity=Decimal('5.00'),
            batch_current_holder=self.company,
        )
        self.transaction = ChainTx.objects.create(
            chain_tx_batch=batch,
            chain_tx_kind=ChainTx.TransactionType.REGISTER_BATCH,
            chain_tx_from_company=self.company,
            chain_tx_hash='1' * 64,
        )
        self.owner = User.objects.create_superuser(
            username='transaction_owner',
            email='transaction_owner@example.test',
            password='StrongPass123!',
            role=User.Role.ADMIN,
        )

    @patch('chain.views.check_transaction_receipt')
    def test_manufacturer_transaction_history_is_company_scoped(self, check_receipt):
        check_receipt.return_value = {'status': 'PENDING', 'block_number': None}
        endpoint = reverse('chain-transaction-list')
        self.client.force_authenticate(user=self.manufacturer)
        response = self.client.get(endpoint)

        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['id'] for item in response.data], [self.transaction.chain_tx_id])

        self.client.force_authenticate(user=self.other_manufacturer)
        self.assertEqual(self.client.get(endpoint).data, [])

    @patch('chain.views.check_transaction_receipt')
    def test_transaction_history_refreshes_pending_receipt_status(self, check_receipt):
        check_receipt.return_value = {'status': 'CONFIRMED', 'block_number': 101}
        self.client.force_authenticate(user=self.manufacturer)

        response = self.client.get(reverse('chain-transaction-list'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data[0]['status'], ChainTx.TransactionStatus.CONFIRMED)
        self.assertEqual(response.data[0]['block_number'], 101)
        self.transaction.refresh_from_db()
        self.assertEqual(self.transaction.chain_tx_status, ChainTx.TransactionStatus.CONFIRMED)
        self.assertEqual(self.transaction.chain_tx_block_number, 101)

    @patch('chain.views.check_transaction_receipt')
    def test_transaction_status_is_limited_to_associated_manufacturer_or_owner(
        self,
        check_receipt,
    ):
        check_receipt.return_value = {'status': 'CONFIRMED', 'block_number': 9}
        endpoint = f'/api/chain/transactions/0x{self.transaction.chain_tx_hash}/'

        self.client.force_authenticate(user=self.other_manufacturer)
        self.assertEqual(self.client.get(endpoint).status_code, 403)

        self.client.force_authenticate(user=self.manufacturer)
        response = self.client.get(endpoint)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], ChainTx.TransactionStatus.CONFIRMED)
        self.transaction.refresh_from_db()
        self.assertEqual(self.transaction.chain_tx_block_number, 9)

        self.client.force_authenticate(user=self.owner)
        self.assertEqual(self.client.get(endpoint).status_code, 200)


class PrivateKeyNormalizationTests(SimpleTestCase):
    def test_strips_surrounding_whitespace_and_optional_prefix(self):
        private_key = '0' * 64

        self.assertEqual(
            _normalize_private_key(f' \t0x{private_key}\r\n'),
            private_key,
        )

    def test_accepts_key_without_prefix(self):
        private_key = '0' * 64

        self.assertEqual(_normalize_private_key(private_key), private_key)

    def test_rejects_twenty_byte_value_without_echoing_it(self):
        private_key = 'a' * 40

        with self.assertRaises(RuntimeError) as raised:
            _normalize_private_key(private_key)

        self.assertIn('received 40 characters', str(raised.exception))
        self.assertNotIn(private_key, str(raised.exception))

    def test_rejects_non_hex_characters(self):
        with self.assertRaises(RuntimeError):
            _normalize_private_key('g' * 64)


class TransactionReceiptTests(SimpleTestCase):
    @patch('chain.services.Web3')
    @patch('chain.services.os.getenv', return_value='https://rpc.invalid')
    def test_successful_receipt_is_confirmed(self, _getenv, web3_factory):
        web3 = web3_factory.return_value
        web3.eth.chain_id = 11155111
        web3.eth.get_transaction_receipt.return_value = SimpleNamespace(
            status=1,
            blockNumber=12262116,
        )

        result = check_transaction_receipt('0x' + 'a' * 64)

        self.assertEqual(result, {'status': 'CONFIRMED', 'block_number': 12262116})
        web3.eth.get_transaction_receipt.assert_called_once_with('0x' + 'a' * 64)

    @patch('chain.services.Web3')
    @patch('chain.services.os.getenv', return_value='https://rpc.invalid')
    def test_failed_receipt_is_failed(self, _getenv, web3_factory):
        web3 = web3_factory.return_value
        web3.eth.chain_id = 11155111
        web3.eth.get_transaction_receipt.return_value = SimpleNamespace(
            status=0,
            blockNumber=9,
        )

        self.assertEqual(
            check_transaction_receipt('b' * 64),
            {'status': 'FAILED', 'block_number': 9},
        )

    @patch('chain.services.Web3')
    @patch('chain.services.os.getenv', return_value='https://rpc.invalid')
    def test_missing_receipt_remains_pending(self, _getenv, web3_factory):
        web3 = web3_factory.return_value
        web3.eth.chain_id = 11155111
        web3.eth.get_transaction_receipt.side_effect = TransactionNotFound('not found')

        self.assertEqual(
            check_transaction_receipt('c' * 64),
            {'status': 'PENDING', 'block_number': None},
        )

    def test_transaction_hash_normalizes_optional_prefix(self):
        transaction_hash = 'A' * 64

        self.assertEqual(
            normalize_transaction_hash(' 0x' + transaction_hash + ' '),
            'a' * 64,
        )

    def test_transaction_hash_rejects_invalid_length(self):
        with self.assertRaisesRegex(ValueError, '64 hexadecimal characters'):
            normalize_transaction_hash('a' * 40)


class ContractAbiLoadingTests(SimpleTestCase):
    def test_loads_project_abi_and_required_functions(self):
        abi = _load_contract_abi()

        self.assertIsInstance(abi, list)
        function_names = {
            entry['name']
            for entry in abi
            if entry.get('type') == 'function'
        }
        self.assertTrue({
            'registerBatch',
            'getBatch',
            'verifyDocument',
            'transferCustody',
            'owner',
        }.issubset(function_names))
        transfer_function = next(
            entry
            for entry in abi
            if entry.get('type') == 'function'
            and entry.get('name') == 'transferCustody'
        )
        self.assertEqual(
            [argument['type'] for argument in transfer_function['inputs']],
            ['string', 'string', 'string', 'uint256'],
        )

    def test_missing_abi_file_raises_configuration_error(self):
        with tempfile.TemporaryDirectory() as directory:
            missing_path = Path(directory) / 'MaterialPassport.json'

            with self.assertRaisesRegex(RuntimeError, 'was not found'):
                _load_contract_abi(missing_path)

    def test_invalid_json_raises_configuration_error(self):
        with tempfile.TemporaryDirectory() as directory:
            invalid_path = Path(directory) / 'MaterialPassport.json'
            invalid_path.write_text('{invalid json', encoding='utf-8')

            with self.assertRaisesRegex(RuntimeError, 'invalid JSON'):
                _load_contract_abi(invalid_path)

    def test_non_list_abi_raises_configuration_error(self):
        with tempfile.TemporaryDirectory() as directory:
            invalid_path = Path(directory) / 'MaterialPassport.json'
            invalid_path.write_text(json.dumps({'abi': []}), encoding='utf-8')

            with self.assertRaisesRegex(RuntimeError, 'JSON array'):
                _load_contract_abi(invalid_path)

    def test_missing_required_functions_raises_configuration_error(self):
        with tempfile.TemporaryDirectory() as directory:
            incomplete_path = Path(directory) / 'MaterialPassport.json'
            incomplete_path.write_text(json.dumps([]), encoding='utf-8')

            with self.assertRaisesRegex(
                RuntimeError,
                'registerBatch, transferCustody',
            ):
                _load_contract_abi(incomplete_path)

    def test_transfer_custody_requires_deployed_four_argument_signature(self):
        abi = _load_contract_abi()
        transfer_function = next(
            entry
            for entry in abi
            if entry.get('type') == 'function'
            and entry.get('name') == 'transferCustody'
        )
        transfer_function['inputs'] = transfer_function['inputs'][:2]

        with tempfile.TemporaryDirectory() as directory:
            outdated_path = Path(directory) / 'MaterialPassport.json'
            outdated_path.write_text(json.dumps(abi), encoding='utf-8')

            with self.assertRaisesRegex(RuntimeError, 'transferCustody\\(string'):
                _load_contract_abi(outdated_path)


class TransferCustodyServiceTests(SimpleTestCase):
    @patch('chain.services._get_live_config')
    def test_transfer_custody_uses_all_arguments_and_integer_order_id(self, get_config):
        web3, account, contract = MagicMock(), MagicMock(), MagicMock()
        get_config.return_value = (web3, account, contract)
        account.address = '0x' + '1' * 40
        account.key = b'private-key'
        web3.eth.get_transaction_count.return_value = 5
        web3.eth.estimate_gas.return_value = 30000
        web3.eth.account.sign_transaction.return_value = SimpleNamespace(
            raw_transaction=b'signed-transaction',
        )
        web3.eth.send_raw_transaction.return_value = bytes.fromhex('a' * 64)
        contract_function = Mock()
        contract_function.build_transaction.return_value = {
            'from': account.address,
            'nonce': 5,
        }
        contract.functions.transferCustody = Mock(return_value=contract_function)

        from .services import transfer_custody_on_chain

        tx_hash = transfer_custody_on_chain(
            batch_code='BATCH-ONE',
            from_party='Manufacturer One',
            to_party='Buyer One',
            order_id=23,
        )

        self.assertEqual(tx_hash, 'a' * 64)
        contract.functions.transferCustody.assert_called_once_with(
            'BATCH-ONE',
            'Manufacturer One',
            'Buyer One',
            23,
        )
        self.assertIs(type(contract.functions.transferCustody.call_args.args[3]), int)

    @patch('chain.services._get_live_config')
    def test_transfer_custody_rejects_string_order_id(self, get_config):
        from .services import transfer_custody_on_chain

        with self.assertRaisesRegex(ValueError, 'uint256 integer'):
            transfer_custody_on_chain(
                'BATCH-ONE',
                'Manufacturer One',
                'Buyer One',
                '23',
            )

        get_config.assert_not_called()
