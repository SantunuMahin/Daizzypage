"""ASGI config for daizzy_site project."""

import os
from django.core.asgi import get_wsgi_application

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'daizzy_site.settings')
application = get_wsgi_application()
