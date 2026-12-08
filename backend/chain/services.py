import hashlib
import json
import os
import re
import time
from pathlib import Path

try:
    from web3 import Web3
    from web3.exceptions import TransactionNotFound, Web3Exception
    from requests.exceptions import RequestException
except ImportError:
    Web3 = None
    TransactionNotFound = None
    Web3Exception = None
    RequestException = None


_CONTRACT_ABI_PATH = Path(__file__).resolve().parent / "abi" / "MaterialPassport.json"
_REQUIRED_ABI_FUNCTIONS = {
    "registerBatch",
    "getBatch",
    "verifyDocument",
    "transferCustody",
    "owner",
}


def _normalize_private_key(private_key: str) -> str:
    normalized_key = private_key.strip()
    if normalized_key[:2].lower() == "0x":
        normalized_key = normalized_key[2:]

    if re.fullmatch(r"[0-9a-fA-F]{64}", normalized_key) is None:
        raise RuntimeError(
            "PLATFORM_WALLET_PRIVATE_KEY must contain exactly 64 hexadecimal "
            "characters after an optional 0x prefix; "
            f"received {len(normalized_key)} characters."
        )

    return normalized_key


def normalize_transaction_hash(tx_hash: str) -> str:
    normalized_hash = tx_hash.strip()
    if normalized_hash[:2].lower() == "0x":
        normalized_hash = normalized_hash[2:]

    if re.fullmatch(r"[0-9a-fA-F]{64}", normalized_hash) is None:
        raise ValueError("Transaction hash must contain exactly 64 hexadecimal characters.")

    return normalized_hash.lower()


def _load_contract_abi(abi_path: Path | None = None) -> list:
    if abi_path is None:
        abi_path = _CONTRACT_ABI_PATH

    try:
        with abi_path.open(encoding="utf-8") as abi_file:
            abi = json.load(abi_file)
    except FileNotFoundError as exc:
        raise RuntimeError(f"Contract ABI file was not found: {abi_path}") from exc
    except json.JSONDecodeError as exc:
        raise RuntimeError("Contract ABI file contains invalid JSON.") from exc

    if not isinstance(abi, list):
        raise RuntimeError("Contract ABI file must contain a JSON array.")

    function_names = {
        entry.get("name")
        for entry in abi
        if isinstance(entry, dict) and entry.get("type") == "function"
    }
    missing_functions = sorted(_REQUIRED_ABI_FUNCTIONS - function_names)
    if missing_functions:
        raise RuntimeError(
            "Contract ABI is missing required functions: "
            + ", ".join(missing_functions)
        )

    expected_transfer_inputs = ["string", "string", "string", "uint256"]
    transfer_functions = [
        entry
        for entry in abi
        if isinstance(entry, dict)
        and entry.get("type") == "function"
        and entry.get("name") == "transferCustody"
    ]
    if not any(
        [argument.get("type") for argument in entry.get("inputs", [])]
        == expected_transfer_inputs
        for entry in transfer_functions
    ):
        raise RuntimeError(
            "Contract ABI must define transferCustody(string, string, string, uint256)."
        )

    return abi


def hash_file(uploaded_file):
    sha256 = hashlib.sha256()
    uploaded_file.seek(0)
    for chunk in uploaded_file.chunks():
        sha256.update(chunk)
    uploaded_file.seek(0)
    return "0x" + sha256.hexdigest()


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
    private_key = _normalize_private_key(private_key)
    abi = _load_contract_abi()
    if Web3 is None:
        raise RuntimeError("The web3 package is not installed.")

    w3 = Web3(Web3.HTTPProvider(rpc_url))
    if not w3.is_address(contract_address):
        raise RuntimeError("CONTRACT_ADDRESS is not a valid Ethereum address.")
    try:
        chain_id = w3.eth.chain_id
    except (Web3Exception, RequestException) as exc:
        raise RuntimeError("Unable to connect to the configured blockchain RPC.") from exc
    if chain_id != 11155111:
        raise RuntimeError(f"RPC is connected to chain ID {chain_id}; expected Sepolia chain ID 11155111.")

    account = w3.eth.account.from_key(private_key)
    contract = w3.eth.contract(address=w3.to_checksum_address(contract_address), abi=abi)
    return w3, account, contract


def register_batch_on_chain(batch_code: str, doc_hash: str) -> str:
    w3, account, contract = _get_live_config()
    if not hasattr(contract.functions, "registerBatch"):
        raise RuntimeError("The configured ABI has no registerBatch function.")

    try:
        function = contract.functions.registerBatch(
            batch_code,
            w3.to_bytes(hexstr=doc_hash),
        )
        tx = function.build_transaction({
            "from": account.address,
            "nonce": w3.eth.get_transaction_count(account.address),
        })
        tx["gas"] = w3.eth.estimate_gas(tx)
        signed = w3.eth.account.sign_transaction(tx, account.key)
        tx_hash = w3.eth.send_raw_transaction(signed.raw_transaction)
    except (Web3Exception, RequestException, ValueError) as exc:
        raise RuntimeError("Unable to submit the batch registration transaction.") from exc
    return tx_hash.hex()


def transfer_custody_on_chain(
    batch_code: str,
    from_party: str,
    to_party: str,
    order_id: int,
) -> str:
    if type(order_id) is not int or not 0 <= order_id < 2**256:
        raise ValueError("order_id must be a uint256 integer.")

    w3, account, contract = _get_live_config()
    if not hasattr(contract.functions, "transferCustody"):
        raise RuntimeError("The configured ABI has no transferCustody function.")

    try:
        function = contract.functions.transferCustody(
            batch_code,
            from_party,
            to_party,
            order_id,
        )
        tx = function.build_transaction({
            "from": account.address,
            "nonce": w3.eth.get_transaction_count(account.address),
        })
        tx["gas"] = w3.eth.estimate_gas(tx)
        signed = w3.eth.account.sign_transaction(tx, account.key)
        tx_hash = w3.eth.send_raw_transaction(signed.raw_transaction)
    except (Web3Exception, RequestException) as exc:
        raise RuntimeError("Unable to submit the custody transfer transaction.") from exc

    return tx_hash.hex()


def check_transaction_receipt(tx_hash: str):
    normalized_hash = normalize_transaction_hash(tx_hash)
    if Web3 is None or TransactionNotFound is None:
        raise RuntimeError("The web3 package is not installed.")

    rpc_url = os.getenv("SEPOLIA_RPC_URL")
    if not rpc_url:
        raise RuntimeError("Blockchain configuration is incomplete. Missing: SEPOLIA_RPC_URL")

    w3 = Web3(Web3.HTTPProvider(rpc_url, request_kwargs={"timeout": 20}))
    try:
        chain_id = w3.eth.chain_id
    except (Web3Exception, RequestException) as exc:
        raise RuntimeError("Unable to connect to the configured blockchain RPC.") from exc
    if chain_id != 11155111:
        raise RuntimeError(
            f"RPC is connected to chain ID {chain_id}; expected Sepolia chain ID 11155111."
        )

    try:
        receipt = w3.eth.get_transaction_receipt("0x" + normalized_hash)
    except TransactionNotFound:
        return {"status": "PENDING", "block_number": None}
    except (Web3Exception, RequestException) as exc:
        raise RuntimeError("Unable to query the blockchain transaction receipt.") from exc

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
