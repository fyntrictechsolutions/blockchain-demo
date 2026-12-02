from config.admin_site import manufacturer_admin_site
from .models import Order, OrderItem

manufacturer_admin_site.register(Order)
manufacturer_admin_site.register(OrderItem)