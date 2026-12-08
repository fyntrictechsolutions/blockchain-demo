from django.db import migrations, models


def migrate_manufacturer_role_to_admin(apps, schema_editor):
    User = apps.get_model('accounts', 'User')
    User.objects.using(schema_editor.connection.alias).filter(
        role='MANUFACTURER',
    ).update(role='ADMIN')


def migrate_admin_role_to_manufacturer(apps, schema_editor):
    User = apps.get_model('accounts', 'User')
    User.objects.using(schema_editor.connection.alias).filter(
        role='ADMIN',
    ).update(role='MANUFACTURER')


class Migration(migrations.Migration):
    dependencies = [
        ('accounts', '0007_migrate_admin_role_to_manufacturer'),
    ]

    operations = [
        migrations.RunPython(
            migrate_manufacturer_role_to_admin,
            migrate_admin_role_to_manufacturer,
        ),
        migrations.AlterField(
            model_name='user',
            name='role',
            field=models.CharField(
                choices=[('ADMIN', 'Admin'), ('BUYER', 'Buyer')],
                default='BUYER',
                max_length=20,
            ),
        ),
    ]
