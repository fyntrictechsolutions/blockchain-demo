
from rest_framework import serializers

from .models import ChainTx

ETHERSCAN_TX_URL = "https://sepolia.etherscan.io/tx/"


class ChainTxSerializer(serializers.ModelSerializer):
    # Key names are exactly what the Blockchain Logs page reads
    id = serializers.IntegerField(source='chain_tx_id', read_only=True)
    transaction_hash = serializers.CharField(source='chain_tx_hash', read_only=True)
    batch_code = serializers.CharField(source='chain_tx_batch.batch_code', read_only=True)
    kind = serializers.CharField(source='chain_tx_kind', read_only=True)
    block_number = serializers.IntegerField(source='chain_tx_block_number', read_only=True)
    status = serializers.CharField(source='chain_tx_status', read_only=True)
    created_at = serializers.DateTimeField(source='chain_tx_created_at', read_only=True)
    etherscan_url = serializers.SerializerMethodField()

    class Meta:
        model = ChainTx
        fields = [
            'id', 'transaction_hash', 'batch_code', 'kind',
            'block_number', 'status', 'created_at', 'etherscan_url',
        ]

    def get_etherscan_url(self, tx):
        if tx.chain_tx_hash:
            return ETHERSCAN_TX_URL + tx.chain_tx_hash
        return None