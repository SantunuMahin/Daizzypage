"""Domain services for phone normalization, event singleton, seeding, and leaderboard ranking."""

import re
import secrets
import string
import sys

from django.core.cache import cache
from django.db import transaction
from django.db.models import Avg
from django.utils import timezone
from django.utils.html import escape
from django.utils.safestring import mark_safe

from .models import ComboProduct, EventConfig, EventLoveReaction, EventReview, Order, SpecialOfferProduct

CACHE_TTL = 300
_IS_TEST = 'test' in sys.argv
_KEY_EVENT = 'daizzy:event_config'
_KEY_COMBOS = 'daizzy:active_combos'
_KEY_OFFERS = 'daizzy:active_offers'
_KEY_REVIEWS = 'daizzy:event_reviews'
_KEY_ACTIVITY = 'daizzy:activity_feed'
_KEY_LB_MASKED = 'daizzy:lb:masked'
_KEY_LB_UNMASKED = 'daizzy:lb:unmasked'


def invalidate_giveaway_cache() -> None:
    """Clear cached event, combos, offers, reviews, activity, and leaderboard entries after any write."""
    cache.delete_many([_KEY_EVENT, _KEY_COMBOS, _KEY_OFFERS, _KEY_REVIEWS, _KEY_ACTIVITY, _KEY_LB_MASKED, _KEY_LB_UNMASKED])

STARTER_COMBOS = [
    {
        'name': 'Winter Cozy Craft & Thermos Combo',
        'badge': 'Best Value',
        'items_text': (
            '1x Insulated Matte Travel Mug\n'
            '2x Handmade Scented Soy Candles\n'
            '1x Handwoven Macramé Coaster Set\n'
            'Gift-ready Lavender Ribbon Box'
        ),
        'price': 1290,
        'original_price': 1650,
        'stock': 18,
        'image_url': '/static/images/icon-512.png',
        'sort_order': 1,
    },
    {
        'name': 'Artisan Desk & Journaling Gift Combo',
        'badge': 'Gift Ready',
        'items_text': (
            '1x Linen Hardcover Craft Journal\n'
            '4x Pastel Washi & Foil Tape Rolls\n'
            '1x Brass Wax Seal & Lavender Wax Pack\n'
            '1x Dried Botanical Bookmark'
        ),
        'price': 890,
        'original_price': 1150,
        'stock': 24,
        'image_url': '/static/images/icon-512.png',
        'sort_order': 2,
    },
    {
        'name': 'Daizzy Signature Surprise Mini Combo',
        'badge': 'Limited',
        'items_text': (
            '2x Artisan Clay Trinket Dishes\n'
            '1x Handcrafted Beaded Charm Keyring\n'
            '1x Custom Thank-You Greeting Card'
        ),
        'price': 590,
        'original_price': 750,
        'stock': 12,
        'image_url': '/static/images/icon-512.png',
        'sort_order': 3,
    },
]


def normalize_phone(raw_phone: str) -> str:
    """Normalize phone numbers (especially BD +8801.../8801.../01...) into a canonical digit key."""
    digits = re.sub(r'\D', '', raw_phone or '')
    if digits.startswith('8801') and len(digits) == 13:
        return '0' + digits[3:]
    if digits.startswith('008801') and len(digits) == 15:
        return '0' + digits[5:]
    return digits


def is_valid_phone(raw_phone: str) -> bool:
    """Validate that a phone number contains 10 to 15 digits after normalization."""
    normalized = normalize_phone(raw_phone)
    return 10 <= len(normalized) <= 15


def mask_phone(phone: str) -> str:
    """Mask middle digits of a phone number for public leaderboard display (e.g. 017****5678)."""
    digits = normalize_phone(phone) or (phone or '').strip()
    if len(digits) >= 7:
        return f'{digits[:3]}****{digits[-4:]}'
    if len(digits) >= 4:
        return f'{digits[0]}***{digits[-2:]}'
    return '****'


def generate_order_code() -> str:
    """Generate a unique human-friendly order code like DZ-482913."""
    alphabet = string.digits
    for _ in range(20):
        code = 'DZ-' + ''.join(secrets.choice(alphabet) for _ in range(6))
        if not Order.objects.filter(order_code=code).exists():
            return code
    return 'DZ-' + secrets.token_hex(4).upper()


def make_initials(name: str) -> str:
    """Extract up to 2 uppercase initials from a customer's display name."""
    parts = [p for p in (name or '').strip().split() if p]
    if not parts:
        return 'DZ'
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[-1][0]).upper()


def _format_inline_markdown(escaped_line: str) -> str:
    """Convert **bold** and *italic* markers on an already HTML-escaped line."""
    formatted = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', escaped_line)
    formatted = re.sub(r'(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)', r'<em>\1</em>', formatted)
    return formatted


def render_announcement_html(raw_text: str) -> str:
    """Safely render lightweight Markdown (#, ##, ###, **bold**, - lists) to styled HTML."""
    lines = (raw_text or '').splitlines()
    html_parts: list[str] = []
    in_list = False

    def close_list():
        nonlocal in_list
        if in_list:
            html_parts.append('</ul>')
            in_list = False

    for raw_line in lines:
        stripped = raw_line.strip()
        if not stripped:
            close_list()
            continue

        escaped = escape(stripped)

        heading_match = re.match(r'^(#{1,3})\s+(.+)$', escaped)
        if heading_match:
            close_list()
            level = len(heading_match.group(1))
            content = _format_inline_markdown(heading_match.group(2))
            cls = 'ann-h1' if level == 1 else 'ann-h2'
            tag = 'h2' if level == 1 else 'h3'
            html_parts.append(f'<{tag} class="{cls}">{content}</{tag}>')
            continue

        bullet_match = re.match(r'^[-*•]\s+(.+)$', escaped)
        if bullet_match:
            if not in_list:
                html_parts.append('<ul class="ann-list">')
                in_list = True
            content = _format_inline_markdown(bullet_match.group(1))
            html_parts.append(f'<li>{content}</li>')
            continue

        close_list()
        content = _format_inline_markdown(escaped)
        is_lead = len(html_parts) == 0
        cls_attr = ' class="announcement-lead"' if is_lead else ''
        html_parts.append(f'<p{cls_attr}>{content}</p>')

    close_list()
    return mark_safe('\n'.join(html_parts))


def get_event_config() -> EventConfig:
    """Retrieve the singleton EventConfig, creating and seeding starter combos on first boot."""
    if not _IS_TEST:
        cached = cache.get(_KEY_EVENT)
        if cached is not None:
            return cached

    config = EventConfig.objects.first()
    if config is None:
        with transaction.atomic():
            config = EventConfig.objects.first()
            if config is None:
                config = EventConfig.objects.create()
                if not ComboProduct.objects.exists():
                    ComboProduct.objects.bulk_create([ComboProduct(**item) for item in STARTER_COMBOS])

    if not _IS_TEST:
        cache.set(_KEY_EVENT, config, CACHE_TTL)
    return config


def get_active_combos() -> list[ComboProduct]:
    """Return active combos with short in-memory caching for snappy /order/ loads."""
    if not _IS_TEST:
        cached = cache.get(_KEY_COMBOS)
        if cached is not None:
            return cached

    combos = list(ComboProduct.objects.filter(is_active=True))
    if not _IS_TEST:
        cache.set(_KEY_COMBOS, combos, CACHE_TTL)
    return combos


def get_active_special_offers() -> list[SpecialOfferProduct]:
    """Return active special offer products with in-memory caching."""
    if not _IS_TEST:
        cached = cache.get(_KEY_OFFERS)
        if cached is not None:
            return cached

    offers = list(SpecialOfferProduct.objects.filter(is_active=True))
    if not _IS_TEST:
        cache.set(_KEY_OFFERS, offers, CACHE_TTL)
    return offers


def get_event_reviews_summary(limit: int = 24) -> dict:
    """Return approved event reviews, total count, and average rating with caching."""
    if not _IS_TEST:
        cached = cache.get(_KEY_REVIEWS)
        if cached is not None:
            return cached

    qs = EventReview.objects.filter(is_approved=True)
    total_reviews = qs.count()
    avg_val = qs.aggregate(avg=Avg('rating'))['avg']
    avg_rating = round(float(avg_val), 1) if avg_val is not None else 5.0
    rows = [
        {
            'id': r.id,
            'reviewer_name': r.reviewer_name,
            'initials': r.initials,
            'rating': r.rating,
            'loved': r.loved,
            'comment': r.comment,
            'created_display': timezone.localtime(r.created_at).strftime('%d %b %Y'),
        }
        for r in qs[:limit]
    ]
    data = {
        'reviews': rows,
        'total_reviews': total_reviews,
        'avg_rating': avg_rating,
    }
    if not _IS_TEST:
        cache.set(_KEY_REVIEWS, data, CACHE_TTL)
    return data


def _anonymize_first_name(full_name: str) -> str:
    parts = [p for p in (full_name or '').strip().split() if p]
    if not parts:
        return 'A customer'
    if len(parts) == 1:
        return parts[0]
    return f'{parts[0]} {parts[-1][0].upper()}.'


def get_recent_activity_feed(limit: int = 6) -> list[dict]:
    """Return anonymized recent order highlights for the live social-proof ticker."""
    if not _IS_TEST:
        cached = cache.get(_KEY_ACTIVITY)
        if cached is not None:
            return cached

    config = get_event_config()
    statuses = [Order.STATUS_CONFIRMED]
    if config.count_pending_orders:
        statuses.append(Order.STATUS_PENDING)

    recent_orders = (
        Order.objects.filter(status__in=statuses)
        .prefetch_related('items')
        .order_by('-created_at')[:limit]
    )
    feed = []
    for ord_obj in recent_orders:
        first_item = next(iter(ord_obj.items.all()), None)
        item_label = (first_item.combo_name.split('|')[0].strip() if first_item else 'a Daizzy Combo')
        feed.append({
            'buyer': _anonymize_first_name(ord_obj.customer_name),
            'item': item_label,
            'zone': ord_obj.get_delivery_zone_display(),
        })

    if not _IS_TEST:
        cache.set(_KEY_ACTIVITY, feed, CACHE_TTL)
    return feed


def get_leaderboard(include_unmasked: bool = False, search_query: str = '') -> dict:
    """Aggregate eligible orders into a full ranked list of customers."""
    config = get_event_config()
    show_full_phone = include_unmasked or not config.mask_phone_publicly
    cache_key = _KEY_LB_UNMASKED if show_full_phone else _KEY_LB_MASKED

    base_data = None if _IS_TEST else cache.get(cache_key)
    if base_data is None:
        eligible_statuses = [Order.STATUS_CONFIRMED]
        if config.count_pending_orders:
            eligible_statuses.append(Order.STATUS_PENDING)

        orders = (
            Order.objects.filter(status__in=eligible_statuses)
            .order_by('created_at', 'id')
            .values('customer_name', 'phone_raw', 'phone_normalized', 'manual_order_weight', 'total_amount', 'created_at')
        )

        customers: dict[str, dict] = {}
        total_counted_orders = 0

        for order in orders:
            key = order['phone_normalized'] or normalize_phone(order['phone_raw'])
            if not key:
                continue
            weight = max(1, int(order['manual_order_weight'] or 1))
            amount = int(order['total_amount'] or 0)
            total_counted_orders += weight

            if key not in customers:
                customers[key] = {
                    'phone_key': key,
                    'phone_raw': order['phone_raw'],
                    'name': order['customer_name'],
                    'order_count': weight,
                    'total_spent': amount,
                    'first_order_at': order['created_at'],
                    'last_order_at': order['created_at'],
                }
            else:
                entry = customers[key]
                entry['order_count'] += weight
                entry['total_spent'] += amount
                entry['name'] = order['customer_name']
                entry['phone_raw'] = order['phone_raw']
                entry['last_order_at'] = order['created_at']

        ranked_raw = sorted(
            customers.values(),
            key=lambda c: (-c['order_count'], -c['total_spent'], c['first_order_at']),
        )

        all_rows = []
        for idx, entry in enumerate(ranked_raw, start=1):
            medal = 'gold' if idx == 1 else 'silver' if idx == 2 else 'bronze' if idx == 3 else ''
            display_phone = entry['phone_key'] if show_full_phone else mask_phone(entry['phone_key'])
            row = {
                'rank': idx,
                'medal': medal,
                'name': entry['name'],
                'initials': make_initials(entry['name']),
                'phone': display_phone,
                'phone_key': entry['phone_key'],
                'order_count': entry['order_count'],
                'total_spent': entry['total_spent'],
                'last_order_iso': entry['last_order_at'].isoformat() if entry['last_order_at'] else '',
            }
            all_rows.append(row)

        base_data = {
            'all_rows': all_rows,
            'podium': all_rows[:3],
            'total_customers': len(all_rows),
            'total_orders': total_counted_orders,
            'top_orders': all_rows[0]['order_count'] if all_rows else 0,
            'mask_phone_publicly': config.mask_phone_publicly,
            'count_pending_orders': config.count_pending_orders,
        }
        if not _IS_TEST:
            cache.set(cache_key, base_data, CACHE_TTL)

    all_rows = base_data['all_rows']
    q = (search_query or '').strip().lower()
    if q:
        q_digits = normalize_phone(q)
        filtered_rows = [
            row
            for row in all_rows
            if q in row['name'].lower()
            or q in row['phone'].lower()
            or (q_digits and q_digits in row.get('phone_key', ''))
        ]
    else:
        filtered_rows = all_rows

    if show_full_phone:
        public_podium = base_data['podium']
        public_rows = filtered_rows
    else:
        public_podium = [{k: v for k, v in r.items() if k != 'phone_key'} for r in base_data['podium']]
        public_rows = [{k: v for k, v in r.items() if k != 'phone_key'} for r in filtered_rows]

    return {
        'podium': public_podium,
        'rows': public_rows,
        'total_customers': base_data['total_customers'],
        'total_orders': base_data['total_orders'],
        'top_orders': base_data['top_orders'],
        'mask_phone_publicly': base_data['mask_phone_publicly'],
        'count_pending_orders': base_data['count_pending_orders'],
    }
