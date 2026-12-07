"""URL configuration for daizzy_site project."""

from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path

from giveaway import views as giveaway_views

urlpatterns = [
    path('django-admin/', admin.site.urls),
    path('', include('giveaway.urls')),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)

urlpatterns += [
    re_path(r'^(?!static/|media/).*$', giveaway_views.error_404),
]

handler400 = 'giveaway.views.error_400'
handler403 = 'giveaway.views.error_403'
handler404 = 'giveaway.views.error_404'
handler500 = 'giveaway.views.error_500'
