from django.contrib.admin import AdminSite


class ManufacturerAdminSite(AdminSite):
    def has_permission(self, request):
        return (
            super().has_permission(request)
            and getattr(request.user, 'role', None) in {'ADMIN', 'MANUFACTURER'}
        )


manufacturer_admin_site = ManufacturerAdminSite(name='manufacturer_admin')
