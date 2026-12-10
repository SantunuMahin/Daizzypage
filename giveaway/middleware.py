"""Middleware for error formatting and lightweight unique-IP visitor tracking."""

import sys
import threading
from urllib.parse import urlparse

from django.db import IntegrityError, close_old_connections
from django.db.models import F
from django.utils import timezone

_IS_TEST = 'test' in sys.argv

from .models import SiteVisitor
from .views import error_405

_BOT_UA_MARKERS = (
    'go-http-client',
    'render/',
    'kube-probe',
    'uptimerobot',
    'pingdom',
    'healthcheck',
    'bot',
    'spider',
    'crawler',
)


def _extract_client_ip(request) -> str:
    forwarded = (request.META.get('HTTP_X_FORWARDED_FOR') or '').strip()
    if forwarded:
        ip = forwarded.split(',')[0].strip()
    else:
        ip = (request.META.get('REMOTE_ADDR') or '').strip()
    return (ip or 'unknown')[:64]


def _detect_device(ua: str) -> str:
    lower = ua.lower()
    if 'ipad' in lower or 'tablet' in lower:
        return 'Tablet'
    if 'mobile' in lower or 'android' in lower or 'iphone' in lower:
        return 'Mobile'
    return 'Desktop'


def _extract_referrer(request) -> str:
    raw = (request.META.get('HTTP_REFERER') or '').strip()
    if not raw:
        return 'Direct'
    try:
        host = urlparse(raw).netloc
        req_host = (request.get_host() or '').split(':')[0]
        if host and req_host and host.split(':')[0] == req_host:
            return ''
        return (host or raw)[:255]
    except Exception:
        return raw[:255]


def _record_visitor(ip: str, path: str, device: str, ua: str, ref: str) -> None:
    is_home = path == '/'
    is_order = path.startswith('/order')
    try:
        updates = {
            'visit_count': F('visit_count') + 1,
            'last_path': path[:200],
            'device_type': device,
            'user_agent': ua[:255],
            'last_seen': timezone.now(),
        }
        if is_home:
            updates['home_hits'] = F('home_hits') + 1
        if is_order:
            updates['order_hits'] = F('order_hits') + 1
        if ref and ref != 'Direct':
            updates['referrer'] = ref

        updated = SiteVisitor.objects.filter(ip_address=ip).update(**updates)
        if not updated:
            try:
                SiteVisitor.objects.create(
                    ip_address=ip,
                    visit_count=1,
                    home_hits=1 if is_home else 0,
                    order_hits=1 if is_order else 0,
                    last_path=path[:200],
                    device_type=device,
                    user_agent=ua[:255],
                    referrer=ref or 'Direct',
                )
            except IntegrityError:
                SiteVisitor.objects.filter(ip_address=ip).update(**updates)
    except Exception:
        # Never block page rendering if analytics DB write fails
        pass
    finally:
        if not _IS_TEST:
            close_old_connections()


class VisitorTrackingMiddleware:
    """Record unique visitor IPs and page view counts on public GET pages."""

    SKIP_PREFIXES = ('/static/', '/media/', '/api/', '/admin/', '/sw.js', '/manifest.webmanifest', '/favicon')

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if request.method != 'GET' or response.status_code != 200:
            return response

        if (
            request.headers.get('X-Prefetch') == '1'
            or request.headers.get('Purpose') == 'prefetch'
            or request.headers.get('Sec-Purpose', '').startswith('prefetch')
        ):
            return response

        path = request.path or '/'
        if any(path.startswith(prefix) for prefix in self.SKIP_PREFIXES):
            return response

        ua = (request.META.get('HTTP_USER_AGENT') or '').strip()
        ua_lower = ua.lower()
        if any(marker in ua_lower for marker in _BOT_UA_MARKERS):
            return response

        ip = _extract_client_ip(request)
        device = _detect_device(ua)
        ref = _extract_referrer(request)

        if _IS_TEST:
            _record_visitor(ip, path, device, ua, ref)
        else:
            threading.Thread(
                target=_record_visitor,
                args=(ip, path, device, ua, ref),
                daemon=True,
            ).start()

        return response


class FriendlyErrorMiddleware:
    """Upgrade bare 405 responses (from @require_GET/@require_POST) to styled HTML or JSON."""

    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        if response.status_code == 405 and not getattr(response, '_daizzy_handled', False):
            upgraded = error_405(request)
            upgraded._daizzy_handled = True
            return upgraded
        return response
