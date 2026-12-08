import django.db.models.deletion
from django.db import migrations, models


def migrate_product_grades(apps, schema_editor):
    Product = apps.get_model('catalog', 'Product')
    ProductGrade = apps.get_model('catalog', 'ProductGrade')
    Batch = apps.get_model('catalog', 'Batch')
    database = schema_editor.connection.alias

    grade_ids = {}
    for product in Product.objects.using(database).order_by('pk'):
        grade, _ = ProductGrade.objects.using(database).get_or_create(
            grade_product_id=product.pk,
            grade_name=product.product_grade,
            defaults={
                'grade_price_per_tonne': product.product_price_per_tonne,
                'grade_is_active': True,
            },
        )
        grade_ids[product.pk] = grade.pk

    for batch in Batch.objects.using(database).order_by('pk'):
        grade_id = grade_ids.get(batch.batch_product_id)
        if grade_id is not None:
            Batch.objects.using(database).filter(pk=batch.pk).update(
                batch_grade_id=grade_id,
            )


class Migration(migrations.Migration):
    dependencies = [
        ('catalog', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='ProductGrade',
            fields=[
                ('grade_id', models.AutoField(primary_key=True, serialize=False)),
                ('grade_name', models.CharField(max_length=50)),
                ('grade_price_per_tonne', models.DecimalField(decimal_places=2, max_digits=10)),
                ('grade_is_active', models.BooleanField(default=True)),
                ('grade_created_at', models.DateTimeField(auto_now_add=True)),
                ('grade_updated_at', models.DateTimeField(auto_now=True)),
                (
                    'grade_product',
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name='grades',
                        to='catalog.product',
                    ),
                ),
            ],
            options={
                'ordering': ['grade_id'],
                'constraints': [
                    models.UniqueConstraint(
                        fields=('grade_product', 'grade_name'),
                        name='unique_grade_per_product',
                    ),
                ],
            },
        ),
        migrations.AddField(
            model_name='batch',
            name='batch_grade',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.PROTECT,
                related_name='batches',
                to='catalog.productgrade',
            ),
        ),
        migrations.RunPython(migrate_product_grades, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='batch',
            name='batch_grade',
            field=models.ForeignKey(
                on_delete=django.db.models.deletion.PROTECT,
                related_name='batches',
                to='catalog.productgrade',
            ),
        ),
        migrations.RemoveField(
            model_name='product',
            name='product_grade',
        ),
        migrations.RemoveField(
            model_name='product',
            name='product_price_per_tonne',
        ),
    ]
