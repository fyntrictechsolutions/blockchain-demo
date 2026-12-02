from django.db import migrations, models


def migrate_admin_role_to_manufacturer(apps, schema_editor):
    User = apps.get_model('accounts', 'User')
    User.objects.using(schema_editor.connection.alias).filter(
        role='ADMIN'
    ).update(role='MANUFACTURER')


class Migration(migrations.Migration):

    dependencies = [
        ('accounts', '0006_alter_user_role'),
    ]

    operations = [
        migrations.RunPython(
            migrate_admin_role_to_manufacturer,
            migrations.RunPython.noop,
        ),
        migrations.AlterField(
            model_name='user',
            name='role',
            field=models.CharField(
                choices=[('MANUFACTURER', 'Manufacturer'), ('BUYER', 'Buyer')],
                default='BUYER',
                max_length=20,
            ),
        ),
    ]
