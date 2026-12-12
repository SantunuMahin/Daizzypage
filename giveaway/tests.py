"""Automated tests for Daizzy.online giveaway, combo ordering, and admin portal."""

import json
from datetime import timedelta
from io import BytesIO

from django.conf import settings
from django.core.files.uploadedfile import SimpleUploadedFile
from django.http import HttpResponse
from django.test import Client, RequestFactory, TestCase
from django.urls import reverse
from django.utils import timezone
from PIL import Image

from . import views
from .middleware import VisitorTrackingMiddleware
from .models import ComboProduct, EventConfig, Order, OrderItem, SiteVisitor, SpecialOfferProduct, normalize_image_url, parse_music_info, parse_video_info
from .services import (
    get_event_config,
    get_leaderboard,
    mask_phone,
    normalize_phone,
    render_announcement_html,
)


def make_test_image_file(name='combo.png'):
    buf = BytesIO()
    Image.new('RGB', (40, 40), color=(184, 190, 221)).save(buf, format='PNG')
    return SimpleUploadedFile(name, buf.getvalue(), content_type='image/png')


class PhoneHelpersTests(TestCase):
    def test_normalize_bangladesh_variants(self):
        self.assertEqual(normalize_phone('+8801712-345678'), '01712345678')
        self.assertEqual(normalize_phone('8801712345678'), '01712345678')
        self.assertEqual(normalize_phone('01712 345 678'), '01712345678')

    def test_mask_phone(self):
        self.assertEqual(mask_phone('01712345678'), '017****5678')
        self.assertEqual(mask_phone('+8801899887766'), '018****7766')

    def test_markdown_announcement_renderer_escapes_html_and_formats(self):
        raw = (
            '# 🎉 DAIZZY.ONLINE\n\n'
            '### 🏆 পুরস্কারসমূহ\n'
            '**1st Prize:** Coffee Thermos <script>alert(1)</script>\n'
            '- Order by 21 December\n'
            '- Win prizes'
        )
        rendered = str(render_announcement_html(raw))
        self.assertIn('<h2 class="ann-h1">🎉 DAIZZY.ONLINE</h2>', rendered)
        self.assertIn('<h3 class="ann-h2">🏆 পুরস্কারসমূহ</h3>', rendered)
        self.assertIn('<strong>1st Prize:</strong>', rendered)
        self.assertIn('<ul class="ann-list">', rendered)
        self.assertIn('<li>Order by 21 December</li>', rendered)
        self.assertNotIn('<script>', rendered)
        self.assertIn('&lt;script&gt;alert(1)&lt;/script&gt;', rendered)


class OrderAndLeaderboardTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.config = get_event_config()
        self.combo = ComboProduct.objects.first()

    def test_pages_render_200(self):
        rf = RequestFactory()
        for url_name, view_fn, marker in [
            ('giveaway:event_page', views.event_page, b'Year-End'),
            ('giveaway:order_page', views.order_page, b'Curated Combos'),
            ('giveaway:admin_page', views.admin_page, b'Daizzy Admin Portal'),
        ]:
            req = rf.get(reverse(url_name))
            req.session = {}
            res = view_fn(req)
            self.assertEqual(res.status_code, 200)
            self.assertIn(marker, res.content)

        auth_req = rf.get(reverse('giveaway:admin_page'))
        auth_req.session = {'is_daizzy_admin': True}
        auth_res = views.admin_page(auth_req)
        self.assertEqual(auth_res.status_code, 200)
        self.assertIn(b'Admin Control Center', auth_res.content)

    def test_delivery_notice_is_browser_controlled_not_ip_blocked(self):
        rf = RequestFactory()
        for _ in range(2):
            req = rf.get('/combo/', HTTP_X_FORWARDED_FOR='203.0.113.10')
            res = views.combo_page(req)
            self.assertEqual(res.status_code, 200)
            self.assertIn(b'delivery-notice-modal', res.content)
            # Opened client-side via localStorage so clearing browser data shows it again
            self.assertNotIn(b'delivery-notice-backdrop is-open', res.content)

    def test_create_order_pending_not_counted_until_confirmed(self):
        base_payload = {
            'customer_name': 'Nadia Islam',
            'phone': '+8801711-223344',
            'full_address': 'House 12, Road 4, Dhanmondi, Dhaka',
            'items': [{'combo_id': self.combo.id, 'quantity': 2}],
        }
        bad_res = self.client.post(
            reverse('giveaway:api_create_order'),
            data=json.dumps({**base_payload, 'advance_payment_phone': 'না'}),
            content_type='application/json',
        )
        self.assertEqual(bad_res.status_code, 400)

        yes_res = self.client.post(
            reverse('giveaway:api_create_order'),
            data=json.dumps({**base_payload, 'advance_payment_phone': 'ইয়েস'}),
            content_type='application/json',
        )
        self.assertEqual(yes_res.status_code, 201)
        self.assertEqual(yes_res.json()['order']['advance_payment_phone'], '+8801711-223344 (Same)')

        payload = {**base_payload, 'advance_payment_phone': 'না 01811998877'}
        res = self.client.post(
            reverse('giveaway:api_create_order'),
            data=json.dumps(payload),
            content_type='application/json',
        )
        self.assertEqual(res.status_code, 201)
        data = res.json()
        self.assertEqual(data['order']['advance_payment_phone'], '01811998877')
        self.assertTrue(data['ok'])
        self.assertEqual(data['order']['delivery_zone'], Order.DELIVERY_OUTSIDE_FENI)
        self.assertEqual(data['order']['delivery_charge'], 120)
        self.assertEqual(data['order']['subtotal_amount'], self.combo.price * 2)
        self.assertEqual(data['order']['total_amount'], self.combo.price * 2 + 120)
        self.assertEqual(data['order']['status'], Order.STATUS_PENDING)

        inside_res = self.client.post(
            reverse('giveaway:api_create_order'),
            data=json.dumps({
                **base_payload,
                'full_address': 'Trunk Road, Feni Sadar',
                'delivery_zone': Order.DELIVERY_INSIDE_FENI,
                'advance_payment_phone': 'Yes',
            }),
            content_type='application/json',
        )
        self.assertEqual(inside_res.status_code, 201)
        inside_order = inside_res.json()['order']
        self.assertEqual(inside_order['delivery_zone'], Order.DELIVERY_INSIDE_FENI)
        self.assertEqual(inside_order['delivery_charge'], 60)
        self.assertEqual(inside_order['total_amount'], self.combo.price * 2 + 60)

        invalid_zone_res = self.client.post(
            reverse('giveaway:api_create_order'),
            data=json.dumps({
                **base_payload,
                'delivery_zone': 'mars',
                'advance_payment_phone': 'Yes',
            }),
            content_type='application/json',
        )
        self.assertEqual(invalid_zone_res.status_code, 400)

        # Not on leaderboard while pending (default config)
        lb = get_leaderboard()
        self.assertEqual(lb['total_customers'], 0)

        # Admin confirms order -> appears on leaderboard with masked phone
        self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )
        order_id = data['order']['id']
        confirm_res = self.client.post(
            reverse('giveaway:admin_order_status', args=[order_id]),
            data=json.dumps({'action': 'confirm'}),
            content_type='application/json',
        )
        self.assertEqual(confirm_res.status_code, 200)

        lb_after = get_leaderboard()
        self.assertEqual(lb_after['total_customers'], 1)
        self.assertEqual(lb_after['rows'][0]['name'], 'Nadia Islam')
        self.assertEqual(lb_after['rows'][0]['phone'], '017****3344')
        self.assertEqual(lb_after['rows'][0]['order_count'], 1)

    def test_ranking_aggregates_same_phone_and_sorts(self):
        Order.objects.create(
            order_code='DZ-000001',
            customer_name='Tariqul Hasan',
            phone_raw='01811112222',
            phone_normalized='01811112222',
            full_address='Chattogram',
            status=Order.STATUS_CONFIRMED,
            manual_order_weight=1,
            total_amount=900,
        )
        Order.objects.create(
            order_code='DZ-000002',
            customer_name='Tariqul Hasan',
            phone_raw='+8801811112222',
            phone_normalized='01811112222',
            full_address='Chattogram',
            status=Order.STATUS_CONFIRMED,
            manual_order_weight=2,
            total_amount=1800,
        )
        Order.objects.create(
            order_code='DZ-000003',
            customer_name='Farhana Akter',
            phone_raw='01933334444',
            phone_normalized='01933334444',
            full_address='Sylhet',
            status=Order.STATUS_CONFIRMED,
            manual_order_weight=1,
            total_amount=1200,
        )

        lb = get_leaderboard()
        self.assertEqual(lb['total_customers'], 2)
        self.assertEqual(lb['rows'][0]['name'], 'Tariqul Hasan')
        self.assertEqual(lb['rows'][0]['rank'], 1)
        self.assertEqual(lb['rows'][0]['order_count'], 3)
        self.assertEqual(lb['rows'][1]['name'], 'Farhana Akter')
        self.assertEqual(lb['rows'][1]['rank'], 2)


class AdminEndpointsTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.config = get_event_config()

    def test_admin_endpoints_require_passcode(self):
        res = self.client.post(
            reverse('giveaway:admin_manual_order'),
            data=json.dumps({'customer_name': 'Hacker', 'phone': '01700000000'}),
            content_type='application/json',
        )
        self.assertEqual(res.status_code, 401)

    def test_admin_can_add_combo_manual_order_and_update_event(self):
        login_res = self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )
        self.assertEqual(login_res.status_code, 200)

        # Add combo with image upload
        combo_res = self.client.post(
            reverse('giveaway:admin_save_combo'),
            data={
                'name': 'Custom Rose Gold Gift Combo',
                'badge': 'New',
                'items_text': '1x Thermos\n2x Coasters',
                'price': '1450',
                'original_price': '1800',
                'stock': '10',
                'is_active': '1',
                'image': make_test_image_file(),
            },
        )
        self.assertEqual(combo_res.status_code, 200)
        self.assertTrue(combo_res.json()['ok'])

        # Manual order
        mo_res = self.client.post(
            reverse('giveaway:admin_manual_order'),
            data=json.dumps(
                {
                    'customer_name': 'Sadia Karim',
                    'phone': '01612345678',
                    'full_address': 'Uttara, Dhaka',
                    'manual_order_weight': 3,
                    'total_amount': 2900,
                    'status': 'confirmed',
                }
            ),
            content_type='application/json',
        )
        self.assertEqual(mo_res.status_code, 201)

        # Update event settings: unmask phone & count pending
        ev_res = self.client.post(
            reverse('giveaway:admin_update_event'),
            data={
                'title': 'Year-End Grand Giveaway 2026',
                'subtitle': 'Daizzy.online — Making Every Moment Special!',
                'announcement_bn': self.config.announcement_bn,
                'status': EventConfig.STATUS_ACTIVE,
                'mask_phone_publicly': '0',
                'count_pending_orders': '1',
            },
        )
        self.assertEqual(ev_res.status_code, 200)
        lb = get_leaderboard()
        self.assertEqual(lb['rows'][0]['phone'], '01612345678')
        self.assertEqual(lb['rows'][0]['order_count'], 3)

    def test_non_active_event_allows_combo_orders(self):
        combo = ComboProduct.objects.create(
            name='Direct Shop Combo',
            items_text='1. Mug – 1 pc',
            price=499,
            is_active=True,
        )
        self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )

        for status_val in (EventConfig.STATUS_COMING_SOON, EventConfig.STATUS_ENDED):
            ev_res = self.client.post(
                reverse('giveaway:admin_update_event'),
                data={
                    'title': 'Year-End Grand Giveaway 2026',
                    'subtitle': 'Daizzy.online — Making Every Moment Special!',
                    'announcement_bn': self.config.announcement_bn,
                    'status': status_val,
                },
            )
            self.assertEqual(ev_res.status_code, 200)
            self.assertEqual(ev_res.json()['status'], status_val)

            order_res = self.client.post(
                reverse('giveaway:api_create_order'),
                data=json.dumps({
                    'customer_name': 'Nadia',
                    'phone': '01711223344',
                    'advance_payment_phone': 'Yes',
                    'full_address': 'House 10, Road 5, Dhanmondi, Dhaka',
                    'items': [{'combo_id': combo.id, 'quantity': 1}],
                }),
                content_type='application/json',
            )
            self.assertEqual(order_res.status_code, 201)
            body = order_res.json()
            self.assertTrue(body['ok'])
            self.assertFalse(body['event_active'])
            self.assertFalse(body['counted_immediately'])

            rf = RequestFactory()
            ev_page = views.event_page(rf.get('/'))
            self.assertIn(b'Order Combos', ev_page.content)
            self.assertNotIn(b'Preview Combos', ev_page.content)
            ord_page = views.order_page(rf.get('/order/'))
            self.assertIn(b'Place Order', ord_page.content)
            self.assertNotIn(b'no longer accepting new orders', ord_page.content)


class HttpErrorHandlersTests(TestCase):
    def test_error_handlers_render_html_for_pages(self):
        rf = RequestFactory()
        for handler_fn, code in [
            (views.error_400, 400),
            (views.error_403, 403),
            (views.error_404, 404),
            (views.error_405, 405),
            (views.error_500, 500),
            (views.csrf_failure_view, 403),
        ]:
            req = rf.get('/nonexistent-page/')
            res = handler_fn(req)
            self.assertEqual(res.status_code, code)
            self.assertIn(str(code).encode(), res.content)
            self.assertIn(b'Back to Giveaway', res.content)

    def test_error_handlers_return_json_for_api_routes(self):
        rf = RequestFactory()
        for handler_fn, code in [
            (views.error_400, 400),
            (views.error_403, 403),
            (views.error_404, 404),
            (views.error_405, 405),
            (views.error_500, 500),
        ]:
            req = rf.get('/api/unknown-endpoint/')
            res = handler_fn(req)
            self.assertEqual(res.status_code, code)
            body = json.loads(res.content.decode('utf-8'))
            self.assertFalse(body['ok'])
            self.assertEqual(body['status'], code)

    def test_405_middleware_handles_wrong_method(self):
        client = Client()
        api_res = client.get('/api/orders/')
        self.assertEqual(api_res.status_code, 405)
        self.assertEqual(api_res.json()['status'], 405)

        page_res = client.get('/admin/login/')
        self.assertEqual(page_res.status_code, 405)
        self.assertIn(b'Method Not Allowed', page_res.content)

    def test_unknown_url_renders_styled_404_and_json_api_404(self):
        client = Client()
        page_res = client.get('/sss')
        self.assertEqual(page_res.status_code, 404)
        self.assertIn(b'Page Not Found', page_res.content)

        api_res = client.get('/api/sss')
        self.assertEqual(api_res.status_code, 404)
        self.assertEqual(api_res.json()['status'], 404)

    def test_pwa_manifest_and_service_worker_served(self):
        client = Client()
        m_res = client.get('/manifest.webmanifest')
        self.assertEqual(m_res.status_code, 200)
        self.assertIn('application/manifest+json', m_res['Content-Type'])
        manifest = json.loads(m_res.content.decode('utf-8'))
        self.assertEqual(manifest['display'], 'standalone')
        self.assertTrue(len(manifest['icons']) >= 2)

        sw_res = client.get('/sw.js')
        self.assertEqual(sw_res.status_code, 200)
        self.assertIn('javascript', sw_res['Content-Type'])
        self.assertIn(b'fetch', sw_res.content)

    def test_combo_parsed_items_and_order_card_rendering(self):
        combo = ComboProduct.objects.create(
            name='স্টুডেন্টস কম্বো | Students Combo',
            price=499,
            original_price=700,
            items_text='\n'.join([
                '1. Pipe Cleaner – 70 pcs',
                '5) B-7000 Glue – 1 pc',
                '11. Pearl Net - ½ yard',
                '12. Gift Card',
            ]),
            badge='Best for students',
            is_active=True,
        )
        self.assertEqual(
            combo.parsed_items,
            [
                {'name': 'Pipe Cleaner', 'qty': '70 pcs'},
                {'name': 'B-7000 Glue', 'qty': '1 pc'},
                {'name': 'Pearl Net', 'qty': '½ yard'},
                {'name': 'Gift Card', 'qty': ''},
            ],
        )

        self.assertEqual(
            combo.title_parts,
            {'main': 'স্টুডেন্টস কম্বো', 'sub': 'Students Combo'},
        )
        combo_req = RequestFactory().get('/combo/')
        combo_res = views.combo_page(combo_req)
        self.assertEqual(combo_res.status_code, 200)
        self.assertContains(combo_res, 'স্টুডেন্টস কম্বো')
        self.assertContains(combo_res, 'Students Combo')
        self.assertContains(combo_res, 'combo-inside-box')
        self.assertContains(combo_res, '4 items')
        self.assertContains(combo_res, 'Pipe Cleaner')
        self.assertContains(combo_res, '70 pcs')
        self.assertContains(combo_res, 'B-7000 Glue')
        self.assertContains(combo_res, 'combo-item-extra')
        self.assertContains(combo_res, 'data-toggle-items')
        self.assertContains(combo_res, 'More (+1)')
        self.assertContains(combo_res, 'combo-footer')
        self.assertContains(combo_res, 'phase-combos')
        self.assertContains(combo_res, 'phase-tab-combos')
        self.assertContains(combo_res, 'phase-tab-order')
        self.assertContains(combo_res, 'proceed-to-order-btn')
        self.assertNotContains(combo_res, 'combo-search-input')

        order_req = RequestFactory().get('/order/')
        order_res = views.order_page(order_req)
        self.assertEqual(order_res.status_code, 200)
        self.assertContains(order_res, 'phase-order')
        self.assertContains(order_res, 'combos-data')
        self.assertContains(order_res, 'checkout-count-pill')
        self.assertContains(order_res, 'order-savings-row')
        self.assertContains(order_res, 'copy-order-code-btn')
        self.assertContains(order_res, 'back-to-combos-btn')
        self.assertContains(order_res, 'order-hero-bar')
        self.assertContains(order_res, 'checkout-step-head')

    def test_image_url_normalization_and_switching_from_uploaded_file(self):
        self.assertEqual(
            normalize_image_url('https://drive.google.com/file/d/1AbCdEf_123/view?usp=sharing'),
            'https://drive.google.com/thumbnail?id=1AbCdEf_123&sz=w1200',
        )
        self.assertEqual(
            normalize_image_url('i.ibb.co/xyz/photo.jpg'),
            'https://i.ibb.co/xyz/photo.jpg',
        )
        self.assertEqual(
            normalize_image_url('https://www.dropbox.com/s/abc/photo.jpg?dl=0'),
            'https://www.dropbox.com/s/abc/photo.jpg?raw=1',
        )

        self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )

        # Create combo with uploaded file from drive
        create_res = self.client.post(
            reverse('giveaway:admin_save_combo'),
            data={
                'name': 'URL Switch Test Combo',
                'items_text': '1. Rose Candle – 1 pc',
                'price': '599',
                'is_active': '1',
                'image': make_test_image_file('initial.png'),
            },
        )
        self.assertEqual(create_res.status_code, 200)
        combo_id = create_res.json()['combo']['id']
        self.assertIn('/media/', create_res.json()['combo']['image_url'])

        # Edit same combo by providing a Google Drive share link instead of a file upload
        long_url = 'https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz123456/view?usp=sharing'
        edit_res = self.client.post(
            reverse('giveaway:admin_save_combo'),
            data={
                'combo_id': str(combo_id),
                'name': 'URL Switch Test Combo',
                'items_text': '1. Rose Candle – 1 pc',
                'price': '599',
                'is_active': '1',
                'image_url': long_url,
            },
        )
        self.assertEqual(edit_res.status_code, 200)
        self.assertEqual(
            edit_res.json()['combo']['image_url'],
            'https://drive.google.com/thumbnail?id=1AbCdEfGhIjKlMnOpQrStUvWxYz123456&sz=w1200',
        )

    def test_combo_customization_note_and_whatsapp_widget(self):
        cfg = get_event_config()
        self.assertEqual(cfg.whatsapp_digits, '8801611193115')
        cfg.advance_receiver_phone = '01712-345678'
        self.assertEqual(cfg.whatsapp_digits, '8801712345678')
        cfg.advance_receiver_phone = '+880 1611-193115'
        cfg.save()

        custom_combo = ComboProduct.objects.create(
            name='Custom Gift Box',
            items_text='1. Pipe Cleaner – 50 pcs\n2. Satin Ribbon – 2 yds',
            custom_options_text='Lavender Shade, Pastel Pink, Gift Card',
            price=650,
            is_active=True,
        )
        self.assertEqual(
            custom_combo.customization_chips,
            ['Lavender Shade', 'Pastel Pink', 'Gift Card'],
        )

        fallback_combo = ComboProduct.objects.create(
            name='Starter Box',
            items_text='1. Renu – 40 pcs\n2. Costep – 1 pc',
            price=400,
            is_active=True,
        )
        self.assertIn('Renu', fallback_combo.customization_chips)
        self.assertIn('Pastel Shades', fallback_combo.customization_chips)

        combo_page_res = views.combo_page(RequestFactory().get('/combo/'))
        self.assertContains(combo_page_res, 'combo-custom-wrap')
        self.assertContains(combo_page_res, 'Lavender Shade')

        order_page_res = views.order_page(RequestFactory().get('/order/'))
        self.assertContains(order_page_res, 'Inside Feni')
        self.assertContains(order_page_res, 'Outside Feni')
        self.assertContains(order_page_res, '৳60')
        self.assertContains(order_page_res, '৳120')
        self.assertContains(order_page_res, 'https://api.whatsapp.com/send?phone=8801611193115')
        self.assertContains(order_page_res, 'wa-chat-root')
        self.assertContains(order_page_res, 'wa-chat-box')

        event_page_res = views.event_page(RequestFactory().get('/'))
        self.assertContains(event_page_res, 'wa-chat-root')
        self.assertContains(event_page_res, '+880 1611-193115')
        self.assertNotContains(event_page_res, '{{ daizzy_contact_phone')
        self.assertContains(event_page_res, 'hero-status-callout')
        self.assertContains(event_page_res, 'data-toggle-announcement')

        order_res = self.client.post(
            reverse('giveaway:api_create_order'),
            data=json.dumps({
                'customer_name': 'Farhana Rahman',
                'phone': '01755667788',
                'advance_payment_phone': 'Yes',
                'full_address': 'Mirpur 10, Dhaka',
                'items': [
                    {
                        'combo_id': custom_combo.id,
                        'quantity': 1,
                        'custom_note': 'Selected: Lavender Shade | Note: Happy Birthday card',
                    }
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(order_res.status_code, 201)
        data = order_res.json()
        self.assertEqual(
            data['order']['items'][0]['custom_note'],
            'Selected: Lavender Shade | Note: Happy Birthday card',
        )

        # Admin portal renders customer's custom note on the order row
        auth_req = RequestFactory().get(reverse('giveaway:admin_page'))
        auth_req.session = {'is_daizzy_admin': True}
        admin_res = views.admin_page(auth_req)
        self.assertEqual(admin_res.status_code, 200)
        self.assertIn(b'Selected: Lavender Shade | Note: Happy Birthday card', admin_res.content)

    def test_combo_video_url_parsing_admin_save_and_rendering(self):
        yt = parse_video_info('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
        self.assertEqual(yt['kind'], 'iframe')
        self.assertEqual(yt['embed_url'], 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&playsinline=1')
        self.assertEqual(yt['thumb_url'], 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg')

        shorts = parse_video_info('https://youtube.com/shorts/AbCdEf12345')
        self.assertEqual(shorts['kind'], 'iframe')
        self.assertEqual(shorts['embed_url'], 'https://www.youtube.com/embed/AbCdEf12345?autoplay=1&rel=0&playsinline=1')

        vimeo = parse_video_info('https://vimeo.com/123456789')
        self.assertEqual(vimeo['kind'], 'iframe')
        self.assertEqual(vimeo['embed_url'], 'https://player.vimeo.com/video/123456789?autoplay=1')

        drive = parse_video_info('https://drive.google.com/file/d/1DriveFileId123/view?usp=sharing')
        self.assertEqual(drive['kind'], 'iframe')
        self.assertEqual(drive['embed_url'], 'https://drive.google.com/file/d/1DriveFileId123/preview')

        mp4 = parse_video_info('https://cdn.example.com/demo.mp4')
        self.assertEqual(mp4['kind'], 'video')

        ext = parse_video_info('https://www.tiktok.com/@daizzy/video/987654')
        self.assertEqual(ext['kind'], 'external')

        self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )
        save_res = self.client.post(
            reverse('giveaway:admin_save_combo'),
            data={
                'name': 'Video Demo Combo',
                'items_text': '1. Pipe Cleaner – 70 pcs',
                'price': '599',
                'is_active': '1',
                'video_url': 'https://youtu.be/dQw4w9WgXcQ',
            },
        )
        self.assertEqual(save_res.status_code, 200)
        self.assertEqual(save_res.json()['combo']['video_url'], 'https://youtu.be/dQw4w9WgXcQ')

        combo_res = views.combo_page(RequestFactory().get('/combo/'))
        self.assertContains(combo_res, 'data-watch-video')
        self.assertContains(combo_res, 'Watch Video')
        self.assertContains(combo_res, 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=1&amp;rel=0&amp;playsinline=1')
        self.assertContains(combo_res, 'combo-video-modal')

        # Event Hero Video URL takes priority over poster image when set
        ev_no_video = views.event_page(RequestFactory().get('/'))
        self.assertNotContains(ev_no_video, 'hero-video-embed')
        self.assertContains(ev_no_video, 'Poster')

        cfg = get_event_config()
        ev_update = self.client.post(
            reverse('giveaway:admin_update_event'),
            data={
                'title': cfg.title,
                'subtitle': cfg.subtitle,
                'announcement_bn': cfg.announcement_bn,
                'status': cfg.status,
                'hero_video_url': 'https://youtu.be/dQw4w9WgXcQ',
            },
        )
        self.assertEqual(ev_update.status_code, 200)
        self.assertEqual(ev_update.json()['hero_video_url'], 'https://youtu.be/dQw4w9WgXcQ')

        ev_with_video = views.event_page(RequestFactory().get('/'))
        self.assertContains(ev_with_video, 'hero-video-embed')
        self.assertContains(ev_with_video, 'https://www.youtube.com/embed/dQw4w9WgXcQ?autoplay=0&amp;rel=0&amp;playsinline=1')

    def test_visitor_ip_tracking_and_admin_exports(self):
        rf = RequestFactory()
        mw = VisitorTrackingMiddleware(lambda req: HttpResponse('ok', status=200))

        # Bot/healthcheck UAs are ignored
        mw(rf.get('/', HTTP_X_FORWARDED_FOR='198.51.100.1', HTTP_USER_AGENT='Go-http-client/1.1'))
        self.assertEqual(SiteVisitor.objects.count(), 0)

        # Real mobile visitor hits / and /order/
        mw(rf.get(
            '/',
            HTTP_X_FORWARDED_FOR='203.0.113.55',
            HTTP_USER_AGENT='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile',
            HTTP_REFERER='https://l.facebook.com/',
        ))
        mw(rf.get(
            '/order/',
            HTTP_X_FORWARDED_FOR='203.0.113.55',
            HTTP_USER_AGENT='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile',
        ))
        # Second unique visitor on desktop
        mw(rf.get(
            '/',
            HTTP_X_FORWARDED_FOR='203.0.113.77',
            HTTP_USER_AGENT='Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        ))

        self.assertEqual(SiteVisitor.objects.count(), 2)
        v1 = SiteVisitor.objects.get(ip_address='203.0.113.55')
        self.assertEqual(v1.visit_count, 2)
        self.assertEqual(v1.home_hits, 1)
        self.assertEqual(v1.order_hits, 1)
        self.assertEqual(v1.device_type, 'Mobile')
        self.assertEqual(v1.last_path, '/order/')
        self.assertEqual(v1.referrer, 'l.facebook.com')

        # Unauthenticated CSV exports are blocked
        client = Client()
        self.assertEqual(client.get(reverse('giveaway:admin_export_visitors_csv')).status_code, 403)
        self.assertEqual(client.get(reverse('giveaway:admin_export_orders_csv')).status_code, 403)

        # Authenticated admin sees Visitors tab & can export/clear
        auth_req = rf.get(reverse('giveaway:admin_page'))
        auth_req.session = {'is_daizzy_admin': True}
        admin_res = views.admin_page(auth_req)
        self.assertEqual(admin_res.status_code, 200)
        self.assertIn(b'tab-visitors', admin_res.content)
        self.assertIn(b'203.0.113.55', admin_res.content)
        self.assertIn(b'203.0.113.77', admin_res.content)

        client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )
        vis_csv = client.get(reverse('giveaway:admin_export_visitors_csv'))
        self.assertEqual(vis_csv.status_code, 200)
        self.assertIn(b'203.0.113.55', vis_csv.content)

        ord_csv = client.get(reverse('giveaway:admin_export_orders_csv'))
        self.assertEqual(ord_csv.status_code, 200)
        self.assertIn(b'Delivery Zone', ord_csv.content)

        clear_res = client.post(reverse('giveaway:admin_clear_visitors'))
        self.assertEqual(clear_res.status_code, 200)
        self.assertEqual(clear_res.json()['deleted'], 2)
        self.assertEqual(SiteVisitor.objects.count(), 0)

    def test_special_offer_products_page_and_admin_crud(self):
        self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )
        create_res = self.client.post(
            reverse('giveaway:admin_save_special_offer'),
            data={
                'title': 'Daisy Velvet Pouch',
                'offer_badge': '25% OFF',
                'description': 'Soft handmade pouch on special offer.',
                'offer_price': '300',
                'original_price': '400',
                'image_url': 'https://example.com/offer-1.jpg',
                'extra_image_urls': 'https://example.com/offer-2.jpg\nhttps://example.com/offer-3.jpg',
                'is_active': '1',
            },
        )
        self.assertEqual(create_res.status_code, 200)
        offer_id = create_res.json()['offer']['id']
        self.assertEqual(create_res.json()['offer']['savings'], 100)
        self.assertEqual(len(create_res.json()['offer']['gallery_urls']), 3)

        page_res = views.special_offers_page(RequestFactory().get('/special-offers/'))
        self.assertEqual(page_res.status_code, 200)
        self.assertContains(page_res, 'Daisy Velvet Pouch')
        self.assertContains(page_res, '25% OFF')
        self.assertContains(page_res, 'Save ৳100')
        self.assertContains(page_res, 'gallery-nav-btn')
        self.assertContains(page_res, 'https://example.com/offer-2.jpg')
        self.assertContains(page_res, 'data-select-offer')
        self.assertContains(page_res, 'Buy Now')
        self.assertNotContains(page_res, 'Order on WhatsApp')

        # Customer can place an order for a special offer product via /api/orders/
        ord_res = self.client.post(
            reverse('giveaway:api_create_order'),
            data=json.dumps({
                'customer_name': 'Rafi Ahmed',
                'phone': '01711223344',
                'full_address': 'Station Road, Feni',
                'delivery_zone': 'inside_feni',
                'advance_payment_phone': 'Yes',
                'items': [{'offer_id': offer_id, 'quantity': 2}],
            }),
            content_type='application/json',
        )
        self.assertEqual(ord_res.status_code, 201)
        self.assertEqual(ord_res.json()['order']['total_amount'], 660)  # 300*2 + 60 delivery

        # Customer can also combine both ComboProduct and SpecialOfferProduct in one order
        combo = ComboProduct.objects.create(
            name='Mini Gift Combo',
            items_text='1. Candle – 1 pc',
            price=450,
            is_active=True,
        )
        mixed_res = self.client.post(
            reverse('giveaway:api_create_order'),
            data=json.dumps({
                'customer_name': 'Nabila Tasnim',
                'phone': '01811223344',
                'full_address': 'Dhanmondi, Dhaka',
                'delivery_zone': 'outside_feni',
                'advance_payment_phone': 'Yes',
                'items': [
                    {'combo_id': combo.id, 'quantity': 1, 'custom_note': 'Pastel'},
                    {'offer_id': offer_id, 'quantity': 1},
                ],
            }),
            content_type='application/json',
        )
        self.assertEqual(mixed_res.status_code, 201)
        self.assertEqual(mixed_res.json()['order']['total_amount'], 870)  # 450 + 300 + 120 delivery
        self.assertEqual(len(mixed_res.json()['order']['items']), 2)

        toggle_res = self.client.post(reverse('giveaway:admin_toggle_special_offer', args=[offer_id]))
        self.assertEqual(toggle_res.status_code, 200)
        self.assertFalse(toggle_res.json()['offer']['is_active'])

        hidden_res = views.special_offers_page(RequestFactory().get('/special-offers/'))
        self.assertNotContains(hidden_res, 'Daisy Velvet Pouch')

        del_res = self.client.post(reverse('giveaway:admin_delete_special_offer', args=[offer_id]))
        self.assertEqual(del_res.status_code, 200)
        self.assertEqual(SpecialOfferProduct.objects.count(), 0)

    def test_event_page_countdown_hydration_fallback_and_leaderboard_controls(self):
        cfg = get_event_config()
        self.assertEqual(cfg.display_poster_url, '/static/images/icon-512.png')

        # Active future deadline hydrates numeric countdown without '--' flash
        cfg.status = EventConfig.STATUS_ACTIVE
        cfg.deadline = timezone.now() + timedelta(days=3, hours=4)
        cfg.save()

        combo = ComboProduct.objects.create(name='Rank Combo', items_text='1. Mug', price=500)
        order = Order.objects.create(
            order_code='DZ-991122',
            customer_name='Tariqul Hasan',
            phone_raw='01755556666',
            phone_normalized='01755556666',
            full_address='Feni Sadar',
            total_amount=500,
            status=Order.STATUS_CONFIRMED,
        )
        OrderItem.objects.create(
            order=order,
            combo=combo,
            combo_name=combo.name,
            unit_price=500,
            quantity=1,
        )

        active_res = views.event_page(RequestFactory().get('/'))
        self.assertContains(active_res, '<span class="big-number" id="cd-days">03</span>', html=True)
        self.assertNotContains(active_res, 'giveaway-poster.jpg')
        self.assertContains(active_res, 'id="rank-search-clear"')
        self.assertContains(active_res, 'data-rank-key="Tariqul Hasan-017****6666"')

        # Non-active status hides countdown grid server-side to avoid CLS flash
        cfg.status = EventConfig.STATUS_COMING_SOON
        cfg.save()
        soon_res = views.event_page(RequestFactory().get('/'))
        self.assertContains(soon_res, 'id="countdown-grid" style="display:none;"')
        self.assertContains(soon_res, 'Next giveaway launching soon')

    def test_public_order_lookup_and_privacy_guard(self):
        combo = ComboProduct.objects.create(name='Tracker Combo', items_text='1. Mug', price=600)
        order = Order.objects.create(
            order_code='DZ-774411',
            customer_name='Sadia Rahman',
            phone_raw='01712349876',
            phone_normalized='01712349876',
            full_address='Chittagong',
            delivery_zone=Order.DELIVERY_OUTSIDE_FENI,
            delivery_charge=120,
            total_amount=720,
            status=Order.STATUS_CONFIRMED,
        )
        OrderItem.objects.create(
            order=order,
            combo=combo,
            combo_name=combo.name,
            unit_price=600,
            quantity=1,
            custom_note='Pink ribbon',
        )

        # Missing params -> 400
        bad_res = self.client.get(reverse('giveaway:api_order_lookup'), {'code': 'DZ-774411', 'phone_last4': '12'})
        self.assertEqual(bad_res.status_code, 400)

        # Wrong last 4 phone digits -> 404 (privacy protection)
        wrong_res = self.client.get(reverse('giveaway:api_order_lookup'), {'code': 'DZ-774411', 'phone_last4': '0000'})
        self.assertEqual(wrong_res.status_code, 404)

        # Valid code + last4 -> 200 with status, items, and live rank
        ok_res = self.client.get(reverse('giveaway:api_order_lookup'), {'code': 'dz-774411', 'phone_last4': '9876'})
        self.assertEqual(ok_res.status_code, 200)
        payload = ok_res.json()
        self.assertTrue(payload['ok'])
        self.assertEqual(payload['order']['status'], Order.STATUS_CONFIRMED)
        self.assertEqual(payload['order']['items'][0]['custom_note'], 'Pink ribbon')
        self.assertEqual(payload['order']['rank']['rank'], 1)

    def test_admin_quick_stock_adjustment_and_global_ui_elements(self):
        combo = ComboProduct.objects.create(name='Stock Combo', items_text='1. Candle', price=400, stock=3)
        offer = SpecialOfferProduct.objects.create(title='Stock Offer', offer_price=250, stock=2)

        unauth = self.client.post(
            reverse('giveaway:admin_adjust_stock'),
            data=json.dumps({'kind': 'combo', 'item_id': combo.id, 'delta': 5}),
            content_type='application/json',
        )
        self.assertEqual(unauth.status_code, 401)

        self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )

        inc_res = self.client.post(
            reverse('giveaway:admin_adjust_stock'),
            data=json.dumps({'kind': 'combo', 'item_id': combo.id, 'delta': 5}),
            content_type='application/json',
        )
        self.assertEqual(inc_res.status_code, 200)
        self.assertEqual(inc_res.json()['stock'], 8)

        floor_res = self.client.post(
            reverse('giveaway:admin_adjust_stock'),
            data=json.dumps({'kind': 'offer', 'item_id': offer.id, 'delta': -10}),
            content_type='application/json',
        )
        self.assertEqual(floor_res.status_code, 200)
        self.assertEqual(floor_res.json()['stock'], 0)

        rf = RequestFactory()
        for path, view_fn in (
            ('/', views.event_page),
            ('/combo/', views.combo_page),
            ('/special-offers/', views.special_offers_page),
            ('/order/', views.order_page),
        ):
            res = view_fn(rf.get(path))
            self.assertEqual(res.status_code, 200)
            self.assertContains(res, 'data-nav-cart-badge')
            self.assertContains(res, 'id="track-order-modal"')
            self.assertContains(res, 'id="scroll-top-btn"')
            self.assertNotContains(res, 'giveaway-poster.jpg')

    def test_event_love_react_and_reviews_with_admin_moderation(self):
        # Toggle Love React twice (1 -> 0) for same client cookie
        love_res1 = self.client.post(reverse('giveaway:api_toggle_event_love'), data='{}', content_type='application/json')
        self.assertEqual(love_res1.status_code, 200)
        self.assertTrue(love_res1.json()['loved'])
        self.assertEqual(love_res1.json()['love_count'], 1)

        love_res2 = self.client.post(reverse('giveaway:api_toggle_event_love'), data='{}', content_type='application/json')
        self.assertEqual(love_res2.status_code, 200)
        self.assertFalse(love_res2.json()['loved'])
        self.assertEqual(love_res2.json()['love_count'], 0)

        # Review validation rejects too-short comments
        bad_rev = self.client.post(
            reverse('giveaway:api_submit_event_review'),
            data=json.dumps({'reviewer_name': 'Arafat', 'rating': 5, 'comment': 'Hi'}),
            content_type='application/json',
        )
        self.assertEqual(bad_rev.status_code, 400)

        # Valid review with loved=True publishes immediately and adds Love reaction
        good_rev = self.client.post(
            reverse('giveaway:api_submit_event_review'),
            data=json.dumps({
                'reviewer_name': 'Nusrat Jahan',
                'rating': 5,
                'comment': 'Super fast delivery and lovely packaging!',
                'loved': True,
            }),
            content_type='application/json',
        )
        self.assertEqual(good_rev.status_code, 201)
        payload = good_rev.json()
        self.assertTrue(payload['ok'])
        self.assertEqual(payload['love_count'], 1)
        self.assertTrue(payload['viewer_loved'])
        review_id = payload['review']['id']

        ev_res = views.event_page(RequestFactory().get('/'))
        self.assertContains(ev_res, 'id="hero-love-btn"')
        self.assertContains(ev_res, 'id="share-reviews-btn"')
        self.assertContains(ev_res, 'data-share-reviews')
        self.assertContains(ev_res, 'id="love-milestone-text"')
        self.assertContains(ev_res, 'id="live-activity-strip"')
        self.assertContains(ev_res, 'data-love-doubletap')
        self.assertContains(ev_res, 'Nusrat Jahan')
        self.assertContains(ev_res, 'Super fast delivery and lovely packaging!')

        # Featured combos/offers and admin card-tables render cleanly
        ComboProduct.objects.create(name='Hot Test Combo', items_text='1. Mug', price=499, stock=3)
        ev_featured = views.event_page(RequestFactory().get('/'))
        self.assertContains(ev_featured, 'showcase-section')
        self.assertContains(ev_featured, 'Only 3 left')

        admin_req = RequestFactory().get('/admin/')
        admin_req.session = {'is_daizzy_admin': True}
        admin_res = views.admin_page(admin_req)
        self.assertContains(admin_res, 'admin-orders-table')
        self.assertContains(admin_res, 'admin-visitors-table')
        self.assertContains(admin_res, 'insert-clean-ann-btn')

        # Admin moderation requires auth, hides from public view, and deletes cleanly
        unauth_toggle = self.client.post(reverse('giveaway:admin_toggle_event_review', args=[review_id]))
        self.assertEqual(unauth_toggle.status_code, 401)

        self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )
        hide_res = self.client.post(reverse('giveaway:admin_toggle_event_review', args=[review_id]))
        self.assertEqual(hide_res.status_code, 200)
        self.assertFalse(hide_res.json()['is_approved'])

        ev_hidden = views.event_page(RequestFactory().get('/'))
        self.assertNotContains(ev_hidden, 'Super fast delivery and lovely packaging!')

        del_res = self.client.post(reverse('giveaway:admin_delete_event_review', args=[review_id]))
        self.assertEqual(del_res.status_code, 200)

    def test_event_music_url_parsing_admin_save_and_rendering(self):
        sp = parse_music_info('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=abc')
        self.assertEqual(sp['kind'], 'spotify')
        self.assertIn('https://open.spotify.com/embed/track/4cOdK2wGLETKBW3PvgPWqT', sp['embed_url'])

        yt = parse_music_info('https://youtu.be/dQw4w9WgXcQ')
        self.assertEqual(yt['kind'], 'youtube')
        self.assertIn('enablejsapi=1', yt['embed_url'])

        mp3 = parse_music_info('https://cdn.example.com/theme.mp3')
        self.assertEqual(mp3['kind'], 'audio')

        self.client.post(
            reverse('giveaway:admin_login'),
            data=json.dumps({'passcode': settings.DAIZZY_ADMIN_PASSCODE}),
            content_type='application/json',
        )
        cfg = get_event_config()
        res = self.client.post(
            reverse('giveaway:admin_update_event'),
            data={
                'title': cfg.title,
                'subtitle': cfg.subtitle,
                'announcement_bn': cfg.announcement_bn,
                'status': cfg.status,
                'hero_music_url': 'https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT',
                'hero_music_autoplay': '1',
            },
        )
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()['hero_music_autoplay'])

        ev_res = views.event_page(RequestFactory().get('/'))
        self.assertContains(ev_res, 'id="hero-music-btn"')
        self.assertContains(ev_res, 'id="floating-music-btn"')
        self.assertContains(ev_res, 'data-music-kind="spotify"')
        self.assertContains(ev_res, 'data-music-autoplay="1"')

        combo_res = views.combo_page(RequestFactory().get('/combo/'))
        self.assertContains(combo_res, 'id="floating-music-btn"')

        # Switch to manual YouTube mode
        res2 = self.client.post(
            reverse('giveaway:admin_update_event'),
            data={
                'title': cfg.title,
                'subtitle': cfg.subtitle,
                'announcement_bn': cfg.announcement_bn,
                'status': cfg.status,
                'hero_music_url': 'https://youtu.be/dQw4w9WgXcQ',
                'hero_music_autoplay': '0',
            },
        )
        self.assertEqual(res2.status_code, 200)
        self.assertFalse(res2.json()['hero_music_autoplay'])

        ev_res2 = views.event_page(RequestFactory().get('/'))
        self.assertContains(ev_res2, 'id="floating-music-btn"')
        self.assertContains(ev_res2, 'data-music-kind="youtube"')
        self.assertContains(ev_res2, 'data-music-autoplay="0"')



