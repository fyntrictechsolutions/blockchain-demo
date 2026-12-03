
from config.admin_site import manufacturer_admin_site
from .models import ChainTx

manufacturer_admin_site.register(ChainTx)

