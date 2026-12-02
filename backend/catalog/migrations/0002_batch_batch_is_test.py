from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [('catalog', '0001_initial')]
    operations = [
        migrations.AddField(
            model_name='batch',
            name='batch_is_test',
            field=models.BooleanField(default=False),
        ),
    ]
