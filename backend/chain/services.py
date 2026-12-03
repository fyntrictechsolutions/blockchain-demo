import hashlib
import json
import os
import time
import uuid
from pathlib import Path

try:
    from web3 import Web3
except ImportError:
    Web3 = None

# ABI file location: chain/abi/MaterialPassport.json
ABI_PATH = Path(__file__).resolve().parent / "abi" / "MaterialPassport.json"

# Mock mode is used only when NONE of these values are set in .env
LIVE_ENV_NAMES = (
    "SEPOLIA_RPC_URL",
    "PLATFORM_WALLET_PRIVATE_KEY",
    "CONTRACT_ADDRESS",
)


def hash_file(uploaded_file):
    sha256 = hashlib.sha256()
    uploaded_file.seek(0)
    for chunk in uploaded_file.chunks():
        sha256.update(chunk)
    uploaded_file.seek(0)
    return "0x" + sha256.hexdigest()


def _is_mock_mode():
    # If some values are set and some are missing, we stay in live mode
    # so that _get_live_config() shows the missing names.
    return not any(os.getenv(name) for name in LIVE_ENV_NAMES)


def _make_mock_tx_hash():
    return "0x" + uuid.uuid4().hex + uuid.uuid4().hex


def _load_abi():
    # 1) CONTRACT_ABI_JSON in .env (if set), 2) otherwise the ABI file
    abi_json = os.getenv("CONTRACT_ABI_JSON")
    if abi_json:
        try:
            abi = json.loads(abi_json)
        except json.JSONDecodeError as exc:
            raise RuntimeError("CONTRACT_ABI_JSON is not valid JSON.") from exc
    else:
        if not ABI_PATH.exists():
            raise RuntimeError(f"ABI file not found at {ABI_PATH}")
        try:
            abi = json.loads(ABI_PATH.read_text(encoding="utf-8"))
        except json.JSONDecodeError as exc:
            raise RuntimeError("MaterialPassport.json is not valid JSON.") from exc

    if not isinstance(abi, list):
        raise RuntimeError("The contract ABI must be a JSON array.")
    return abi


def _get_live_config():
    rpc_url = os.getenv("SEPOLIA_RPC_URL")
    private_key = os.getenv("PLATFORM_WALLET_PRIVATE_KEY")
    contract_address = os.getenv("CONTRACT_ADDRESS")

    missing = [
        name for name, value in (
            ("SEPOLIA_RPC_URL", rpc_url),
            ("PLATFORM_WALLET_PRIVATE_KEY", private_key),
            ("CONTRACT_ADDRESS", contract_address),
        ) if not value
    ]
    if missing:
        raise RuntimeError("Blockchain configuration is incomplete. Missing: " + ", ".join(missing))
    if Web3 is None:
        raise RuntimeError("The web3 package is not installed.")

    abi = _load_abi()

    w3 = Web3(Web3.HTTPProvider(rpc_url))
    if not w3.is_address(contract_address):
        raise RuntimeError("CONTRACT_ADDRESS is not a valid Ethereum address.")
    if w3.eth.chain_id != 11155111:
        raise RuntimeError(f"RPC is connected to chain ID {w3.eth.chain_id}; expected Sepolia chain ID 11155111.")

    account = w3.eth.account.from_key(private_key)
    contract = w3.eth.contract(address=w3.to_checksum_address(contract_address), abi=abi)
    return w3, account, contract


def register_batch_on_chain(batch_code: str, doc_hash: str) -> str:
    if _is_mock_mode():
        mock_tx_hash = _make_mock_tx_hash()
        print(f"[BLOCKCHAIN DEV] Registered batch '{batch_code}' with doc_hash '{doc_hash}'")
        print(f"[BLOCKCHAIN DEV] Generated Transaction Hash: {mock_tx_hash}")
        return mock_tx_hash

    w3, account, contract = _get_live_config()
    if not hasattr(contract.functions, "registerBatch"):
        raise RuntimeError("The configured ABI has no registerBatch function.")

    function = contract.functions.registerBatch(batch_code, w3.to_bytes(hexstr=doc_hash))
    tx = function.build_transaction({
        "from": account.address,
        "nonce": w3.eth.get_transaction_count(account.address),
    })
    tx["gas"] = w3.eth.estimate_gas(tx)
    signed = w3.eth.account.sign_transaction(tx, account.key)
    tx_hash = w3.eth.send_raw_transaction(signed.raw_transaction)
    return w3.to_hex(tx_hash)


def transfer_custody_on_chain(batch_code: str, from_party: str, to_party: str, order_id: int) -> str:
    # The contract function is transferCustody(batchCode, fromParty, toParty, orderId)
    if _is_mock_mode():
        mock_tx_hash = _make_mock_tx_hash()
        print(f"[BLOCKCHAIN DEV] Transferred custody of '{batch_code}' from '{from_party}' to '{to_party}' (order {order_id})")
        print(f"[BLOCKCHAIN DEV] Generated Transaction Hash: {mock_tx_hash}")
        return mock_tx_hash

    w3, account, contract = _get_live_config()
    if not hasattr(contract.functions, "transferCustody"):
        raise RuntimeError("The configured ABI has no transferCustody function.")

    function = contract.functions.transferCustody(batch_code, from_party, to_party, int(order_id))
    tx = function.build_transaction({
        "from": account.address,
        "nonce": w3.eth.get_transaction_count(account.address),
    })
    tx["gas"] = w3.eth.estimate_gas(tx)
    signed = w3.eth.account.sign_transaction(tx, account.key)
    tx_hash = w3.eth.send_raw_transaction(signed.raw_transaction)
    return w3.to_hex(tx_hash)


def check_transaction_receipt(tx_hash: str):
    if _is_mock_mode():
        # Fake transactions are treated as confirmed so the flow can be tested.
        return {"status": "CONFIRMED", "block_number": None}

    w3, _account, _contract = _get_live_config()
    try:
        receipt = w3.eth.get_transaction_receipt(tx_hash)
    except Exception:
        return {"status": "PENDING", "block_number": None}

    if getattr(receipt, "status", None) == 1:
        return {"status": "CONFIRMED", "block_number": receipt.blockNumber}
    return {"status": "FAILED", "block_number": receipt.blockNumber}


def wait_for_transaction_receipt(tx_hash: str, attempts: int = 20, delay: float = 1.0):
    for _ in range(attempts):
        receipt = check_transaction_receipt(tx_hash)
        if receipt["status"] != "PENDING":
            return receipt
        time.sleep(delay)
    return {"status": "PENDING", "block_number": None}