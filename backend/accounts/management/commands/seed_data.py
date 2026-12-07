import os
from decimal import Decimal


from django.core.management.base import BaseCommand
from django.db import transaction

from accounts.models import Company, User
from catalog.models import Product, ProductGrade


def get_or_create_user(username, email, role, company, password):
    # Returns (user, created). The password is set only for a new user.
    user = User.objects.filter(username=username).first()

    if user is None:
        user = User.objects.create_user(
            username=username,
            email=email,
            password=password,
            role=role,
            company=company,
        )
        return user, True

    user.role = role
    user.company = company
    user.save(update_fields=['role', 'company'])
    return user, False


class Command(BaseCommand):

    help = "Insert sample companies, products and demo users"

    @transaction.atomic
    def handle(self, *args, **kwargs):

        # Demo password for all seed users (change it with the SEED_PASSWORD env value)
        password = os.getenv('SEED_PASSWORD', 'Demo@12345')

        # 1. Create sample companies

        manufacturer, created = Company.objects.get_or_create(
            company_name="Kerala Steel Ltd",
            defaults={
                "company_type": Company.CompanyType.MANUFACTURER,
                "company_email": "info@keralasteel.com",
                "company_is_active": True,
            }
        )

        buyer, created = Company.objects.get_or_create(
            company_name="ABC Builders",
            defaults={
                "company_type": Company.CompanyType.BUYER,
                "company_email": "info@abcbuilders.com",
                "company_is_active": True,
            }
        )

        # 2. Create sample products, each with one or more grades
        product, _ = Product.objects.get_or_create(
            product_company=manufacturer,
            product_name="TMT Steel Bars",
            defaults={"product_is_active": True},
        )
        for grade_name, price in (
            ("Fe500", Decimal("55000.00")),
            ("Fe500D", Decimal("56000.00")),
            ("Fe550", Decimal("57000.00")),
        ):
            ProductGrade.objects.get_or_create(
                grade_product=product,
                grade_name=grade_name,
                defaults={
                    "grade_price_per_tonne": price,
                    "grade_is_active": True,
                },
            )

        # 3. Create demo users
        # ADMIN is the seller role in this project:
        # it lists products, registers batches, delivers orders and runs the tamper demo.
        users = [
            ("kerala_steel", "seller@keralasteel.com", User.Role.ADMIN, manufacturer),
            ("demo_admin", "admin@keralasteel.com", User.Role.ADMIN, manufacturer),
            ("abc_builders", "buyer@abcbuilders.com", User.Role.BUYER, buyer),
        ]

        for username, email, role, company in users:
            user, user_created = get_or_create_user(
                username, email, role, company, password
            )
            state = "created" if user_created else "already exists"
            self.stdout.write(f"User {username} ({role}) {state}")

        self.stdout.write(
            self.style.SUCCESS(
                "Sample companies, products, grades and users are ready! "
                f"Demo password: {password}"
            )
        )