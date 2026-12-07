release: python manage.py migrate --no-input
web: gunicorn daizzy_site.wsgi:application --bind 0.0.0.0:$PORT --workers 2 --threads 4 --timeout 60
