from config.admin_site import manufacturer_admin_site
from .models import Product, Batch, Document

manufacturer_admin_site.register(Product)
manufacturer_admin_site.register(Batch)
manufacturer_admin_site.register(Document)

# Register your models here.
