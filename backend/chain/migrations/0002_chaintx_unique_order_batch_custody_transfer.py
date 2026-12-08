from django.db import migrations, models
from django.db.models import Q


class Migration(migrations.Migration):
    dependencies = [
        ('chain', '0001_initial'),
    ]

    operations = [
        migrations.AddConstraint(
            model_name='chaintx',
            constraint=models.UniqueConstraint(
                fields=[
                    'chain_tx_order',
                    'chain_tx_batch',
                    'chain_tx_kind',
                ],
                condition=Q(
                    chain_tx_kind='TRANSFER_CUSTODY',
                    chain_tx_order__isnull=False,
                ),
                name='unique_order_batch_custody_transfer',
            ),
        ),
    ]
