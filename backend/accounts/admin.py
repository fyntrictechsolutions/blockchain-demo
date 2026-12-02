
from config.admin_site import manufacturer_admin_site
from .models import User, Company

manufacturer_admin_site.register(User)
manufacturer_admin_site.register(Company)
