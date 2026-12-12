"""Template context processors exposing store contact & WhatsApp details."""

from .services import get_event_config


def site_contact(request):
    """Expose store bKash/Nagad, WhatsApp number, and music config globally across all pages."""
    try:
        config = get_event_config()
        return {
            'daizzy_contact_phone': config.advance_receiver_phone,
            'daizzy_whatsapp_digits': config.whatsapp_digits,
            'daizzy_music_info': config.hero_music_info,
            'daizzy_music_autoplay': config.hero_music_autoplay,
        }
    except Exception:
        return {
            'daizzy_contact_phone': '+880 1611-193115',
            'daizzy_whatsapp_digits': '8801611193115',
            'daizzy_music_info': None,
            'daizzy_music_autoplay': False,
        }
