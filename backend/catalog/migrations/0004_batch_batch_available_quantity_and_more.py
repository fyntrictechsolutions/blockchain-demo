from django.db import migrations, models
from django.db.models import Sum


def backfill_available_quantity(apps, schema_editor):
    Batch = apps.get_model('catalog', 'Batch')
    OrderItem = apps.get_model('orders', 'OrderItem')
    database = schema_editor.connection.alias

    for batch in Batch.objects.using(database).order_by('batch_id').iterator():
        ordered_quantity = (
            OrderItem.objects.using(database)
            .filter(
                order_item_batch_id=batch.pk,
                order_item_order__order_status__in=('PLACED', 'DELIVERED'),
            )
            .aggregate(total=Sum('order_item_quantity'))['total']
            or 0
        )
        if ordered_quantity > batch.batch_quantity:
            raise RuntimeError(
                f'Cannot initialize inventory for batch {batch.pk}: '
                f'orders total {ordered_quantity} exceeds original quantity '
                f'{batch.batch_quantity}. Reconcile this batch before migrating.'
            )
        Batch.objects.using(database).filter(pk=batch.pk).update(
            batch_available_quantity=batch.batch_quantity - ordered_quantity,
        )


class Migration(migrations.Migration):
    dependencies = [
        ('accounts', '0007_migrate_admin_role_to_manufacturer'),
        ('catalog', '0003_add_batch_grade'),
        ('orders', '0002_alter_order_order_status'),
    ]

    operations = [
        migrations.AddField(
            model_name='batch',
            name='batch_available_quantity',
            field=models.DecimalField(
                blank=True,
                decimal_places=2,
                default=None,
                max_digits=12,
                null=True,
            ),
        ),
        migrations.RunPython(
            backfill_available_quantity,
            migrations.RunPython.noop,
        ),
        migrations.AlterField(
            model_name='batch',
            name='batch_available_quantity',
            field=models.DecimalField(
                decimal_places=2,
                default=None,
                max_digits=12,
            ),
        ),
        migrations.AddConstraint(
            model_name='batch',
            constraint=models.CheckConstraint(
                condition=(
                    models.Q(batch_available_quantity__gte=0)
                    & models.Q(batch_available_quantity__lte=models.F('batch_quantity'))
                ),
                name='batch_available_within_original',
            ),
        ),
    ]
