from rest_framework.permissions import BasePermission, SAFE_METHODS

from .models import User


class IsManufacturer(BasePermission):
    def has_permission(self, request, view):
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.MANUFACTURER
        )


def is_manufacturer_owner(user):
    return bool(
        user
        and user.is_authenticated
        and user.role == User.Role.MANUFACTURER
        and user.is_superuser
    )


class IsManufacturerOwner(BasePermission):
    def has_permission(self, request, view):
        return is_manufacturer_owner(request.user)


class IsManufacturerOrReadOnly(BasePermission):
    def has_permission(self, request, view):
        if request.method in SAFE_METHODS:
            return True
        return bool(
            request.user
            and request.user.is_authenticated
            and request.user.role == User.Role.MANUFACTURER
        )