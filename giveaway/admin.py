"""Django admin registration for inspection via /django-admin/."""

from django.contrib import admin

from .models import ComboProduct, EventConfig, Order, OrderItem


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0


@admin.register(EventConfig)
class EventConfigAdmin(admin.ModelAdmin):
    list_display = ('title', 'status', 'deadline', 'mask_phone_publicly', 'count_pending_orders', 'updated_at')


@admin.register(ComboProduct)
class ComboProductAdmin(admin.ModelAdmin):
    list_display = ('name', 'price', 'original_price', 'stock', 'is_active', 'sort_order')
    list_filter = ('is_active',)
    search_fields = ('name', 'items_text')


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('order_code', 'customer_name', 'phone_normalized', 'source', 'status', 'manual_order_weight', 'total_amount', 'created_at')
    list_filter = ('status', 'source')
    search_fields = ('order_code', 'customer_name', 'phone_normalized', 'full_address')
    inlines = [OrderItemInline]
