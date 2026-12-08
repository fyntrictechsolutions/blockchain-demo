import copy
from decimal import Decimal

from django.db import migrations, models
from django.db.models import F, Q, Sum


def repair_batch_schema(apps, schema_editor):
    Batch = apps.get_model('catalog', 'Batch')
    OrderItem = apps.get_model('orders', 'OrderItem')
    connection = schema_editor.connection
    database = connection.alias
    table_name = Batch._meta.db_table
    test_field = Batch._meta.get_field('batch_is_test')
    available_field = Batch._meta.get_field('batch_available_quantity')

    with connection.cursor() as cursor:
        columns = {
            column.name: column
            for column in connection.introspection.get_table_description(
                cursor,
                table_name,
            )
        }

    test_column = columns.get('batch_is_test')
    available_column = columns.get('batch_available_quantity')
    available_needs_alter = (
        available_column is None or available_column.null_ok
    )
    test_needs_alter = test_column is None or test_column.null_ok

    if connection.vendor == 'sqlite':
        for field, column in (
            (available_field, available_column),
            (test_field, test_column),
        ):
            if column is None:
                schema_editor.execute(
                    'ALTER TABLE {table} ADD COLUMN {column} {type} NULL'.format(
                        table=connection.ops.quote_name(table_name),
                        column=connection.ops.quote_name(field.column),
                        type=field.db_type(connection),
                    )
                )
    else:
        if available_column is None:
            nullable = copy.copy(available_field)
            nullable.null = True
            schema_editor.add_field(Batch, nullable)
        if test_column is None:
            nullable = copy.copy(test_field)
            nullable.null = True
            schema_editor.add_field(Batch, nullable)

    if test_needs_alter:
        Batch.objects.using(database).filter(
            batch_is_test__isnull=True,
        ).update(batch_is_test=False)

    if available_needs_alter:
        for batch in (
            Batch.objects.using(database)
            .filter(batch_available_quantity__isnull=True)
            .order_by('batch_id')
            .iterator()
        ):
            ordered_quantity = (
                OrderItem.objects.using(database)
                .filter(
                    order_item_batch_id=batch.pk,
                    order_item_order__order_status__in=('PLACED', 'DELIVERED'),
                )
                .aggregate(total=Sum('order_item_quantity'))['total']
                or Decimal('0.00')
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
        nullable = copy.copy(available_field)
        nullable.null = True
        schema_editor.alter_field(Batch, nullable, available_field)

    if test_needs_alter:
        nullable = copy.copy(test_field)
        nullable.null = True
        schema_editor.alter_field(Batch, nullable, test_field)

    with connection.cursor() as cursor:
        constraints = connection.introspection.get_constraints(cursor, table_name)
    if 'batch_available_within_original' not in constraints:
        schema_editor.add_constraint(
            Batch,
            models.CheckConstraint(
                condition=(
                    Q(batch_available_quantity__gte=0)
                    & Q(batch_available_quantity__lte=F('batch_quantity'))
                ),
                name='batch_available_within_original',
            ),
        )


class Migration(migrations.Migration):
    dependencies = [
        ('catalog', '0004_batch_batch_available_quantity_and_more'),
    ]

    operations = [
        migrations.RunPython(
            repair_batch_schema,
            migrations.RunPython.noop,
        ),
    ]
