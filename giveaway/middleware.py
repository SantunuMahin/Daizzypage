"""Middleware to ensure 405 Method Not Allowed returns JSON for APIs or styled error HTML."""

from .views import error_405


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
