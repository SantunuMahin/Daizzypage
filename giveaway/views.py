"""Views and JSON APIs for Daizzy.online giveaway, combo ordering, and admin portal."""

import csv
import json
from datetime import datetime
from functools import wraps
from pathlib import Path
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import transaction
from django.db.models import Sum
from django.http import HttpResponse, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.utils import timezone
from django.views.decorators.http import require_GET, require_POST

from .models import ComboProduct, EventConfig, Order, OrderItem, SiteVisitor, SpecialOfferProduct, normalize_image_url
from .services import (
    generate_order_code,
    get_active_combos,
    get_active_special_offers,
    get_event_config,
    get_leaderboard,
    invalidate_giveaway_cache,
    is_valid_phone,
    normalize_phone,
    render_announcement_html,
)

ALLOWED_IMAGE_EXTENSIONS = {'.jpg', '.jpeg', '.png', '.webp', '.gif'}


def _parse_json_body(request) -> dict:
    if request.content_type and 'application/json' in request.content_type:
        try:
            data = json.loads(request.body.decode('utf-8') or '{}')
            return data if isinstance(data, dict) else {}
        except (ValueError, UnicodeDecodeError):
            return {}
    return request.POST.dict()


def _parse_bool(value, default: bool = False) -> bool:
    if isinstance(value, bool):
        return value
    if value is None:
        return default
    return str(value).strip().lower() in ('1', 'true', 'yes', 'on')


def _validate_uploaded_image(uploaded_file) -> str | None:
    if not uploaded_file:
        return None
    ext = Path(uploaded_file.name).suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTENSIONS:
        return 'Please upload a valid image file (.jpg, .jpeg, .png, .webp, or .gif).'
    if uploaded_file.size > 8 * 1024 * 1024:
        return 'Image size must be 8 MB or smaller.'
    return None


def _serialize_combo(combo: ComboProduct) -> dict:
    return {
        'id': combo.id,
        'name': combo.name,
        'badge': combo.badge,
        'items_text': combo.items_text,
        'items_list': combo.items_list,
        'custom_options_text': combo.custom_options_text,
        'price': combo.price,
        'original_price': combo.original_price,
        'savings': combo.savings,
        'stock': combo.stock,
        'image_url': combo.display_image_url,
        'raw_image_url': combo.image_url,
        'extra_image_urls': combo.extra_image_urls,
        'gallery_urls': combo.gallery_urls,
        'video_url': combo.video_url,
        'is_active': combo.is_active,
        'sort_order': combo.sort_order,
    }


def _serialize_order(order: Order) -> dict:
    return {
        'id': order.id,
        'order_code': order.order_code,
        'customer_name': order.customer_name,
        'phone': order.phone_raw,
        'phone_normalized': order.phone_normalized,
        'advance_payment_phone': order.advance_payment_phone,
        'full_address': order.full_address,
        'delivery_zone': order.delivery_zone,
        'delivery_zone_label': order.get_delivery_zone_display(),
        'delivery_charge': order.delivery_charge,
        'subtotal_amount': order.subtotal_amount,
        'source': order.source,
        'status': order.status,
        'manual_order_weight': order.manual_order_weight,
        'total_amount': order.total_amount,
        'notes': order.notes,
        'created_at_iso': order.created_at.isoformat(),
        'created_at_display': timezone.localtime(order.created_at).strftime('%d %b %Y, %I:%M %p'),
        'items': [
            {
                'combo_name': item.combo_name,
                'unit_price': item.unit_price,
                'quantity': item.quantity,
                'custom_note': item.custom_note,
                'line_total': item.line_total,
            }
            for item in order.items.all()
        ],
    }


def admin_api_required(view_func):
    """Ensure the request has an authenticated admin session."""

    @wraps(view_func)
    def _wrapped(request, *args, **kwargs):
        if not request.session.get('is_daizzy_admin'):
            return JsonResponse(
                {'ok': False, 'error': 'Admin authentication required. Please unlock the Admin Portal.'},
                status=401,
            )
        return view_func(request, *args, **kwargs)

    return _wrapped


@require_GET
def event_page(request):
    """Main ongoing giveaway event and all-customer rank leaderboard page."""
    config = get_event_config()
    leaderboard = get_leaderboard(include_unmasked=False)
    announcement_html = render_announcement_html(config.announcement_bn)
    title_words = [w for w in config.title.split() if w]

    return render(
        request,
        'giveaway/event.html',
        {
            'config': config,
            'leaderboard': leaderboard,
            'announcement_html': announcement_html,
            'title_words': title_words,
            'deadline_iso': config.deadline.isoformat(),
            'active_nav': 'event',
        },
    )


@require_GET
def combo_page(request):
    """Phase 1: Combo showcase and selection page (/combo/)."""
    config = get_event_config()
    combos = get_active_combos()
    shared_combo = None
    combo_param = (request.GET.get('combo') or '').strip()
    if combo_param.isdigit():
        cid = int(combo_param)
        shared_combo = next((c for c in combos if c.id == cid), None)

    return render(
        request,
        'giveaway/combo.html',
        {
            'config': config,
            'combos': combos,
            'shared_combo': shared_combo,
            'active_nav': 'combo',
        },
    )


@require_GET
def order_page(request):
    """Phase 2: Customer order checkout page (/order/)."""
    config = get_event_config()
    combos = get_active_combos()
    offers = get_active_special_offers()
    combos_payload = {
        str(c.id): {
            'id': c.id,
            'name': c.name,
            'price': c.price,
            'original_price': c.original_price,
            'stock': c.stock,
        }
        for c in combos
    }
    offers_payload = {
        str(o.id): {
            'id': o.id,
            'name': o.title,
            'price': o.offer_price,
            'original_price': o.original_price,
            'stock': o.stock,
        }
        for o in offers
    }

    return render(
        request,
        'giveaway/order.html',
        {
            'config': config,
            'combos': combos,
            'combos_json': json.dumps(combos_payload),
            'offers_json': json.dumps(offers_payload),
            'active_nav': 'order',
        },
    )


@require_GET
def special_offers_page(request):
    """Special Offer Products showcase page (/special-offers/)."""
    config = get_event_config()
    offers = get_active_special_offers()
    shared_offer = None
    offer_param = (request.GET.get('offer') or '').strip()
    if offer_param.isdigit():
        oid = int(offer_param)
        shared_offer = next((o for o in offers if o.id == oid), None)

    return render(
        request,
        'giveaway/special_offers.html',
        {
            'config': config,
            'offers': offers,
            'shared_offer': shared_offer,
            'active_nav': 'offers',
        },
    )


@require_GET
def admin_page(request):
    """Passcode-protected Admin Portal for combos, orders, and event management."""
    config = get_event_config()
    authenticated = bool(request.session.get('is_daizzy_admin'))

    if not authenticated:
        return render(
            request,
            'giveaway/admin.html',
            {
                'config': config,
                'authenticated': False,
                'active_nav': 'admin',
            },
        )

    combos = ComboProduct.objects.all()
    special_offers = SpecialOfferProduct.objects.all()
    orders = Order.objects.prefetch_related('items').all()
    leaderboard = get_leaderboard(include_unmasked=True)

    confirmed_qs = Order.objects.filter(status=Order.STATUS_CONFIRMED)
    total_revenue = confirmed_qs.aggregate(total=Sum('total_amount'))['total'] or 0

    visitors_qs = SiteVisitor.objects.all()
    unique_visitors = visitors_qs.count()
    total_page_views = visitors_qs.aggregate(total=Sum('visit_count'))['total'] or 0
    order_page_views = visitors_qs.aggregate(total=Sum('order_hits'))['total'] or 0
    today_start = timezone.localtime(timezone.now()).replace(hour=0, minute=0, second=0, microsecond=0)
    today_visitors = visitors_qs.filter(last_seen__gte=today_start).count()
    mobile_visitors = visitors_qs.filter(device_type='Mobile').count()
    mobile_pct = round((mobile_visitors / unique_visitors) * 100) if unique_visitors else 0
    conversion_rate = round((orders.count() / unique_visitors) * 100, 1) if unique_visitors else 0

    metrics = {
        'total_revenue': total_revenue,
        'confirmed_orders': confirmed_qs.count(),
        'pending_orders': Order.objects.filter(status=Order.STATUS_PENDING).count(),
        'ranked_customers': leaderboard['total_customers'],
        'active_combos': combos.filter(is_active=True).count(),
        'active_offers': special_offers.filter(is_active=True).count(),
        'unique_visitors': unique_visitors,
        'total_page_views': total_page_views,
        'conversion_rate': conversion_rate,
    }
    visitor_stats = {
        'unique_visitors': unique_visitors,
        'total_page_views': total_page_views,
        'today_visitors': today_visitors,
        'order_page_views': order_page_views,
        'mobile_pct': mobile_pct,
    }
    visitors = list(visitors_qs[:200])

    deadline_local = timezone.localtime(config.deadline).strftime('%Y-%m-%dT%H:%M')

    return render(
        request,
        'giveaway/admin.html',
        {
            'config': config,
            'authenticated': True,
            'combos': combos,
            'special_offers': special_offers,
            'orders': orders,
            'leaderboard': leaderboard,
            'metrics': metrics,
            'visitors': visitors,
            'visitor_stats': visitor_stats,
            'deadline_local': deadline_local,
            'active_nav': 'admin',
        },
    )


@require_GET
def api_leaderboard(request):
    """Public live leaderboard JSON endpoint with optional name/phone search."""
    config = get_event_config()
    q = request.GET.get('q', '')
    data = get_leaderboard(include_unmasked=False, search_query=q)
    data['event_status'] = config.status
    data['deadline_iso'] = config.deadline.isoformat()
    return JsonResponse({'ok': True, **data})


@require_POST
def api_create_order(request):
    """Create a customer combo order from /order/ (always open regardless of event status)."""
    config = get_event_config()

    payload = _parse_json_body(request)
    customer_name = (payload.get('customer_name') or '').strip()
    phone_raw = (payload.get('phone') or '').strip()
    advance_payment_phone = (payload.get('advance_payment_phone') or '').strip()
    full_address = (payload.get('full_address') or '').strip()
    delivery_zone_raw = (payload.get('delivery_zone') or '').strip().lower()
    items_payload = payload.get('items')

    if not customer_name or len(customer_name) < 2:
        return JsonResponse({'ok': False, 'error': 'Please enter your full name.'}, status=400)
    if not is_valid_phone(phone_raw):
        return JsonResponse(
            {'ok': False, 'error': 'Please enter a valid phone number (e.g., 017XXXXXXXX).'},
            status=400,
        )
    if not full_address or len(full_address) < 6:
        return JsonResponse({'ok': False, 'error': 'Please enter your complete delivery address.'}, status=400)

    if delivery_zone_raw:
        if delivery_zone_raw not in Order.DELIVERY_CHARGES:
            return JsonResponse(
                {'ok': False, 'error': 'Please choose Inside Feni (৳60) or Outside Feni (৳120) delivery area.'},
                status=400,
            )
        delivery_zone = delivery_zone_raw
    else:
        addr_lower = full_address.lower()
        delivery_zone = (
            Order.DELIVERY_INSIDE_FENI
            if ('feni' in addr_lower or 'ফেনী' in full_address)
            else Order.DELIVERY_OUTSIDE_FENI
        )
    delivery_charge = Order.DELIVERY_CHARGES[delivery_zone]

    yes_aliases = {'yes', 'y', 'same', 'ইয়েস', 'ইয়েস', 'হ্যাঁ', 'হ্যা'}
    cleaned_adv = advance_payment_phone.strip().lower()
    if cleaned_adv in yes_aliases:
        resolved_advance_phone = f'{phone_raw} (Same)'
    elif is_valid_phone(advance_payment_phone):
        resolved_advance_phone = normalize_phone(advance_payment_phone)
    else:
        return JsonResponse(
            {
                'ok': False,
                'error': 'ডেলিভারি নাম্বারের সাথে অ্যাডভান্স নাম্বার এক হলে "Yes / ইয়েস" লিখুন, অথবা যে নাম্বার থেকে অ্যাডভান্স করেছেন সেই পুরো মোবাইল নাম্বারটি লিখুন।',
            },
            status=400,
        )
    if not isinstance(items_payload, list) or not items_payload:
        return JsonResponse({'ok': False, 'error': 'Please select at least one combo to order.'}, status=400)

    normalized = normalize_phone(phone_raw)
    requested_items: list[tuple[str, int, int, str]] = []
    for entry in items_payload:
        if not isinstance(entry, dict):
            continue
        try:
            qty = int(entry.get('quantity', 0))
            if entry.get('offer_id') is not None:
                item_kind = 'offer'
                item_id = int(entry.get('offer_id'))
            else:
                item_kind = 'combo'
                item_id = int(entry.get('combo_id'))
        except (TypeError, ValueError):
            continue
        if qty > 0:
            note = str(entry.get('custom_note') or '').strip()[:500]
            requested_items.append((item_kind, item_id, min(qty, 50), note))

    if not requested_items:
        return JsonResponse({'ok': False, 'error': 'Select a quantity of 1 or more for at least one product.'}, status=400)

    with transaction.atomic():
        combo_ids = [iid for kind, iid, _, _ in requested_items if kind == 'combo']
        offer_ids = [iid for kind, iid, _, _ in requested_items if kind == 'offer']
        combos_by_id = {
            c.id: c
            for c in ComboProduct.objects.select_for_update().filter(id__in=combo_ids, is_active=True)
        } if combo_ids else {}
        offers_by_id = {
            o.id: o
            for o in SpecialOfferProduct.objects.select_for_update().filter(id__in=offer_ids, is_active=True)
        } if offer_ids else {}

        total_amount = 0
        order_items_to_create = []
        for kind, iid, qty, custom_note in requested_items:
            if kind == 'offer':
                offer = offers_by_id.get(iid)
                if not offer:
                    return JsonResponse({'ok': False, 'error': 'One of the selected special offers is no longer available.'}, status=400)
                if offer.stock is not None:
                    if offer.stock < qty:
                        return JsonResponse(
                            {'ok': False, 'error': f'Only {offer.stock} left for "{offer.title}".'},
                            status=400,
                        )
                    offer.stock -= qty
                    offer.save(update_fields=['stock'])

                total_amount += offer.offer_price * qty
                order_items_to_create.append(
                    OrderItem(
                        special_offer=offer,
                        combo_name=offer.title,
                        unit_price=offer.offer_price,
                        quantity=qty,
                        custom_note=custom_note,
                    )
                )
            else:
                combo = combos_by_id.get(iid)
                if not combo:
                    return JsonResponse({'ok': False, 'error': 'One of the selected combos is no longer available.'}, status=400)
                if combo.stock is not None:
                    if combo.stock < qty:
                        return JsonResponse(
                            {'ok': False, 'error': f'Only {combo.stock} left for "{combo.name}".'},
                            status=400,
                        )
                    combo.stock -= qty
                    combo.save(update_fields=['stock'])

                total_amount += combo.price * qty
                order_items_to_create.append(
                    OrderItem(
                        combo=combo,
                        combo_name=combo.name,
                        unit_price=combo.price,
                        quantity=qty,
                        custom_note=custom_note,
                    )
                )

        order = Order.objects.create(
            order_code=generate_order_code(),
            customer_name=customer_name,
            phone_raw=phone_raw,
            phone_normalized=normalized,
            advance_payment_phone=resolved_advance_phone,
            full_address=full_address,
            delivery_zone=delivery_zone,
            delivery_charge=delivery_charge,
            source=Order.SOURCE_WEB,
            status=Order.STATUS_PENDING,
            manual_order_weight=1,
            total_amount=total_amount + delivery_charge,
        )
        for item in order_items_to_create:
            item.order = order
        OrderItem.objects.bulk_create(order_items_to_create)

    invalidate_giveaway_cache()
    event_active = config.status == EventConfig.STATUS_ACTIVE
    return JsonResponse(
        {
            'ok': True,
            'order': _serialize_order(order),
            'event_active': event_active,
            'counted_immediately': event_active and config.count_pending_orders,
        },
        status=201,
    )


@require_POST
def admin_login(request):
    """Authenticate admin session via passcode."""
    config = get_event_config()
    payload = _parse_json_body(request)
    passcode = (payload.get('passcode') or '').strip()

    if not config.verify_passcode(passcode):
        if request.content_type and 'application/json' in request.content_type:
            return JsonResponse({'ok': False, 'error': 'Incorrect passcode. Please try again.'}, status=401)
        return render(
            request,
            'giveaway/admin.html',
            {
                'config': config,
                'authenticated': False,
                'login_error': 'Incorrect passcode. Please try again.',
                'active_nav': 'admin',
            },
            status=401,
        )

    request.session['is_daizzy_admin'] = True
    request.session.set_expiry(60 * 60 * 12)
    if request.content_type and 'application/json' in request.content_type:
        return JsonResponse({'ok': True})
    return redirect('giveaway:admin_page')


@require_POST
def admin_logout(request):
    """Clear admin session."""
    request.session.pop('is_daizzy_admin', None)
    if request.content_type and 'application/json' in request.content_type:
        return JsonResponse({'ok': True})
    return redirect('giveaway:admin_page')


@require_POST
@admin_api_required
def admin_save_combo(request):
    """Create or update a combo product (supports uploaded image or image URL)."""
    combo_id = (request.POST.get('combo_id') or '').strip()
    name = (request.POST.get('name') or '').strip()
    badge = (request.POST.get('badge') or '').strip()
    items_text = (request.POST.get('items_text') or '').strip()
    custom_options_text = (request.POST.get('custom_options_text') or '').strip()
    image_url = normalize_image_url(request.POST.get('image_url') or '')
    extra_image_urls = (request.POST.get('extra_image_urls') or '').strip()
    video_url = (request.POST.get('video_url') or '').strip()
    uploaded_image = request.FILES.get('image')

    if not name:
        return JsonResponse({'ok': False, 'error': 'Combo name is required.'}, status=400)
    if not items_text:
        return JsonResponse({'ok': False, 'error': 'Please list at least one item inside the combo.'}, status=400)

    try:
        price = int(request.POST.get('price') or 0)
        if price <= 0:
            raise ValueError
    except ValueError:
        return JsonResponse({'ok': False, 'error': 'Price must be a positive number.'}, status=400)

    original_price_raw = (request.POST.get('original_price') or '').strip()
    original_price = None
    if original_price_raw:
        try:
            original_price = int(original_price_raw)
        except ValueError:
            return JsonResponse({'ok': False, 'error': 'Original price must be a valid number.'}, status=400)

    stock_raw = (request.POST.get('stock') or '').strip()
    stock = None
    if stock_raw:
        try:
            stock = max(0, int(stock_raw))
        except ValueError:
            return JsonResponse({'ok': False, 'error': 'Stock must be a whole number.'}, status=400)

    try:
        sort_order = int(request.POST.get('sort_order') or 0)
    except ValueError:
        sort_order = 0

    img_error = _validate_uploaded_image(uploaded_image)
    if img_error:
        return JsonResponse({'ok': False, 'error': img_error}, status=400)

    is_active = _parse_bool(request.POST.get('is_active'), default=True)

    if combo_id:
        combo = get_object_or_404(ComboProduct, pk=combo_id)
    else:
        combo = ComboProduct()

    combo.name = name
    combo.badge = badge
    combo.items_text = items_text
    combo.custom_options_text = custom_options_text
    combo.extra_image_urls = extra_image_urls
    combo.video_url = video_url
    combo.price = price
    combo.original_price = original_price
    combo.stock = stock
    combo.is_active = is_active
    combo.sort_order = sort_order
    if uploaded_image:
        combo.image = uploaded_image
        combo.image_url = ''
    elif image_url:
        combo.image = None
        combo.image_url = image_url
    elif _parse_bool(request.POST.get('clear_image'), default=False):
        combo.image = None
        combo.image_url = ''
    elif 'image_url' in request.POST and not combo.image:
        combo.image_url = ''

    combo.save()
    invalidate_giveaway_cache()
    return JsonResponse({'ok': True, 'combo': _serialize_combo(combo)})


@require_POST
@admin_api_required
def admin_toggle_combo(request, combo_id: int):
    """Toggle a combo product's active visibility."""
    combo = get_object_or_404(ComboProduct, pk=combo_id)
    combo.is_active = not combo.is_active
    combo.save(update_fields=['is_active'])
    invalidate_giveaway_cache()
    return JsonResponse({'ok': True, 'combo': _serialize_combo(combo)})


@require_POST
@admin_api_required
def admin_delete_combo(request, combo_id: int):
    """Delete a combo product."""
    combo = get_object_or_404(ComboProduct, pk=combo_id)
    combo.delete()
    invalidate_giveaway_cache()
    return JsonResponse({'ok': True, 'deleted_id': combo_id})


def _serialize_special_offer(offer: SpecialOfferProduct) -> dict:
    return {
        'id': offer.id,
        'title': offer.title,
        'offer_badge': offer.offer_badge,
        'description': offer.description,
        'offer_price': offer.offer_price,
        'original_price': offer.original_price,
        'savings': offer.savings,
        'discount_percent': offer.discount_percent,
        'image_url': offer.display_image_url,
        'raw_image_url': offer.image_url,
        'extra_image_urls': offer.extra_image_urls,
        'gallery_urls': offer.gallery_urls,
        'video_url': offer.video_url,
        'stock': offer.stock,
        'is_active': offer.is_active,
        'sort_order': offer.sort_order,
    }


@require_POST
@admin_api_required
def admin_save_special_offer(request):
    """Create or update a special offer product."""
    offer_id = (request.POST.get('offer_id') or '').strip()
    title = (request.POST.get('title') or '').strip()
    offer_badge = (request.POST.get('offer_badge') or '').strip()
    description = (request.POST.get('description') or '').strip()
    image_url = normalize_image_url(request.POST.get('image_url') or '')
    extra_image_urls = (request.POST.get('extra_image_urls') or '').strip()
    video_url = (request.POST.get('video_url') or '').strip()
    uploaded_image = request.FILES.get('image')

    if not title:
        return JsonResponse({'ok': False, 'error': 'Product title is required.'}, status=400)

    try:
        offer_price = int(request.POST.get('offer_price') or 0)
        if offer_price <= 0:
            raise ValueError
    except ValueError:
        return JsonResponse({'ok': False, 'error': 'Offer price must be a positive number.'}, status=400)

    original_price_raw = (request.POST.get('original_price') or '').strip()
    original_price = None
    if original_price_raw:
        try:
            original_price = int(original_price_raw)
        except ValueError:
            return JsonResponse({'ok': False, 'error': 'Original price must be a valid number.'}, status=400)

    stock_raw = (request.POST.get('stock') or '').strip()
    stock = None
    if stock_raw:
        try:
            stock = max(0, int(stock_raw))
        except ValueError:
            return JsonResponse({'ok': False, 'error': 'Stock must be a whole number.'}, status=400)

    try:
        sort_order = int(request.POST.get('sort_order') or 0)
    except ValueError:
        sort_order = 0

    img_error = _validate_uploaded_image(uploaded_image)
    if img_error:
        return JsonResponse({'ok': False, 'error': img_error}, status=400)

    is_active = _parse_bool(request.POST.get('is_active'), default=True)

    if offer_id:
        offer = get_object_or_404(SpecialOfferProduct, pk=offer_id)
    else:
        offer = SpecialOfferProduct()

    offer.title = title
    offer.offer_badge = offer_badge
    offer.description = description
    offer.offer_price = offer_price
    offer.original_price = original_price
    offer.extra_image_urls = extra_image_urls
    offer.video_url = video_url
    offer.stock = stock
    offer.is_active = is_active
    offer.sort_order = sort_order
    if uploaded_image:
        offer.image = uploaded_image
        offer.image_url = ''
    elif image_url:
        offer.image = None
        offer.image_url = image_url
    elif _parse_bool(request.POST.get('clear_image'), default=False):
        offer.image = None
        offer.image_url = ''
    elif 'image_url' in request.POST and not offer.image:
        offer.image_url = ''

    offer.save()
    invalidate_giveaway_cache()
    return JsonResponse({'ok': True, 'offer': _serialize_special_offer(offer)})


@require_POST
@admin_api_required
def admin_toggle_special_offer(request, offer_id: int):
    """Toggle a special offer product's active visibility."""
    offer = get_object_or_404(SpecialOfferProduct, pk=offer_id)
    offer.is_active = not offer.is_active
    offer.save(update_fields=['is_active'])
    invalidate_giveaway_cache()
    return JsonResponse({'ok': True, 'offer': _serialize_special_offer(offer)})


@require_POST
@admin_api_required
def admin_delete_special_offer(request, offer_id: int):
    """Delete a special offer product."""
    offer = get_object_or_404(SpecialOfferProduct, pk=offer_id)
    offer.delete()
    invalidate_giveaway_cache()
    return JsonResponse({'ok': True, 'deleted_id': offer_id})


@require_POST
@admin_api_required
def admin_manual_order(request):
    """Manually create a customer order from the Admin Portal."""
    payload = _parse_json_body(request)
    customer_name = (payload.get('customer_name') or '').strip()
    phone_raw = (payload.get('phone') or '').strip()
    advance_payment_phone = (payload.get('advance_payment_phone') or '').strip()
    full_address = (payload.get('full_address') or '').strip() or 'Manual Admin Entry'
    status = (payload.get('status') or Order.STATUS_CONFIRMED).strip()
    notes = (payload.get('notes') or '').strip()

    if status not in (Order.STATUS_PENDING, Order.STATUS_CONFIRMED, Order.STATUS_CANCELLED):
        status = Order.STATUS_CONFIRMED

    if not customer_name:
        return JsonResponse({'ok': False, 'error': 'Customer name is required.'}, status=400)
    if not is_valid_phone(phone_raw):
        return JsonResponse({'ok': False, 'error': 'Valid phone number is required.'}, status=400)

    try:
        weight = max(1, int(payload.get('manual_order_weight') or 1))
    except ValueError:
        weight = 1

    try:
        custom_amount = int(payload.get('total_amount') or 0)
    except ValueError:
        custom_amount = 0

    combo_id = payload.get('combo_id')
    try:
        combo_qty = max(1, int(payload.get('combo_quantity') or 1))
    except ValueError:
        combo_qty = 1

    with transaction.atomic():
        items_to_create = []
        computed_total = max(0, custom_amount)
        if combo_id:
            combo = get_object_or_404(ComboProduct, pk=combo_id)
            line_price = combo.price * combo_qty
            if computed_total == 0:
                computed_total = line_price
            items_to_create.append(
                OrderItem(
                    combo=combo,
                    combo_name=combo.name,
                    unit_price=combo.price,
                    quantity=combo_qty,
                )
            )

        order = Order.objects.create(
            order_code=generate_order_code(),
            customer_name=customer_name,
            phone_raw=phone_raw,
            phone_normalized=normalize_phone(phone_raw),
            advance_payment_phone=advance_payment_phone,
            full_address=full_address,
            source=Order.SOURCE_MANUAL,
            status=status,
            manual_order_weight=weight,
            total_amount=computed_total,
            notes=notes,
        )
        for item in items_to_create:
            item.order = order
        if items_to_create:
            OrderItem.objects.bulk_create(items_to_create)

    invalidate_giveaway_cache()
    return JsonResponse({'ok': True, 'order': _serialize_order(order)}, status=201)


@require_POST
@admin_api_required
def admin_order_status(request, order_id: int):
    """Update an order's status (confirm/pending/cancel) or delete it."""
    order = get_object_or_404(Order, pk=order_id)
    payload = _parse_json_body(request)
    action = (payload.get('action') or '').strip().lower()

    status_map = {
        'confirm': Order.STATUS_CONFIRMED,
        'pending': Order.STATUS_PENDING,
        'cancel': Order.STATUS_CANCELLED,
    }
    if action == 'delete':
        order.delete()
        invalidate_giveaway_cache()
        return JsonResponse({'ok': True, 'deleted_id': order_id})

    if action not in status_map:
        return JsonResponse({'ok': False, 'error': 'Invalid order action.'}, status=400)

    order.status = status_map[action]
    order.save(update_fields=['status', 'updated_at'])
    invalidate_giveaway_cache()
    return JsonResponse({'ok': True, 'order': _serialize_order(order)})


@require_POST
@admin_api_required
def admin_update_event(request):
    """Update giveaway event configuration, prizes, deadline, privacy, or passcode."""
    config = get_event_config()

    title = (request.POST.get('title') or '').strip()
    subtitle = (request.POST.get('subtitle') or '').strip()
    announcement_bn = (request.POST.get('announcement_bn') or '').strip()
    status = (request.POST.get('status') or config.status).strip()
    deadline_raw = (request.POST.get('deadline') or '').strip()

    if not title or not announcement_bn:
        return JsonResponse({'ok': False, 'error': 'Event title and Bengali announcement are required.'}, status=400)

    if status not in (
        EventConfig.STATUS_COMING_SOON,
        EventConfig.STATUS_ACTIVE,
        EventConfig.STATUS_ENDED,
        EventConfig.STATUS_WINNERS,
    ):
        status = config.status

    if deadline_raw:
        try:
            parsed = datetime.fromisoformat(deadline_raw)
            if timezone.is_naive(parsed):
                parsed = parsed.replace(tzinfo=ZoneInfo('Asia/Dhaka'))
            config.deadline = parsed
        except ValueError:
            return JsonResponse({'ok': False, 'error': 'Invalid deadline date/time format.'}, status=400)

    poster_file = request.FILES.get('poster_image')
    img_error = _validate_uploaded_image(poster_file)
    if img_error:
        return JsonResponse({'ok': False, 'error': img_error}, status=400)

    config.title = title
    config.subtitle = subtitle or config.subtitle
    config.announcement_bn = announcement_bn
    config.status = status

    config.prize_1_title = (request.POST.get('prize_1_title') or config.prize_1_title).strip()
    config.prize_1_desc = (request.POST.get('prize_1_desc') or config.prize_1_desc).strip()
    config.prize_2_title = (request.POST.get('prize_2_title') or config.prize_2_title).strip()
    config.prize_2_desc = (request.POST.get('prize_2_desc') or config.prize_2_desc).strip()
    config.prize_3_title = (request.POST.get('prize_3_title') or config.prize_3_title).strip()
    config.prize_3_desc = (request.POST.get('prize_3_desc') or config.prize_3_desc).strip()

    poster_url = normalize_image_url(request.POST.get('poster_url') or '')
    if 'hero_video_url' in request.POST:
        config.hero_video_url = (request.POST.get('hero_video_url') or '').strip()
    advance_receiver = (request.POST.get('advance_receiver_phone') or '').strip()
    if advance_receiver:
        config.advance_receiver_phone = advance_receiver
    if poster_file:
        config.poster_image = poster_file
        config.poster_url = ''
    elif poster_url:
        config.poster_image = None
        config.poster_url = poster_url
    elif 'poster_url' in request.POST and not config.poster_image:
        config.poster_url = ''

    config.mask_phone_publicly = _parse_bool(request.POST.get('mask_phone_publicly'), default=True)
    config.count_pending_orders = _parse_bool(request.POST.get('count_pending_orders'), default=False)

    new_passcode = (request.POST.get('new_passcode') or '').strip()
    if new_passcode:
        if len(new_passcode) < 4:
            return JsonResponse({'ok': False, 'error': 'New passcode must be at least 4 characters.'}, status=400)
        config.set_passcode(new_passcode)

    config.save()
    invalidate_giveaway_cache()
    return JsonResponse(
        {
            'ok': True,
            'title': config.title,
            'status': config.status,
            'mask_phone_publicly': config.mask_phone_publicly,
            'count_pending_orders': config.count_pending_orders,
            'poster_url': config.display_poster_url,
            'hero_video_url': config.hero_video_url,
        }
    )


@require_GET
def admin_export_leaderboard_csv(request):
    """Export unmasked customer leaderboard as UTF-8 CSV for admin verification."""
    if not request.session.get('is_daizzy_admin'):
        return error_403(request)

    leaderboard = get_leaderboard(include_unmasked=True)
    response = HttpResponse(content_type='text/csv; charset=utf-8')
    response['Content-Disposition'] = 'attachment; filename="daizzy-giveaway-leaderboard.csv"'
    response.write('\ufeff')

    writer = csv.writer(response)
    writer.writerow(['Rank', 'Customer Name', 'Phone', 'Total Orders', 'Total Spent (BDT)'])
    for row in leaderboard['rows']:
        writer.writerow([row['rank'], row['name'], row['phone'], row['order_count'], row['total_spent']])
    return response


@require_GET
def admin_export_orders_csv(request):
    """Export full customer orders with delivery zone, advance phone, and notes as UTF-8 CSV."""
    if not request.session.get('is_daizzy_admin'):
        return error_403(request)

    response = HttpResponse(content_type='text/csv; charset=utf-8')
    response['Content-Disposition'] = 'attachment; filename="daizzy-orders.csv"'
    response.write('\ufeff')

    writer = csv.writer(response)
    writer.writerow([
        'Order Code',
        'Date',
        'Customer Name',
        'Phone',
        'Advance Phone',
        'Delivery Zone',
        'Delivery Charge (BDT)',
        'Subtotal (BDT)',
        'Total Payable (BDT)',
        'Status',
        'Source',
        'Address',
        'Items & Custom Notes',
    ])
    for order in Order.objects.prefetch_related('items').all():
        items_summary = ' | '.join(
            f"{it.combo_name} x{it.quantity}" + (f" [{it.custom_note}]" if it.custom_note else '')
            for it in order.items.all()
        )
        writer.writerow([
            order.order_code,
            timezone.localtime(order.created_at).strftime('%Y-%m-%d %H:%M'),
            order.customer_name,
            order.phone_raw,
            order.advance_payment_phone,
            order.get_delivery_zone_display(),
            order.delivery_charge,
            order.subtotal_amount,
            order.total_amount,
            order.status,
            order.source,
            order.full_address,
            items_summary or order.notes,
        ])
    return response


@require_GET
def admin_export_visitors_csv(request):
    """Export tracked unique visitor IPs and hit counts as UTF-8 CSV."""
    if not request.session.get('is_daizzy_admin'):
        return error_403(request)

    response = HttpResponse(content_type='text/csv; charset=utf-8')
    response['Content-Disposition'] = 'attachment; filename="daizzy-visitors.csv"'
    response.write('\ufeff')

    writer = csv.writer(response)
    writer.writerow([
        'IP Address',
        'Total Visits',
        'Home Views',
        'Order Views',
        'Device',
        'Referrer',
        'Last Page',
        'First Seen',
        'Last Seen',
    ])
    for v in SiteVisitor.objects.all():
        writer.writerow([
            v.ip_address,
            v.visit_count,
            v.home_hits,
            v.order_hits,
            v.device_type,
            v.referrer or 'Direct',
            v.last_path,
            timezone.localtime(v.first_seen).strftime('%Y-%m-%d %H:%M'),
            timezone.localtime(v.last_seen).strftime('%Y-%m-%d %H:%M'),
        ])
    return response


@require_POST
@admin_api_required
def admin_clear_visitors(request):
    """Clear stored visitor tracking logs from the Admin Portal."""
    deleted_count, _ = SiteVisitor.objects.all().delete()
    return JsonResponse({'ok': True, 'deleted': deleted_count})


@require_GET
def web_manifest(request):
    """Serve PWA web app manifest at root /manifest.webmanifest."""
    manifest_path = Path(settings.BASE_DIR) / 'static' / 'manifest.webmanifest'
    return HttpResponse(
        manifest_path.read_text(encoding='utf-8'),
        content_type='application/manifest+json',
    )


@require_GET
def service_worker(request):
    """Serve PWA service worker at root /sw.js for full-site scope."""
    sw_path = Path(settings.BASE_DIR) / 'static' / 'sw.js'
    resp = HttpResponse(
        sw_path.read_text(encoding='utf-8'),
        content_type='application/javascript',
    )
    resp['Cache-Control'] = 'no-cache'
    return resp


def _is_api_request(request) -> bool:
    accept = request.headers.get('Accept', '') if hasattr(request, 'headers') else ''
    return (
        request.path.startswith('/api/')
        or request.path.startswith('/admin/api/')
        or 'application/json' in accept
    )


def render_http_error(request, status_code: int, title: str, message: str):
    """Render a JSON error for API routes or the Daizzy glassmorphic error page."""
    if _is_api_request(request):
        resp = JsonResponse({'ok': False, 'status': status_code, 'error': message}, status=status_code)
        resp._daizzy_handled = True
        return resp

    try:
        resp = render(
            request,
            'giveaway/error.html',
            {
                'status_code': status_code,
                'error_title': title,
                'error_message': message,
                'active_nav': '',
            },
            status=status_code,
        )
        resp._daizzy_handled = True
        return resp
    except Exception:
        fallback = (
            f'<!doctype html><html><body style="font-family:sans-serif;padding:40px;background:#EDEDE9;color:#33302C;">'
            f'<h1>{status_code} — {title}</h1><p>{message}</p>'
            f'<p><a href="/">Return to Daizzy.online</a></p></body></html>'
        )
        return HttpResponse(fallback, status=status_code)


def error_400(request, exception=None):
    return render_http_error(
        request,
        400,
        'Bad Request',
        'Something in that request could not be processed. Please refresh and try again.',
    )


def error_403(request, exception=None):
    return render_http_error(
        request,
        403,
        'Access Denied',
        'You do not have permission to view this page, or your admin/session verification expired.',
    )


def error_404(request, exception=None):
    return render_http_error(
        request,
        404,
        'Page Not Found',
        'We could not find that page. Check the address or return to the live giveaway leaderboard.',
    )


def error_405(request):
    return render_http_error(
        request,
        405,
        'Method Not Allowed',
        'That HTTP method is not allowed for this endpoint.',
    )


def error_500(request):
    return render_http_error(
        request,
        500,
        'Server Hiccup',
        'Something went wrong on our end while loading this page. Please try again in a moment.',
    )


def csrf_failure_view(request, reason=''):
    return render_http_error(
        request,
        403,
        'Security Check Expired',
        'Your session security token expired or was missing. Please refresh the page and try again.',
    )
