"""URL routes for giveaway event, combo orders, and admin portal."""

from django.urls import path

from . import views

app_name = 'giveaway'

urlpatterns = [
    # Pages
    path('', views.event_page, name='event_page'),
    path('combo/', views.combo_page, name='combo_page'),
    path('order/', views.order_page, name='order_page'),
    path('special-offers/', views.special_offers_page, name='special_offers_page'),
    path('admin/', views.admin_page, name='admin_page'),

    # PWA manifest & service worker
    path('manifest.webmanifest', views.web_manifest, name='web_manifest'),
    path('sw.js', views.service_worker, name='service_worker'),

    # Public APIs
    path('api/leaderboard/', views.api_leaderboard, name='api_leaderboard'),
    path('api/orders/', views.api_create_order, name='api_create_order'),
    path('api/orders/lookup/', views.api_order_lookup, name='api_order_lookup'),
    path('api/event/love/', views.api_toggle_event_love, name='api_toggle_event_love'),
    path('api/event/reviews/', views.api_submit_event_review, name='api_submit_event_review'),

    # Admin auth & APIs
    path('admin/login/', views.admin_login, name='admin_login'),
    path('admin/logout/', views.admin_logout, name='admin_logout'),
    path('admin/api/combos/', views.admin_save_combo, name='admin_save_combo'),
    path('admin/api/combos/<int:combo_id>/toggle/', views.admin_toggle_combo, name='admin_toggle_combo'),
    path('admin/api/combos/<int:combo_id>/delete/', views.admin_delete_combo, name='admin_delete_combo'),
    path('admin/api/special-offers/', views.admin_save_special_offer, name='admin_save_special_offer'),
    path('admin/api/special-offers/<int:offer_id>/toggle/', views.admin_toggle_special_offer, name='admin_toggle_special_offer'),
    path('admin/api/special-offers/<int:offer_id>/delete/', views.admin_delete_special_offer, name='admin_delete_special_offer'),
    path('admin/api/stock/', views.admin_adjust_stock, name='admin_adjust_stock'),
    path('admin/api/reviews/<int:review_id>/toggle/', views.admin_toggle_event_review, name='admin_toggle_event_review'),
    path('admin/api/reviews/<int:review_id>/delete/', views.admin_delete_event_review, name='admin_delete_event_review'),
    path('admin/api/orders/manual/', views.admin_manual_order, name='admin_manual_order'),
    path('admin/api/orders/<int:order_id>/status/', views.admin_order_status, name='admin_order_status'),
    path('admin/api/event/', views.admin_update_event, name='admin_update_event'),
    path('admin/api/export-leaderboard.csv', views.admin_export_leaderboard_csv, name='admin_export_csv'),
    path('admin/api/export-orders.csv', views.admin_export_orders_csv, name='admin_export_orders_csv'),
    path('admin/api/export-visitors.csv', views.admin_export_visitors_csv, name='admin_export_visitors_csv'),
    path('admin/api/visitors/clear/', views.admin_clear_visitors, name='admin_clear_visitors'),
]
