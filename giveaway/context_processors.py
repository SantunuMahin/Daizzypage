"""Template context processors exposing store contact & WhatsApp details."""

from .services import get_event_config


def site_contact(request):
    """Expose store bKash/Nagad & WhatsApp number globally across all pages."""
    try:
        config = get_event_config()
        return {
            'daizzy_contact_phone': config.advance_receiver_phone,
            'daizzy_whatsapp_digits': config.whatsapp_digits,
        }
    except Exception:
        return {
            'daizzy_contact_phone': '+880 1611-193115',
            'daizzy_whatsapp_digits': '8801611193115',
        }
