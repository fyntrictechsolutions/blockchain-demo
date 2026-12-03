from rest_framework import serializers
from .models import Product, Batch
from chain.models import ChainTx

ETHERSCAN_TX_URL = "https://sepolia.etherscan.io/tx/"


def with_0x(value):
    # The database stores the hash without 0x, the blockchain uses it with 0x
    if value and not value.startswith('0x'):
        return '0x' + value
    return value


class ProductSerializer(serializers.ModelSerializer):
    # Read-only list of this product's batches (for the shop pages)
    batches = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = '__all__'
        read_only_fields = ['product_company']

    def get_batches(self, product):
        result = []

        for batch in product.batches.all():
            # Latest certificate (uses the prefetched documents)
            documents = sorted(
                batch.documents.all(),
                key=lambda doc: doc.document_uploaded_at,
                reverse=True
            )
            document = documents[0] if documents else None

            # Registration transaction (uses the prefetched transactions)
            register_txs = sorted(
                [
                    tx for tx in batch.chain_transactions.all()
                    if tx.chain_tx_kind == ChainTx.TransactionType.REGISTER_BATCH
                ],
                key=lambda tx: tx.chain_tx_created_at,
                reverse=True
            )
            register_tx = register_txs[0] if register_txs else None

            result.append({
                'batch_id': batch.batch_id,
                'batch_code': batch.batch_code,
                'quantity': batch.batch_quantity,
                'manufacturing_date': batch.batch_manufacturing_date,
                'current_holder': batch.batch_current_holder.company_name,
                'certificate_hash': with_0x(document.document_sha256) if document else None,
                'tx_hash': register_tx.chain_tx_hash if register_tx else None,
                'tx_status': register_tx.chain_tx_status if register_tx else None,
                'etherscan_url': (
                    ETHERSCAN_TX_URL + register_tx.chain_tx_hash
                    if register_tx and register_tx.chain_tx_hash else None
                ),
                # True when the registration is confirmed on Sepolia.
                # The hash comparison itself is done in the browser.
                'on_chain_verified': bool(
                    register_tx
                    and register_tx.chain_tx_status == ChainTx.TransactionStatus.CONFIRMED
                ),
            })

        return result


class BatchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Batch
        fields = '__all__'