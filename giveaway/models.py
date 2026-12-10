"""Database models for Daizzy.online giveaway event, combos, and orders."""

import re
from datetime import datetime
from urllib.parse import quote
from zoneinfo import ZoneInfo

from django.conf import settings
from django.contrib.auth.hashers import check_password, make_password
from django.db import models

DEFAULT_ANNOUNCEMENT_BN = (
    "🎉 বছরের শেষটা হোক Daizzy-এর সঙ্গে আনন্দ ও চমকে ভরপুর! 🎉\n\n"
    "প্রিয় Daizzy পরিবার,\n\n"
    "আপনাদের জন্য বছরের সবচেয়ে বড় ও আকর্ষণীয় আয়োজন নিয়ে হাজির হচ্ছে Daizzy.online! ❤️\n\n"
    "বছরজুড়ে আপনাদের ভালোবাসা, বিশ্বাস এবং সহযোগিতার জন্য আমরা আয়োজন করতে যাচ্ছি একটি বিশেষ Year-End Grand Giveaway Event!\n\n"
    "এবার থাকছে অর্ডারের ভিত্তিতে আকর্ষণীয় সব পুরস্কার!\n\n"
    "🏆 1st Prize (Grand Prize): টপ ১ম বিজয়ীর জন্য থাকছে দারুণ এক গ্র্যান্ড সারপ্রাইজ গিফট!\n"
    "🥈 2nd Prize (Special Prize): টপ ২য় বিজয়ীর জন্য থাকছে আকর্ষণীয় স্পেশাল গিফট!\n"
    "🥉 3rd Prize (Surprise Prize): থাকছে আরও একটি চমৎকার ও আকর্ষণীয় সারপ্রাইজ গিফট!\n\n"
    "✨ অংশগ্রহণ করবেন কীভাবে?\n"
    "নিয়ম একদম সহজ!\n"
    "আগামী 21 ডিসেম্বর পর্যন্ত Daizzy.online থেকে যেসব সম্মানিত কাস্টমার সবচেয়ে বেশি অর্ডার করবেন, তাদের মধ্য থেকেই নির্বাচিত হবেন আমাদের বিজয়ীরা!\n"
    "অর্থাৎ, যত বেশি অর্ডার, পুরস্কার জেতার তত বেশি সুযোগ!\n\n"
    "তাই আর দেরি কেন? আজই অর্ডার করুন Daizzy.online থেকে এবং হয়ে উঠুন আমাদের Grand Giveaway-এর বিজয়ী!\n\n"
    "💜 আপনাদের ভালোবাসাই আমাদের সবচেয়ে বড় অনুপ্রেরণা।\n"
    "Daizzy.online — Making Every Moment Special!\n\n"
    "সবাইকে অসংখ্য ধন্যবাদ। আমাদের সঙ্গে থাকুন, কেনাকাটা করুন এবং জিতে নিন দারুণ সব উপহার!"
)


def default_event_deadline():
    """Return 21 December 2026 23:59:59 Asia/Dhaka."""
    return datetime(2026, 12, 21, 23, 59, 59, tzinfo=ZoneInfo('Asia/Dhaka'))


def normalize_image_url(raw_url: str) -> str:
    """Normalize pasted image URLs (Google Drive share links, Dropbox, bare domains)."""
    url = (raw_url or '').strip()
    if not url:
        return ''
    if url.startswith('/'):
        return url

    if not re.match(r'^https?://', url, flags=re.IGNORECASE):
        if url.startswith('//'):
            url = f'https:{url}'
        elif '.' in url.split('/')[0]:
            url = f'https://{url}'

    drive_match = (
        re.search(r'drive\.google\.com/file/d/([A-Za-z0-9_-]+)', url)
        or re.search(r'drive\.google\.com/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]+)', url)
        or re.search(r'drive\.google\.com/thumbnail\?[^#]*\bid=([A-Za-z0-9_-]+)', url)
    )
    if drive_match:
        file_id = drive_match.group(1)
        return f'https://drive.google.com/thumbnail?id={file_id}&sz=w1200'

    if 'dropbox.com/' in url:
        if 'dl=0' in url:
            url = url.replace('dl=0', 'raw=1')
        elif 'dl=1' in url:
            url = url.replace('dl=1', 'raw=1')
        elif 'raw=1' not in url:
            sep = '&' if '?' in url else '?'
            url = f'{url}{sep}raw=1'

    return url


def parse_video_info(raw_url: str) -> dict[str, str] | None:
    """Parse YouTube, Shorts, Vimeo, Drive, Facebook, MP4, or external video URLs."""
    url = (raw_url or '').strip()
    if not url:
        return None
    if not re.match(r'^https?://', url, flags=re.IGNORECASE) and not url.startswith('/'):
        if url.startswith('//'):
            url = f'https:{url}'
        elif '.' in url.split('/')[0]:
            url = f'https://{url}'

    yt_match = (
        re.search(r'(?:youtube\.com/watch\?(?:[^#]*&)?v=|youtu\.be/|youtube\.com/(?:shorts|embed|live)/)([A-Za-z0-9_-]{11})', url)
    )
    if yt_match:
        vid = yt_match.group(1)
        return {
            'kind': 'iframe',
            'embed_url': f'https://www.youtube.com/embed/{vid}?autoplay=1&rel=0&playsinline=1',
            'hero_embed_url': f'https://www.youtube.com/embed/{vid}?autoplay=0&rel=0&playsinline=1',
            'watch_url': url,
            'thumb_url': f'https://i.ytimg.com/vi/{vid}/hqdefault.jpg',
        }

    vimeo_match = re.search(r'vimeo\.com/(?:video/)?(\d+)', url)
    if vimeo_match:
        vid = vimeo_match.group(1)
        return {
            'kind': 'iframe',
            'embed_url': f'https://player.vimeo.com/video/{vid}?autoplay=1',
            'hero_embed_url': f'https://player.vimeo.com/video/{vid}?autoplay=0',
            'watch_url': url,
            'thumb_url': '',
        }

    drive_match = (
        re.search(r'drive\.google\.com/file/d/([A-Za-z0-9_-]+)', url)
        or re.search(r'drive\.google\.com/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]+)', url)
    )
    if drive_match:
        file_id = drive_match.group(1)
        return {
            'kind': 'iframe',
            'embed_url': f'https://drive.google.com/file/d/{file_id}/preview',
            'watch_url': url,
            'thumb_url': '',
        }

    if re.search(r'(?:facebook\.com|fb\.watch)/', url, flags=re.IGNORECASE):
        encoded_fb = quote(url, safe="")
        return {
            'kind': 'iframe',
            'embed_url': f'https://www.facebook.com/plugins/video.php?href={encoded_fb}&show_text=false&autoplay=1',
            'hero_embed_url': f'https://www.facebook.com/plugins/video.php?href={encoded_fb}&show_text=false&autoplay=false',
            'watch_url': url,
            'thumb_url': '',
        }

    if re.search(r'\.(mp4|webm|mov|m4v)(?:[?#].*)?$', url, flags=re.IGNORECASE):
        return {
            'kind': 'video',
            'embed_url': url,
            'watch_url': url,
            'thumb_url': '',
        }

    return {
        'kind': 'external',
        'embed_url': url,
        'watch_url': url,
        'thumb_url': '',
    }


def parse_music_info(raw_url: str) -> dict[str, str] | None:
    """Parse Spotify, YouTube, or direct audio URLs into an embeddable music player descriptor."""
    url = (raw_url or '').strip()
    if not url:
        return None
    if not re.match(r'^https?://', url, flags=re.IGNORECASE) and not url.startswith('/'):
        if url.startswith('//'):
            url = f'https:{url}'
        elif '.' in url.split('/')[0]:
            url = f'https://{url}'

    sp_match = re.search(
        r'open\.spotify\.com/(?:intl-[a-z-]+/)?(track|album|playlist|episode)/([A-Za-z0-9]+)',
        url,
        flags=re.IGNORECASE,
    )
    if sp_match:
        sp_type = sp_match.group(1).lower()
        sp_id = sp_match.group(2)
        return {
            'kind': 'spotify',
            'embed_url': f'https://open.spotify.com/embed/{sp_type}/{sp_id}?utm_source=generator&theme=0',
            'watch_url': url,
            'item_id': sp_id,
        }

    yt_match = re.search(
        r'(?:youtube\.com/watch\?(?:[^#]*&)?v=|youtu\.be/|youtube\.com/(?:shorts|embed|live)/)([A-Za-z0-9_-]{11})',
        url,
    )
    if yt_match:
        vid = yt_match.group(1)
        return {
            'kind': 'youtube',
            'embed_url': f'https://www.youtube.com/embed/{vid}?enablejsapi=1&playsinline=1&rel=0&loop=1&playlist={vid}',
            'watch_url': url,
            'item_id': vid,
        }

    if re.search(r'\.(mp3|wav|ogg|m4a|aac|flac)(?:[?#].*)?$', url, flags=re.IGNORECASE):
        return {
            'kind': 'audio',
            'embed_url': url,
            'watch_url': url,
            'item_id': '',
        }

    return {
        'kind': 'external',
        'embed_url': url,
        'watch_url': url,
        'item_id': '',
    }


class EventConfig(models.Model):
    """Singleton configuration for the ongoing Daizzy giveaway event."""

    STATUS_COMING_SOON = 'coming_soon'
    STATUS_ACTIVE = 'active'
    STATUS_ENDED = 'ended'
    STATUS_WINNERS = 'winners_announced'
    STATUS_CHOICES = [
        (STATUS_COMING_SOON, 'Coming Soon'),
        (STATUS_ACTIVE, 'Active'),
        (STATUS_ENDED, 'Ended'),
        (STATUS_WINNERS, 'Winners Announced'),
    ]

    title = models.CharField(max_length=160, default='Year-End Grand Giveaway 2026')
    subtitle = models.CharField(
        max_length=200,
        default='Daizzy.online — Making Every Moment Special!',
    )
    announcement_bn = models.TextField(default=DEFAULT_ANNOUNCEMENT_BN)
    deadline = models.DateTimeField(default=default_event_deadline)
    status = models.CharField(max_length=24, choices=STATUS_CHOICES, default=STATUS_ACTIVE)

    prize_1_title = models.CharField(max_length=140, default='Grand Prize')
    prize_1_desc = models.CharField(
        max_length=220,
        default='টপ ১ম বিজয়ীর জন্য থাকছে দারুণ এক গ্র্যান্ড সারপ্রাইজ গিফট!',
    )
    prize_2_title = models.CharField(max_length=140, default='Special Prize')
    prize_2_desc = models.CharField(
        max_length=220,
        default='টপ ২য় বিজয়ীর জন্য থাকছে আকর্ষণীয় স্পেশাল গিফট!',
    )
    prize_3_title = models.CharField(max_length=140, default='Surprise Prize')
    prize_3_desc = models.CharField(
        max_length=220,
        default='টপ ৩য় বিজয়ীর জন্য থাকছে চমৎকার একটি সারপ্রাইজ গিফট!',
    )

    poster_image = models.ImageField(upload_to='event/', blank=True, null=True)
    poster_url = models.URLField(max_length=1000, blank=True)
    hero_video_url = models.URLField(
        max_length=1000,
        blank=True,
        help_text='Optional YouTube, Shorts, Vimeo, Google Drive, Facebook, or MP4 video URL shown instead of poster image.',
    )
    hero_music_url = models.URLField(
        max_length=1000,
        blank=True,
        help_text='Optional Spotify, YouTube, or MP3 music URL for the event hero music play button.',
    )
    hero_music_autoplay = models.BooleanField(
        default=False,
        help_text='Whether background music starts automatically when visitors open the event page.',
    )
    advance_receiver_phone = models.CharField(
        max_length=40,
        default='+880 1611-193115',
        help_text='bKash/Nagad number shown on checkout for delivery advance.',
    )

    mask_phone_publicly = models.BooleanField(default=True)
    count_pending_orders = models.BooleanField(default=False)
    love_count = models.PositiveIntegerField(default=0)
    admin_passcode_hash = models.CharField(max_length=255, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Event Configuration'
        verbose_name_plural = 'Event Configuration'

    def __str__(self) -> str:
        return self.title

    @property
    def hero_video_info(self) -> dict[str, str] | None:
        return parse_video_info(self.hero_video_url)

    @property
    def hero_music_info(self) -> dict[str, str] | None:
        return parse_music_info(self.hero_music_url)

    @property
    def display_poster_url(self) -> str:
        if self.poster_image:
            try:
                if self.poster_image.storage.exists(self.poster_image.name):
                    return self.poster_image.url
            except Exception:
                return self.poster_image.url
        if self.poster_url:
            return normalize_image_url(self.poster_url)
        if self.hero_video_info and self.hero_video_info.get('thumb_url'):
            return self.hero_video_info['thumb_url']
        return '/static/images/icon-512.png'

    @property
    def whatsapp_digits(self) -> str:
        """Return international WhatsApp digits derived from advance_receiver_phone."""
        digits = re.sub(r'\D', '', self.advance_receiver_phone or '')
        if digits.startswith('0') and len(digits) == 11:
            digits = f'88{digits}'
        return digits or '8801611193115'

    def set_passcode(self, raw_passcode: str) -> None:
        self.admin_passcode_hash = make_password(raw_passcode)

    def verify_passcode(self, raw_passcode: str) -> bool:
        if self.admin_passcode_hash:
            return check_password(raw_passcode, self.admin_passcode_hash)
        return raw_passcode == settings.DAIZZY_ADMIN_PASSCODE


class ComboProduct(models.Model):
    """Curated combo package available for customers to order."""

    name = models.CharField(max_length=160)
    badge = models.CharField(max_length=40, blank=True)
    items_text = models.TextField(help_text='Enter one included combo item per line.')
    custom_options_text = models.TextField(
        blank=True,
        help_text='Optional customization choices shown to customers (comma or newline separated).',
    )
    price = models.PositiveIntegerField()
    original_price = models.PositiveIntegerField(blank=True, null=True)
    stock = models.PositiveIntegerField(blank=True, null=True)
    image = models.ImageField(upload_to='combos/', blank=True, null=True)
    image_url = models.URLField(max_length=1000, blank=True)
    extra_image_urls = models.TextField(blank=True)
    video_url = models.URLField(
        max_length=1000,
        blank=True,
        help_text='Optional YouTube, Shorts, Vimeo, Google Drive, Facebook, or MP4 video URL.',
    )
    is_active = models.BooleanField(default=True, db_index=True)
    sort_order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['sort_order', '-created_at']

    def __str__(self) -> str:
        return f'{self.name} (৳{self.price})'

    @property
    def items_list(self) -> list[str]:
        return [line.strip() for line in self.items_text.splitlines() if line.strip()]

    @property
    def customization_chips(self) -> list[str]:
        """Return tappable customization options configured by admin, or sensible combo presets."""
        raw = (self.custom_options_text or '').strip()
        if raw:
            parts = [p.strip() for p in re.split(r'[\n,]+', raw) if p.strip()]
            if parts:
                return parts[:12]
        item_names = [item['name'] for item in self.parsed_items[:2] if item.get('name')]
        presets = ['Pastel Shades', 'Assorted Mix', 'Gift Wrap + Note']
        chips: list[str] = []
        for name in item_names:
            chips.append(name)
        for preset in presets:
            if preset not in chips:
                chips.append(preset)
        return chips[:5]

    @property
    def title_parts(self) -> dict[str, str]:
        """Split bilingual titles on '|' into primary and secondary headings."""
        if '|' in self.name:
            main, sub = (part.strip() for part in self.name.split('|', 1))
            return {'main': main or self.name.strip(), 'sub': sub}
        return {'main': self.name.strip(), 'sub': ''}

    @property
    def parsed_items(self) -> list[dict[str, str]]:
        """Return combo items stripped of leading numbers and split into name and qty."""
        parsed: list[dict[str, str]] = []
        for raw in self.items_list:
            clean = re.sub(r'^\d+[.)]\s*', '', raw).strip()
            parts = re.split(r'\s*[–—]\s*|\s+-\s+', clean, maxsplit=1)
            if len(parts) == 2 and parts[1].strip():
                parsed.append({'name': parts[0].strip(), 'qty': parts[1].strip()})
            else:
                parsed.append({'name': clean, 'qty': ''})
        return parsed

    @property
    def savings(self) -> int:
        if self.original_price and self.original_price > self.price:
            return self.original_price - self.price
        return 0

    @property
    def display_image_url(self) -> str:
        if self.image:
            try:
                if self.image.storage.exists(self.image.name):
                    return self.image.url
            except Exception:
                return self.image.url
        if self.image_url:
            return normalize_image_url(self.image_url)
        if self.video_info and self.video_info.get('thumb_url'):
            return self.video_info['thumb_url']
        return '/static/images/icon-512.png'

    @property
    def gallery_urls(self) -> list[str]:
        urls = [self.display_image_url]
        for raw in re.split(r'[\n,]+', self.extra_image_urls or ''):
            norm = normalize_image_url(raw.strip())
            if norm and norm not in urls:
                urls.append(norm)
        return urls

    @property
    def video_info(self) -> dict[str, str] | None:
        return parse_video_info(self.video_url)


class Order(models.Model):
    """Customer combo order (submitted via /order/ or manually added in /admin/)."""

    STATUS_PENDING = 'pending'
    STATUS_CONFIRMED = 'confirmed'
    STATUS_CANCELLED = 'cancelled'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending'),
        (STATUS_CONFIRMED, 'Confirmed'),
        (STATUS_CANCELLED, 'Cancelled'),
    ]

    SOURCE_WEB = 'web'
    SOURCE_MANUAL = 'manual'
    SOURCE_CHOICES = [
        (SOURCE_WEB, 'Website Order'),
        (SOURCE_MANUAL, 'Manual Admin Entry'),
    ]

    DELIVERY_INSIDE_FENI = 'inside_feni'
    DELIVERY_OUTSIDE_FENI = 'outside_feni'
    DELIVERY_ZONE_CHOICES = [
        (DELIVERY_INSIDE_FENI, 'Inside Feni (৳60)'),
        (DELIVERY_OUTSIDE_FENI, 'Outside Feni (৳120)'),
    ]
    DELIVERY_CHARGES = {
        DELIVERY_INSIDE_FENI: 60,
        DELIVERY_OUTSIDE_FENI: 120,
    }

    order_code = models.CharField(max_length=20, unique=True)
    customer_name = models.CharField(max_length=140)
    phone_raw = models.CharField(max_length=32)
    phone_normalized = models.CharField(max_length=24, db_index=True)
    advance_payment_phone = models.CharField(
        max_length=32,
        blank=True,
        help_text='Mobile number (bKash/Nagad/Rocket) used for delivery advance payment.',
    )
    full_address = models.TextField()
    delivery_zone = models.CharField(
        max_length=24,
        choices=DELIVERY_ZONE_CHOICES,
        default=DELIVERY_OUTSIDE_FENI,
    )
    delivery_charge = models.PositiveIntegerField(default=0)
    source = models.CharField(max_length=16, choices=SOURCE_CHOICES, default=SOURCE_WEB)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default=STATUS_PENDING, db_index=True)
    manual_order_weight = models.PositiveIntegerField(
        default=1,
        help_text='Number of orders credited toward leaderboard rank for this entry.',
    )
    total_amount = models.PositiveIntegerField(default=0)
    notes = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.order_code} — {self.customer_name} ({self.status})'

    @property
    def subtotal_amount(self) -> int:
        return max(0, int(self.total_amount or 0) - int(self.delivery_charge or 0))


class OrderItem(models.Model):
    """Line item linking an Order to a ComboProduct snapshot."""

    order = models.ForeignKey(Order, related_name='items', on_delete=models.CASCADE)
    combo = models.ForeignKey(ComboProduct, related_name='order_items', null=True, blank=True, on_delete=models.SET_NULL)
    special_offer = models.ForeignKey('SpecialOfferProduct', related_name='order_items', null=True, blank=True, on_delete=models.SET_NULL)
    combo_name = models.CharField(max_length=160)
    unit_price = models.PositiveIntegerField()
    quantity = models.PositiveIntegerField(default=1)
    custom_note = models.TextField(blank=True)

    def __str__(self) -> str:
        return f'{self.combo_name} x{self.quantity}'

    @property
    def line_total(self) -> int:
        return self.unit_price * self.quantity


class DeliveryNoticeSeen(models.Model):
    """Tracks unique visitor IPs that have seen the 5-second delivery charge notice."""

    ip_address = models.CharField(max_length=64, unique=True, db_index=True)
    seen_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-seen_at']

    def __str__(self) -> str:
        return f'{self.ip_address} ({self.seen_at})'


class SiteVisitor(models.Model):
    """Tracks unique website visitors by IP address with page hit counts and device metadata."""

    ip_address = models.CharField(max_length=64, unique=True, db_index=True)
    visit_count = models.PositiveIntegerField(default=1)
    home_hits = models.PositiveIntegerField(default=0)
    order_hits = models.PositiveIntegerField(default=0)
    last_path = models.CharField(max_length=200, default='/')
    device_type = models.CharField(max_length=20, default='Desktop')
    user_agent = models.CharField(max_length=255, blank=True)
    referrer = models.CharField(max_length=255, blank=True)
    first_seen = models.DateTimeField(auto_now_add=True)
    last_seen = models.DateTimeField(auto_now=True, db_index=True)

    class Meta:
        ordering = ['-last_seen']

    def __str__(self) -> str:
        return f'{self.ip_address} ({self.visit_count} visits)'


class SpecialOfferProduct(models.Model):
    """Standalone special offer products showcased on /special-offers/."""

    title = models.CharField(max_length=160)
    offer_badge = models.CharField(max_length=60, blank=True)
    description = models.TextField(blank=True)
    offer_price = models.PositiveIntegerField()
    original_price = models.PositiveIntegerField(null=True, blank=True)
    image = models.ImageField(upload_to='special_offers/', blank=True, null=True)
    image_url = models.CharField(max_length=500, blank=True)
    extra_image_urls = models.TextField(blank=True)
    video_url = models.CharField(max_length=500, blank=True)
    stock = models.PositiveIntegerField(null=True, blank=True)
    is_active = models.BooleanField(default=True, db_index=True)
    sort_order = models.IntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['sort_order', '-created_at']

    def __str__(self) -> str:
        return f'{self.title} (৳{self.offer_price})'

    @property
    def savings(self) -> int:
        if self.original_price and self.original_price > self.offer_price:
            return self.original_price - self.offer_price
        return 0

    @property
    def discount_percent(self) -> int:
        if self.original_price and self.original_price > self.offer_price:
            return round(((self.original_price - self.offer_price) / self.original_price) * 100)
        return 0

    @property
    def video_info(self) -> dict[str, str] | None:
        return parse_video_info(self.video_url)

    @property
    def display_image_url(self) -> str:
        if self.image:
            try:
                if self.image.storage.exists(self.image.name):
                    return self.image.url
            except Exception:
                return self.image.url
        if self.image_url:
            return normalize_image_url(self.image_url)
        if self.video_info and self.video_info.get('thumb_url'):
            return self.video_info['thumb_url']
        return '/static/images/icon-512.png'

    @property
    def gallery_urls(self) -> list[str]:
        urls = [self.display_image_url]
        for raw in re.split(r'[\n,]+', self.extra_image_urls or ''):
            norm = normalize_image_url(raw.strip())
            if norm and norm not in urls:
                urls.append(norm)
        return urls


class EventLoveReaction(models.Model):
    """Stores one unique Love reaction per visitor token for the active giveaway event."""

    visitor_token = models.CharField(max_length=64, unique=True, db_index=True)
    ip_address = models.CharField(max_length=64, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'Love ({self.visitor_token[:8]})'


class EventReview(models.Model):
    """Customer event reviews and love reactions displayed on the main event page."""

    reviewer_name = models.CharField(max_length=100)
    rating = models.PositiveSmallIntegerField(default=5)
    loved = models.BooleanField(default=True)
    comment = models.TextField(max_length=500)
    is_approved = models.BooleanField(default=True, db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self) -> str:
        return f'{self.reviewer_name} ({self.rating}/5)'

    @property
    def initials(self) -> str:
        parts = [p for p in (self.reviewer_name or '').strip().split() if p]
        if not parts:
            return 'DZ'
        if len(parts) == 1:
            return parts[0][:2].upper()
        return (parts[0][0] + parts[-1][0]).upper()
