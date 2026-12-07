# Daizzy — Design System & UI Architecture

**Version:** v4 (Frosted Motion Edition)
**Replaces:** v3 (5-Star Quality Edition)
**Brand identity:** Daizzy helps customers find the right products (curated lifestyle store and handmade crafting studio).
**Core brand promise:** Perfect, high-quality, 5-star rated products, from authentic handmade artisan creations to premium craft supplies.
**Aesthetic concept:** Quiet luxury, seen through frosted glass. Warm organic neutrals sit on a slow-moving pastel aurora. Surfaces are translucent, geometry is soft, and motion is smooth and purposeful.

---

## 0. What changed from v3

| Area | v3 | v4 |
|---|---|---|
| Surfaces | Flat cream cards with hairline borders | 3-level glass system (blur, saturation, inner highlight, tinted shadow) |
| Background | Flat `#EDEDE9` | Warm base plus a slow aurora gradient and fine grain |
| Motion | Hover lifts only | Motion system: tokens, one hero sequence, scroll reveals, micro-interactions, live data animations |
| Radius | One radius for all cards | Radius scale by hierarchy (hero 32, card 24, inner 16, input 14, pill 9999) |
| Shadows | Neutral grey | Slate-lavender tinted, layered |
| Navbar | Static bar | Floating glass pill that condenses on scroll |
| Mobile | Responsive grid | Glass bottom tab bar, sticky add-to-cart bar, bottom-sheet drawers |
| Numbers | Standard figures | Tabular figures, count-up, animated rank changes |
| New components | None | Offer/combo card, countdown, leaderboard, rank badge, toast, segmented control, skeleton |
| Tags | Uppercase tracked eyebrow | Sentence-case glass pill tag (cleaner, easier to read) |
| Theme | Light only | Light (default) plus optional dark "Midnight Lavender" |
| Accessibility | Not specified | Contrast rules, focus ring, reduced motion, touch targets |

---

## 1. Color System

### 1.1 Core palette (unchanged brand colors)

| Role | Name | Hex | Usage |
|---|---|---|---|
| Background | Warm Neutral | `#EDEDE9` | Page base under the aurora |
| Surface | Cream Glass | `#FBFAF8` | Base tint for every glass layer |
| Secondary | Soft Lavender | `#B8BEDD` | Category highlights, banners, badge fills, aurora blob |
| Accent Deep | Slate Lavender | `#4A5578` | Active states, outline buttons, links, focus ring |
| Button Fill | Taupe | `#D6CCC2` | Primary CTA fill |
| Ink | Charcoal Ink | `#33302C` | Headings, primary text, icons |
| Muted | Stone Gray | `#7D766D` | Secondary text, metadata, placeholders |

### 1.2 New supporting tokens

| Role | Name | Value | Usage |
|---|---|---|---|
| Aurora Peach | Peach Mist | `#EBD9CF` | Aurora blob, warm highlight |
| Aurora Blue | Cloud Blue | `#CBD5E8` | Aurora blob, cool highlight |
| Success | Sage | `#5E8C6A` | In stock, order confirmed, rank up |
| Warning | Amber Sand | `#C99A4B` | Low stock, ending soon |
| Danger | Dusty Rose | `#B85C5C` | Errors, out of stock, rank down |
| Rank Gold | Gold | `#C9A24B` | Rank 1 |
| Rank Silver | Silver | `#A9B0BC` | Rank 2 |
| Rank Bronze | Bronze | `#B07A55` | Rank 3 |
| Glass Border | Frost Edge | `rgba(255,255,255,0.65)` | 1px edge on every glass layer |
| Hairline | Subtle Hairline | `rgba(51,48,44,0.14)` | Dividers, input outlines |

### 1.3 Dark theme (optional): Midnight Lavender

| Token | Value |
|---|---|
| `--bg` | `#1C1B22` |
| `--surface-tint` | `rgba(44,42,54,0.62)` |
| `--ink` | `#F1EEE9` |
| `--muted` | `#A8A2B8` |
| `--accent` | `#B8BEDD` |
| `--glass-border` | `rgba(255,255,255,0.12)` |

Toggle with `data-theme="dark"` on `<html>`. Respect `prefers-color-scheme` on first visit, then remember the user's choice.

---

## 2. Glassmorphism System

Every glass surface uses the same recipe: translucent tint + backdrop blur + saturation boost + 1px frost edge + inner top highlight + soft tinted shadow.

### 2.1 Glass levels

| Level | Used for | Background | Blur | Shadow |
|---|---|---|---|---|
| **Glass 1** | Chips, pills, tags, tooltips, tab bar | `rgba(251,250,248,0.55)` | `12px` | `0 4px 16px rgba(74,85,120,0.08)` |
| **Glass 2** | Product cards, offer cards, panels, dashboard tiles | `rgba(251,250,248,0.68)` | `18px` | `0 8px 32px rgba(74,85,120,0.10)` |
| **Glass 3** | Navbar, cart/wishlist drawers, modals, sheets | `rgba(251,250,248,0.82)` | `28px` | `0 16px 48px rgba(74,85,120,0.16)` |

All levels also use:
- `backdrop-filter: blur(var(--blur)) saturate(150%)`
- `border: 1px solid rgba(255,255,255,0.65)`
- `box-shadow: inset 0 1px 0 rgba(255,255,255,0.8), <level shadow>`

### 2.2 Rules

1. **Text sits on tinted glass, never on raw blur.** Body text must keep at least 4.5:1 contrast (Charcoal Ink on Glass 2 is well above 7:1). If a glass layer sits over a busy image, raise the tint opacity.
2. **Blur budget.** No more than 6 blurred elements visible at once. Long lists (product grids with 20+ cards) use Glass 2 on the card but drop `backdrop-filter` on cards that are off-screen.
3. **Fallback.** Wrap in `@supports not (backdrop-filter: blur(1px))` and use solid `rgba(251,250,248,0.94)`.
4. **Glass needs something behind it.** Always keep the aurora background or imagery behind glass layers, otherwise the effect disappears.
5. **Layering order.** Page (aurora) → Glass 2 content → Glass 3 overlays. Never put Glass 3 inside Glass 3.

### 2.3 Aurora background

Three large blurred blobs drift slowly behind all content. They are fixed to the viewport, behind everything, and ignore pointer events.

| Blob | Color | Size | Position | Drift loop |
|---|---|---|---|---|
| A | Soft Lavender `#B8BEDD` | `60vmax` | top-left | 28s |
| B | Peach Mist `#EBD9CF` | `50vmax` | bottom-right | 34s |
| C | Cloud Blue `#CBD5E8` | `45vmax` | center-right | 40s |

- Blob blur: `filter: blur(90px)`, opacity `0.55`.
- Add a fine grain overlay (SVG noise, `opacity: 0.04`, `mix-blend-mode: multiply`) to remove banding.
- On mobile, use 2 blobs and a static gradient fallback to protect battery.

---

## 3. Typography

- **Display and headings:** `Fraunces` (variable serif, weights 400–600). For hero and section titles, set `font-variation-settings: "SOFT" 60, "opsz" 72` for friendlier, rounder letterforms. Letter-spacing `-0.025em`.
- **Body and interface:** `Work Sans` (weights 400–700).
- **Numbers (prices, counters, leaderboard):** `Work Sans` with `font-variant-numeric: tabular-nums` so digits never jitter during count-up or rank changes.

### 3.1 Fluid type scale

| Level | Size (fluid) | Weight | Line height | Usage |
|---|---|---|---|---|
| Display Hero | `clamp(2.5rem, 5vw + 1rem, 4.25rem)` | Fraunces 500 | 1.05 | Hero headline |
| Section Title | `clamp(1.5rem, 2vw + 1rem, 2.25rem)` | Fraunces 500 | 1.15 | Section headers |
| Card Header | `1.0625rem – 1.25rem` | Fraunces 500 | 1.25 | Product and offer names |
| Body | `0.9375rem` | Work Sans 400 | 1.6 | Descriptions, chat |
| Small / Meta | `0.8125rem` | Work Sans 500 | 1.4 | Navigation, prices, badges |
| Tag | `0.75rem` | Work Sans 600 | 1 | Glass pill tags, sentence case, `0.02em` spacing |
| Big Number | `clamp(2rem, 4vw, 3rem)` | Work Sans 600, tabular | 1 | Stats, countdown, leaderboard totals |

Keep body line length under 70 characters.

---

## 4. Shape, Spacing & Elevation

### 4.1 Radius scale

| Token | Value | Applies to |
|---|---|---|
| `--r-hero` | `2rem` (32px) | Hero container, event banner |
| `--r-card` | `1.5rem` (24px) | Cards, panels, drawers |
| `--r-inner` | `1rem` (16px) | Images inside cards, table rows, inner tiles |
| `--r-input` | `0.875rem` (14px) | Inputs, selects |
| `--r-pill` | `9999px` | Buttons, tags, chips, avatars |

Nested radii follow: inner radius = outer radius − padding, so curves stay concentric.

### 4.2 Spacing

8px base grid: `4, 8, 12, 16, 24, 32, 48, 64, 96`. Section vertical padding: `64px` mobile, `96px` desktop. Max content width `1200px`.

### 4.3 Elevation

Shadows are tinted with Slate Lavender, never pure black. Hover raises a card from its level shadow to the next level shadow.

---

## 5. Motion System

Motion is part of the brand: smooth, soft, and never in the way. Motion that answers a user's action is always welcome. Ambient motion is limited to the aurora, the hero sequence, and live data.

### 5.1 Tokens

| Token | Value | Use |
|---|---|---|
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Default entrance and hover |
| `--ease-spring` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Add to cart, badges, toggles, drawers |
| `--ease-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | Page transitions, progress |
| `--dur-fast` | `150ms` | Press, color change |
| `--dur-base` | `300ms` | Hover, tooltips |
| `--dur-slow` | `500ms` | Reveals, drawers |
| `--dur-hero` | `800ms` | Hero sequence |

### 5.2 Motion catalogue

| # | Motion | Trigger | Behavior | Duration |
|---|---|---|---|---|
| 1 | **Hero sequence** (the one orchestrated moment) | Page load | Headline words fade in from blur (`blur(8px)` → `0`) and rise 12px, stagger 60ms. Then CTAs, then floating glass product cards drift in from slightly below with spring easing | 800ms total + stagger |
| 2 | **Floating product cards** | Ambient, hero only | Gentle vertical float ±8px, each card on its own 6–9s loop. Subtle parallax on mouse move (max 12px) | Loop |
| 3 | **Scroll reveal** | Element enters viewport (once) | Fade + rise 16px. Grids stagger 70ms per item (max 6 items per stagger group). One reveal style site-wide | 500ms |
| 4 | **Navbar condense** | Scroll past 24px | Padding shrinks, blur strengthens from Glass 2 to Glass 3, shadow appears | 300ms |
| 5 | **Card hover** | Pointer hover | Rise 6px, shadow steps up, image scales to `1.05`, a soft light sweep passes across the edge | 300ms |
| 6 | **Card tilt** (optional, product detail and offer cards) | Pointer move | 3D tilt up to 4deg with a glare highlight following the cursor. Disabled on touch | Realtime |
| 7 | **Primary button** | Hover / press | Lift 2px with shadow on hover, scale `0.97` on press, short shine sweep across the fill on hover | 150–300ms |
| 8 | **Add to cart** | Click | Button morphs to a check mark (spring), a small product thumbnail arcs into the cart pill, cart counter bounces and ticks up | 600ms |
| 9 | **Wishlist heart** | Click | Heart scales `1.3` → `1` with a soft ring burst, fills Slate Lavender | 400ms |
| 10 | **Drawers and sheets** | Open / close | Cart and wishlist slide from the right (desktop) or rise from the bottom (mobile). Scrim fades in with blur. Content staggers in 40ms per row | 500ms |
| 11 | **Modals** | Open | Scale `0.96` → `1` plus fade, backdrop blur rises from 0 | 300ms |
| 12 | **Toasts** | System feedback | Glass 3 pill slides down from the top, auto-dismiss 3.5s, pause on hover | 300ms |
| 13 | **Count-up numbers** | Enter viewport | Stats and totals count from 0 using `easeOutExpo` with tabular figures | 1200ms |
| 14 | **Countdown timer** | Live | Digits flip or slide vertically when a value changes. Last 60 seconds pulse softly in Amber Sand | Per tick |
| 15 | **Live leaderboard** | Data update | Rows reorder with FLIP animation (smooth position swap), changed numbers flash a soft highlight, rank-up shows a green arrow, rank-down a rose arrow | 600ms |
| 16 | **Podium reveal** | Leaderboard enters viewport | Top 3 columns grow from the baseline in order 2 → 1 → 3, medal badges pop with spring | 900ms |
| 17 | **Winner celebration** | Winners announced | Single confetti burst in brand colors (lavender, taupe, gold), 2.5s, runs once per visit | 2500ms |
| 18 | **Skeleton loading** | Data fetching | Glass-tinted placeholder shapes with a slow shimmer sweep | 1.6s loop |
| 19 | **Marquee** | Ambient, optional | Slow trust-strip marquee (payment methods, press, review snippets), pauses on hover | 40s loop |
| 20 | **Page transitions** | Route change | Quick cross-fade with 8px rise. Shared-element transition from product card to product page where supported | 350ms |
| 21 | **Progress bars** | Value change | Width animates with ease-in-out. Event progress bars show a moving soft highlight | 600ms |
| 22 | **Form focus** | Focus | Border color transition to Slate Lavender plus a 4px soft ring fade-in | 200ms |

### 5.3 Motion rules

1. **Animate only `transform` and `opacity`** (plus `filter` on the hero text reveal). Never animate `width`, `height`, `top`, or `left` for layout. Use FLIP for reorders.
2. **Reduced motion is mandatory.** Under `prefers-reduced-motion: reduce`: stop the aurora drift, floating, marquee, tilt, and confetti. Replace reveals with instant display or a 150ms fade. Count-ups show the final number.
3. **One reveal style.** Do not mix slide, zoom, and flip reveals across sections.
4. **Pause off-screen loops.** Use `IntersectionObserver` to stop ambient animations when not visible.
5. **No motion before content.** Text and prices must be readable within 1 second. Animations enhance, they never block.
6. **Respect low-power devices.** Detect low `hardwareConcurrency` or battery saver and disable aurora drift and tilt.

---

## 6. Components

### 6.1 Buttons

All buttons are pills (`border-radius: 9999px`), Work Sans 600, minimum height `44px`.

| Variant | Style | Behavior |
|---|---|---|
| **Primary** `.btn-primary` | `#D6CCC2` fill, `#33302C` text, inner top highlight | Lift 2px plus shadow plus shine sweep on hover, scale `0.97` on press |
| **Glass** `.btn-glass` | Glass 1 surface, ink text | Background brightens on hover, used on hero and over imagery |
| **Outline** `.btn-outline` | Transparent, `1.5px` Slate Lavender border and text | `rgba(74,85,120,0.10)` tint on hover |
| **Accent** `.btn-accent` | Slate Lavender `#4A5578` fill, cream text | Used once per view for the single most important action (for example "Join the event") |
| **Ghost** `.btn-ghost` | No fill or border | Underline slides in on hover |
| **Disabled** `.btn-disabled` | `#E4E0DA` fill, `#B3ADA3` text | `cursor: not-allowed`, no motion |
| **Loading** | Spinner replaces label, width locked | Prevents double submit |

Icon buttons (cart, wishlist, close) are 44px circles on Glass 1.

### 6.2 Inputs and search

- Glass 1 fill, `--r-input` radius, hairline border, 48px height.
- Floating labels that shrink on focus. Search input expands from 240px to 360px on focus with a suggestions panel (Glass 3) below it.
- Error state: Dusty Rose border plus message below that says what went wrong and how to fix it.

### 6.3 Navigation

**Desktop header** — floating Glass 3 pill, 16px from the top, centered, max width 1200px.
- Left: `Daizzy` serif logotype with a small icon accent.
- Center: pill-active route indicator that slides between items (`Home`, `Categories`, `Shop Catalog`, `Offers`, `Events`, `Custom Studio`, `Partner Finds`).
- Right: search icon, live chat toggle, wishlist with badge, cart pill with item counter, profile avatar.
- Condenses on scroll (see motion #4).

**Mobile** — compact top bar (logo, search, cart) plus a **Glass 1 bottom tab bar** with 5 tabs (`Home`, `Shop`, `Offers`, `Events`, `Account`). The active tab has a sliding pill indicator. Respect `env(safe-area-inset-bottom)`.

### 6.4 Product card (Glass 2)

- Image ratio `4 / 5`, radius `--r-inner`, soft zoom on hover.
- Top-left: tag pill (`New`, `Handmade`, `Best seller`). Top-right: wishlist heart.
- Body: product name (Fraunces 17px), short meta (Work Sans 13px, Muted), rating `4.9★` plus review count, price (tabular).
- Quick add button slides up from the bottom of the image on hover (desktop) and is always visible on mobile.
- Out of stock: image desaturates, `Notify me` replaces add button.

### 6.5 Offer / combo card (Glass 2, larger)

Used on the landing page and the Offers page.
- Header: offer name (Fraunces 22px) plus a tag (`Best value`, `Limited`, `Gift ready`).
- Image or a stack of item thumbnails for combos.
- "What's inside" list with small Lucide check icons.
- Price block: bundle price (large, tabular), original price struck through in Muted, savings pill in Sage (`Save ৳450`).
- Stock bar: thin progress bar, turns Amber Sand under 20% remaining (`Only 6 left`).
- Primary CTA (`Add to cart`) and ghost link (`View details`).
- The featured offer uses a slightly larger card, a Slate Lavender gradient border, and a soft glow.

### 6.6 Countdown

Four glass tiles (`Days`, `Hours`, `Minutes`, `Seconds`), Glass 1, Big Number type. Digits animate per motion #14. When the event ends, tiles are replaced by an `Ended` state with a link to results.

### 6.7 Leaderboard

- Podium for ranks 1–3 (taller center column), then a list for rank 4 and below.
- Row layout: rank badge, avatar or initials circle, display name, order count, total spent (tabular), trend arrow.
- Rank badges use Gold, Silver, and Bronze with a faint inner shine. Rank 4+ use a neutral number chip.
- The signed-in user's row is pinned and highlighted with a Slate Lavender outline. A **My rank** card shows position, progress bar to the next rank, and the amount needed.
- Live updates per motion #15. Use `aria-live="polite"` so screen readers hear rank changes without spam.
- Empty state: "No orders yet. Place the first order and take rank 1."

### 6.8 Badges, chips, tags

Glass 1 pills, 12px text, sentence case. Variants: neutral, lavender, success, warning, danger, gold. Optional Lucide icon at 14px.

### 6.9 Drawers, modals, toasts

- **Cart drawer (Glass 3):** item rows with quantity steppers, free-shipping progress bar, coupon field, subtotal, and a full-width primary checkout button. Mobile: bottom sheet at 85% height with a drag handle.
- **Modal:** centered Glass 3, max width 520px, close icon, focus trapped, `Esc` closes.
- **Toast:** Glass 3 pill, icon plus one short sentence. The action name matches the button, so "Added to cart" follows "Add to cart".

### 6.10 Tabs and segmented control

Glass 1 track with a sliding Slate Lavender pill indicator. Used for catalog sorting, event tabs (`Leaderboard`, `Prizes`, `Rules`), and admin views.

### 6.11 Skeletons and empty states

Skeletons match the final layout (card, row, tile) so nothing shifts when data loads. Empty states give one sentence plus one action.

---

## 7. Page Layouts

### 7.1 Storefront hero

- Full-width Glass-over-aurora hero in a `--r-hero` container.
- Left: headline (`Daizzy • Handcrafted Creations & Crafting Essentials`), one short supporting line, `Explore Catalog` (primary) and `Custom Studio` (outline).
- Right: 3 floating Glass 2 product cards with parallax.
- Below: live stat pills with count-up (`12+ Handcrafted Items`, `10+ Artisan Categories`, `4.9★ Customer Rating`).

### 7.2 Landing page (campaign) — see `pdg.md`

Sections: hero with offer countdown, 3–4 offer or combo cards, event teaser with live top 3, social proof, how it works, FAQ, final CTA, sticky mobile order bar.

### 7.3 Events hub — see `pdg.md`

Event banner with countdown, prizes, live leaderboard with podium, My rank card, rules, timeline, past winners.

### 7.4 Categories and catalog

- Header: `Daizzy • Curated Collections` with an integrated search input.
- Sticky glass filter bar (category chips, sort segmented control, price range).
- Grid: 2 columns mobile, 3 tablet, 4 desktop. Load more with skeleton cards.

### 7.5 Product detail

- Gallery with thumbnails and zoom on hover.
- Glass 2 purchase panel (sticky on desktop): title, rating, price, variant chips, quantity stepper, `Add to cart` and `Buy now`.
- Mobile: sticky Glass 3 bottom bar with price and `Add to cart`.
- Tabs for `Details`, `Reviews`, `Delivery`. Related products carousel.

### 7.6 Cart and checkout

- Single-page checkout: contact, delivery address, payment, summary.
- Payment options as selectable glass tiles: `bKash`, `Nagad`, `Rocket`, `COD`.
- Order summary is sticky on desktop. Success screen: animated check, order number, and a link to track the order.

### 7.7 Footer

Glass 2 panel with a 4-column layout (`Brand Blurb`, `Quick Links`, `Artisan Categories`, `Customer Care`), payment badges (`bKash`, `Nagad`, `Rocket`, `COD`), and the line: "Daizzy • Premium crafting supplies and 5-star handpicked artisanal finds."

### 7.8 Admin portal

- Glass 2 metric tiles with count-up (`Total Revenue`, `Total Orders`, `Live Visitors Online`, `Total Pageviews`).
- Real-time visitor feed table (IP, device type, timestamp) with new rows sliding in.
- Mobile vs desktop traffic split bar with animated fill.
- New: Campaign manager, Offer builder, Event manager, Live leaderboard admin view (see `pdg.md`).

---

## 8. Iconography & Imagery

- **Icons:** Lucide, 1.5px stroke, 20px default, rounded caps. Icon color follows text color.
- **Product photos:** soft natural light, warm neutral backdrops, consistent 4:5 crop. Use WebP or AVIF with `srcset`, lazy loading, and a blurred low-quality placeholder.
- **Illustrations and decoration:** none. The products, glass, and aurora carry the visual identity.

---

## 9. Responsive Behavior

| Breakpoint | Width | Changes |
|---|---|---|
| Mobile | `< 640px` | Bottom tab bar, 2-column grid, bottom-sheet drawers, sticky order bar, 2 aurora blobs |
| Tablet | `640–1023px` | 3-column grid, floating navbar |
| Desktop | `≥ 1024px` | 4-column grid, full floating navbar, hover effects, card tilt |
| Wide | `≥ 1440px` | Max width 1200px content, larger aurora |

Touch targets are at least `44 × 44px`. Hover-only effects must have a tap equivalent.

---

## 10. Accessibility & Performance

**Accessibility**
- Text contrast of at least 4.5:1 (3:1 for large text and icons). Never rely on color alone: rank changes use arrows plus color.
- Visible focus ring on every interactive element: `outline: 2px solid #4A5578; outline-offset: 3px`.
- Full keyboard support, focus trap in modals and drawers, `Esc` to close.
- `aria-live="polite"` for the cart counter, toasts, countdown milestones, and leaderboard changes.
- Respect `prefers-reduced-motion` and `prefers-reduced-transparency` (switch glass to solid surfaces).

**Performance targets**
- LCP under 2.5s on 4G, CLS under 0.05, INP under 200ms.
- Fonts: `font-display: swap`, subset Latin, preload Fraunces and Work Sans.
- Max 6 simultaneous blur layers. Pause off-screen animations.
- Images lazy-loaded with fixed aspect ratio to prevent layout shift.

---

## 11. Design Principles (v4)

1. **Guaranteed 5-star quality.** Every featured product is handpicked and verified.
2. **Ultra-minimalist clarity.** Short copy, generous whitespace. Typography and products lead.
3. **Glass with purpose.** Glass shows hierarchy (Glass 1, 2, 3), it is not decoration.
4. **Soft, hierarchical geometry.** Pills for actions, 24px for cards, 16px inside cards.
5. **Motion that explains.** Animate to show what changed (cart updated, rank moved, drawer opened). Ambient motion is limited to the aurora and the hero.
6. **Numbers that feel alive.** Prices, stats, countdowns, and rankings use tabular figures and animate smoothly.
7. **Mobile first.** Thumb-reach navigation, bottom sheets, sticky purchase bar.
8. **Plain language.** Buttons name the action ("Add to cart", "Join the event"). Errors say what happened and how to fix it.

---

## 12. Implementation Reference

### 12.1 CSS variables

```css
:root {
  /* Brand */
  --bg: #EDEDE9;
  --surface: #FBFAF8;
  --lavender: #B8BEDD;
  --accent: #4A5578;
  --taupe: #D6CCC2;
  --ink: #33302C;
  --muted: #7D766D;
  --hairline: rgba(51, 48, 44, 0.14);

  /* Support */
  --peach: #EBD9CF;
  --cloud: #CBD5E8;
  --success: #5E8C6A;
  --warning: #C99A4B;
  --danger: #B85C5C;
  --gold: #C9A24B;
  --silver: #A9B0BC;
  --bronze: #B07A55;

  /* Glass */
  --glass-border: rgba(255, 255, 255, 0.65);
  --glass-1: rgba(251, 250, 248, 0.55);
  --glass-2: rgba(251, 250, 248, 0.68);
  --glass-3: rgba(251, 250, 248, 0.82);
  --shadow-1: 0 4px 16px rgba(74, 85, 120, 0.08);
  --shadow-2: 0 8px 32px rgba(74, 85, 120, 0.10);
  --shadow-3: 0 16px 48px rgba(74, 85, 120, 0.16);

  /* Shape */
  --r-hero: 2rem;
  --r-card: 1.5rem;
  --r-inner: 1rem;
  --r-input: 0.875rem;
  --r-pill: 9999px;

  /* Motion */
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --dur-fast: 150ms;
  --dur-base: 300ms;
  --dur-slow: 500ms;
  --dur-hero: 800ms;
}
```

### 12.2 Glass utilities

```css
.glass {
  background: var(--glass-2);
  backdrop-filter: blur(18px) saturate(150%);
  -webkit-backdrop-filter: blur(18px) saturate(150%);
  border: 1px solid var(--glass-border);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.8), var(--shadow-2);
  border-radius: var(--r-card);
}
.glass-1 { background: var(--glass-1); backdrop-filter: blur(12px) saturate(150%); box-shadow: inset 0 1px 0 rgba(255,255,255,.8), var(--shadow-1); }
.glass-3 { background: var(--glass-3); backdrop-filter: blur(28px) saturate(150%); box-shadow: inset 0 1px 0 rgba(255,255,255,.8), var(--shadow-3); }

@supports not (backdrop-filter: blur(1px)) {
  .glass, .glass-1, .glass-3 { background: rgba(251, 250, 248, 0.94); }
}
@media (prefers-reduced-transparency: reduce) {
  .glass, .glass-1, .glass-3 { background: var(--surface); backdrop-filter: none; }
}
```

### 12.3 Aurora background

```css
.aurora { position: fixed; inset: 0; z-index: -1; overflow: hidden; background: var(--bg); pointer-events: none; }
.aurora span { position: absolute; border-radius: 50%; filter: blur(90px); opacity: .55; will-change: transform; }
.aurora .a { width: 60vmax; height: 60vmax; background: var(--lavender); top: -20vmax; left: -15vmax; animation: drift-a 28s var(--ease-in-out) infinite alternate; }
.aurora .b { width: 50vmax; height: 50vmax; background: var(--peach);    bottom: -18vmax; right: -12vmax; animation: drift-b 34s var(--ease-in-out) infinite alternate; }
.aurora .c { width: 45vmax; height: 45vmax; background: var(--cloud);    top: 30%; right: 10%; animation: drift-c 40s var(--ease-in-out) infinite alternate; }

@keyframes drift-a { to { transform: translate3d(8vmax, 6vmax, 0) scale(1.08); } }
@keyframes drift-b { to { transform: translate3d(-7vmax, -5vmax, 0) scale(1.05); } }
@keyframes drift-c { to { transform: translate3d(-5vmax, 7vmax, 0) scale(1.1); } }
```

### 12.4 Core animations

```css
/* Scroll reveal (toggle .is-visible with IntersectionObserver) */
.reveal { opacity: 0; transform: translateY(16px); transition: opacity var(--dur-slow) var(--ease-out), transform var(--dur-slow) var(--ease-out); transition-delay: calc(var(--i, 0) * 70ms); }
.reveal.is-visible { opacity: 1; transform: none; }

/* Hero word reveal */
.hero-word { display: inline-block; opacity: 0; filter: blur(8px); transform: translateY(12px); animation: word-in var(--dur-hero) var(--ease-out) forwards; animation-delay: calc(var(--i) * 60ms); }
@keyframes word-in { to { opacity: 1; filter: blur(0); transform: none; } }

/* Floating cards */
@keyframes float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }

/* Skeleton shimmer */
.skeleton { background: linear-gradient(100deg, var(--glass-1) 30%, rgba(255,255,255,.8) 50%, var(--glass-1) 70%); background-size: 200% 100%; animation: shimmer 1.6s linear infinite; }
@keyframes shimmer { to { background-position: -200% 0; } }

/* Button shine */
.btn-primary { position: relative; overflow: hidden; transition: transform var(--dur-base) var(--ease-out), box-shadow var(--dur-base) var(--ease-out); }
.btn-primary:hover { transform: translateY(-2px); box-shadow: var(--shadow-2); }
.btn-primary:active { transform: scale(.97); }
.btn-primary::after { content: ""; position: absolute; inset: 0; background: linear-gradient(110deg, transparent 30%, rgba(255,255,255,.55) 50%, transparent 70%); transform: translateX(-120%); }
.btn-primary:hover::after { transform: translateX(120%); transition: transform 700ms var(--ease-out); }

/* Reduced motion */
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: .01ms !important; animation-iteration-count: 1 !important; transition-duration: .01ms !important; scroll-behavior: auto !important; }
  .reveal { opacity: 1; transform: none; }
  .aurora span { animation: none; }
}
```

### 12.5 Tailwind config (if used)

```js
// tailwind.config.js
export default {
  theme: {
    extend: {
      colors: {
        bg: '#EDEDE9', surface: '#FBFAF8', lavender: '#B8BEDD', accent: '#4A5578',
        taupe: '#D6CCC2', ink: '#33302C', muted: '#7D766D',
        peach: '#EBD9CF', cloud: '#CBD5E8',
        success: '#5E8C6A', warning: '#C99A4B', danger: '#B85C5C',
        gold: '#C9A24B', silver: '#A9B0BC', bronze: '#B07A55',
      },
      fontFamily: { display: ['Fraunces', 'serif'], sans: ['Work Sans', 'sans-serif'] },
      borderRadius: { hero: '2rem', card: '1.5rem', inner: '1rem', input: '0.875rem' },
      boxShadow: {
        g1: '0 4px 16px rgba(74,85,120,.08)',
        g2: '0 8px 32px rgba(74,85,120,.10)',
        g3: '0 16px 48px rgba(74,85,120,.16)',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.22, 1, 0.36, 1)',
        spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
      },
    },
  },
}
```

### 12.6 Recommended libraries (React)

| Need | Library |
|---|---|
| Component motion, FLIP reorders, layout transitions | Framer Motion (`motion`) |
| Scroll reveals | `IntersectionObserver` (native) or Framer Motion `whileInView` |
| Count-up | `react-countup` or a small custom hook |
| Confetti | `canvas-confetti` |
| Icons | `lucide-react` |
| Toasts | `sonner` (styled to Glass 3) |

---

## 13. Do & Don't

| Do | Don't |
|---|---|
| Keep glass levels consistent (1, 2, 3) | Stack glass inside glass |
| Keep text on tinted glass with strong contrast | Put text on raw blur over busy images |
| Use tabular figures for all numbers | Let digits jump during updates |
| Animate `transform` and `opacity` | Animate layout properties |
| Use one reveal style site-wide | Mix slide, zoom, and flip reveals |
| Use the Accent button once per view | Make every button a primary CTA |
| Provide reduced-motion and reduced-transparency fallbacks | Ship motion without a fallback |
| Keep copy short and action-based | Add paragraphs of marketing text |
