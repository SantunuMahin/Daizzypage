/* Combo Selection (/combo/), Order Checkout (/order/), and Video Modal (/special-offers/) */
(function () {
  const CART_STORAGE_KEY = 'daizzy_combo_cart_v1';
  const DRAFT_STORAGE_KEY = 'daizzy_order_draft_v1';

  const comboCatalog = new Map();
  const offerCatalog = new Map();
  const selections = new Map();
  const offerSelections = new Map();
  const notesMap = new Map();

  const DELIVERY_CHARGES = {
    inside_feni: 60,
    outside_feni: 120,
  };
  let selectedDeliveryZone = '';
  let deliveryZoneManuallySet = false;
  let lastTotalQty = 0;
  let deliveryNoticeTimer = null;
  let activeOpenOfferCardFn = null;

  function goToOrderPage() {
    if (window.Daizzy && typeof window.Daizzy.navigate === 'function') {
      window.Daizzy.navigate('/order/');
    } else {
      window.location.href = '/order/';
    }
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }

  function getCardById(comboId) {
    return document.querySelector(`.combo-card[data-combo-id="${comboId}"]`);
  }

  function formatCustomNote(noteObj) {
    if (!noteObj) return '';
    const selected = Array.isArray(noteObj.chips) ? noteObj.chips.filter(Boolean) : [];
    const typed = (noteObj.text || '').trim();
    if (selected.length && typed) {
      return `Selected: ${selected.join(', ')} | Note: ${typed}`.slice(0, 500);
    }
    if (selected.length) {
      return `Selected: ${selected.join(', ')}`.slice(0, 500);
    }
    return typed.slice(0, 500);
  }

  function getComboCustomNote(comboId) {
    const card = getCardById(comboId);
    if (card) {
      const chips = Array.from(card.querySelectorAll('[data-custom-chip].is-active'))
        .map((btn) => (btn.dataset.customChip || '').trim())
        .filter(Boolean);
      const text = (card.querySelector('[data-custom-note]')?.value || '').trim();
      notesMap.set(Number(comboId), { chips, text });
      return formatCustomNote({ chips, text });
    }
    return formatCustomNote(notesMap.get(Number(comboId)));
  }

  function syncCardCustomBadge(card) {
    if (!card) return;
    const note = getComboCustomNote(card.dataset.comboId);
    const badge = card.querySelector('[data-custom-badge]');
    const trigger = card.querySelector('[data-toggle-custom]');
    if (badge) badge.style.display = note ? 'inline-flex' : 'none';
    if (trigger) trigger.classList.toggle('has-note', Boolean(note));
  }

  function saveCart() {
    try {
      const selObj = {};
      selections.forEach((qty, id) => {
        if (qty > 0) selObj[String(id)] = qty;
      });
      const offerObj = {};
      offerSelections.forEach((qty, id) => {
        if (qty > 0) offerObj[String(id)] = qty;
      });
      const notesObj = {};
      notesMap.forEach((val, id) => {
        if (val && ((val.chips && val.chips.length) || (val.text && val.text.trim()))) {
          notesObj[String(id)] = {
            chips: Array.isArray(val.chips) ? val.chips : [],
            text: (val.text || '').trim(),
          };
        }
      });
      const cachedCombos = {};
      selections.forEach((qty, id) => {
        if (qty > 0 && comboCatalog.has(id)) cachedCombos[String(id)] = comboCatalog.get(id);
      });
      const cachedOffers = {};
      offerSelections.forEach((qty, id) => {
        if (qty > 0 && offerCatalog.has(id)) cachedOffers[String(id)] = offerCatalog.get(id);
      });
      localStorage.setItem(
        CART_STORAGE_KEY,
        JSON.stringify({
          selections: selObj,
          offerSelections: offerObj,
          notes: notesObj,
          cachedMeta: { combos: cachedCombos, offers: cachedOffers },
          deliveryZone: selectedDeliveryZone || '',
          deliveryZoneManual: deliveryZoneManuallySet,
        })
      );
      window.dispatchEvent(new CustomEvent('daizzy:cart-updated'));
    } catch (_) {
      // Ignore storage errors in restricted private browsers
    }
  }

  function clearStoredCart() {
    selections.clear();
    offerSelections.clear();
    notesMap.clear();
    try {
      localStorage.removeItem(CART_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent('daizzy:cart-updated'));
    } catch (_) {
      // Ignore
    }
  }

  function loadCatalogAndCart() {
    comboCatalog.clear();
    offerCatalog.clear();
    selections.clear();
    offerSelections.clear();
    notesMap.clear();
    selectedDeliveryZone = '';
    deliveryZoneManuallySet = false;

    // 1. Populate catalog from combo cards (/combo/)
    document.querySelectorAll('.combo-card[data-combo-id]').forEach((card) => {
      const id = Number(card.dataset.comboId);
      comboCatalog.set(id, {
        id,
        name: card.dataset.comboName || '',
        price: Number(card.dataset.comboPrice || 0),
        original_price: card.dataset.comboOriginal ? Number(card.dataset.comboOriginal) : null,
        stock: card.dataset.comboStock !== '' ? Number(card.dataset.comboStock) : null,
      });
    });

    // 2. Populate catalog from special offer cards (/special-offers/)
    document.querySelectorAll('.combo-card[data-offer-id]').forEach((card) => {
      const id = Number(card.dataset.offerId);
      offerCatalog.set(id, {
        id,
        name: card.dataset.offerName || '',
        price: Number(card.dataset.offerPrice || 0),
        original_price: card.dataset.offerOriginal ? Number(card.dataset.offerOriginal) : null,
        stock: card.dataset.offerStock !== '' ? Number(card.dataset.offerStock) : null,
      });
    });

    // 3. Populate catalogs from JSON (/order/)
    const jsonEl = document.getElementById('combos-data');
    if (jsonEl && jsonEl.textContent) {
      try {
        const parsed = JSON.parse(jsonEl.textContent);
        Object.values(parsed).forEach((item) => {
          const id = Number(item.id);
          comboCatalog.set(id, {
            id,
            name: item.name || '',
            price: Number(item.price || 0),
            original_price: item.original_price != null ? Number(item.original_price) : null,
            stock: item.stock != null ? Number(item.stock) : null,
          });
        });
      } catch (_) {
        // Ignore malformed JSON
      }
    }
    const offersJsonEl = document.getElementById('offers-data');
    if (offersJsonEl && offersJsonEl.textContent) {
      try {
        const parsed = JSON.parse(offersJsonEl.textContent);
        Object.values(parsed).forEach((item) => {
          const id = Number(item.id);
          offerCatalog.set(id, {
            id,
            name: item.name || '',
            price: Number(item.price || 0),
            original_price: item.original_price != null ? Number(item.original_price) : null,
            stock: item.stock != null ? Number(item.stock) : null,
          });
        });
      } catch (_) {
        // Ignore malformed JSON
      }
    }

    // 4. Restore cart state from localStorage
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      const isOrderPage = Boolean(document.getElementById('combos-data') || document.getElementById('offers-data'));
      if (!isOrderPage && saved && saved.cachedMeta) {
        if (saved.cachedMeta.combos) {
          Object.entries(saved.cachedMeta.combos).forEach(([idStr, meta]) => {
            const id = Number(idStr);
            if (!comboCatalog.has(id) && meta) comboCatalog.set(id, meta);
          });
        }
        if (saved.cachedMeta.offers) {
          Object.entries(saved.cachedMeta.offers).forEach(([idStr, meta]) => {
            const id = Number(idStr);
            if (!offerCatalog.has(id) && meta) offerCatalog.set(id, meta);
          });
        }
      }
      if (saved && saved.selections) {
        Object.entries(saved.selections).forEach(([idStr, qtyRaw]) => {
          const id = Number(idStr);
          const qty = Math.max(0, Number(qtyRaw) || 0);
          if (qty <= 0) return;
          const meta = comboCatalog.get(id);
          if (meta) {
            const capped = meta.stock !== null ? Math.min(qty, meta.stock) : qty;
            if (capped > 0) selections.set(id, capped);
          } else if (!isOrderPage) {
            selections.set(id, qty);
          }
        });
      }
      if (saved && saved.offerSelections) {
        Object.entries(saved.offerSelections).forEach(([idStr, qtyRaw]) => {
          const id = Number(idStr);
          const qty = Math.max(0, Number(qtyRaw) || 0);
          if (qty <= 0) return;
          const meta = offerCatalog.get(id);
          if (meta) {
            const capped = meta.stock !== null ? Math.min(qty, meta.stock) : qty;
            if (capped > 0) offerSelections.set(id, capped);
          } else if (!isOrderPage) {
            offerSelections.set(id, qty);
          }
        });
      }
      if (saved && saved.notes) {
        Object.entries(saved.notes).forEach(([idStr, noteObj]) => {
          const id = Number(idStr);
          if (!noteObj) return;
          const chips = Array.isArray(noteObj.chips) ? noteObj.chips : [];
          const text = typeof noteObj.text === 'string' ? noteObj.text : '';
          notesMap.set(id, { chips, text });

          const card = getCardById(id);
          if (card) {
            card.querySelectorAll('[data-custom-chip]').forEach((chipBtn) => {
              const active = chips.includes((chipBtn.dataset.customChip || '').trim());
              chipBtn.classList.toggle('is-active', active);
              chipBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            const textarea = card.querySelector('[data-custom-note]');
            if (textarea && text) {
              textarea.value = text;
              textarea.style.height = `${Math.max(60, textarea.scrollHeight)}px`;
            }
            syncCardCustomBadge(card);
          }
        });
      }
      if (saved && saved.deliveryZone && DELIVERY_CHARGES[saved.deliveryZone]) {
        selectedDeliveryZone = saved.deliveryZone;
        deliveryZoneManuallySet = Boolean(saved.deliveryZoneManual);
      }
    } catch (_) {
      // Ignore storage errors
    }
  }

  function resetAllCustomNotes() {
    notesMap.clear();
    document.querySelectorAll('.combo-card').forEach((card) => {
      card.querySelectorAll('[data-custom-chip].is-active').forEach((chip) => {
        chip.classList.remove('is-active');
        chip.setAttribute('aria-pressed', 'false');
      });
      const textarea = card.querySelector('[data-custom-note]');
      if (textarea) {
        textarea.value = '';
        textarea.style.height = 'auto';
      }
      syncCardCustomBadge(card);
    });
  }

  function syncFloatingMobileState() {
    const continueBar = document.getElementById('phase-continue-bar');
    const barVisible = Boolean(continueBar && continueBar.classList.contains('is-visible'));
    document.body.classList.toggle('has-mobile-checkout', barVisible);
  }

  function updateSummary() {
    const listEl = document.getElementById('selected-items-list');
    const totalEl = document.getElementById('order-total-display');
    const countPill = document.getElementById('checkout-count-pill');
    const clearBtn = document.getElementById('clear-cart-btn');
    const savingsRow = document.getElementById('order-savings-row');
    const savingsEl = document.getElementById('order-savings-display');
    const deliveryDisplay = document.getElementById('order-delivery-display');
    const deliveryZoneNote = document.getElementById('order-delivery-zone-note');
    const advChargePill = document.getElementById('advance-charge-pill');
    const checkoutWaLink = document.getElementById('checkout-whatsapp-link');
    const submitLabel = document.getElementById('place-order-label');
    const continueBar = document.getElementById('phase-continue-bar');
    const phaseTabCount = document.getElementById('phase-tab-count');
    const mobileCount = document.getElementById('mobile-bar-count');
    const mobileTotal = document.getElementById('mobile-bar-total');
    const emptyState = document.getElementById('order-empty-state');
    const checkoutPanel = document.getElementById('checkout-panel');
    const backRow = document.querySelector('.phase-back-row');

    let total = 0;
    let totalSavings = 0;
    let totalQty = 0;
    const rows = [];

    // Sync combo cards on /combo/
    document.querySelectorAll('.combo-card[data-combo-id]').forEach((card) => {
      const id = Number(card.dataset.comboId);
      const qty = selections.get(id) || 0;
      const qtyDisplay = card.querySelector('[data-qty-display]');
      if (qtyDisplay) qtyDisplay.textContent = String(qty);
      card.classList.toggle('is-selected', qty > 0);
      const selectBtn = card.querySelector('[data-select-combo]');
      if (selectBtn && !selectBtn.disabled) {
        selectBtn.textContent = qty > 0 ? `Checkout (${qty})` : 'Select Combo';
        selectBtn.classList.toggle('btn-accent', qty > 0);
        selectBtn.classList.toggle('btn-primary', qty === 0);
      }
    });

    // Sync special offer cards on /special-offers/
    document.querySelectorAll('.combo-card[data-offer-id]').forEach((card) => {
      const id = Number(card.dataset.offerId);
      const qty = offerSelections.get(id) || 0;
      const qtyDisplay = card.querySelector('[data-offer-qty-display]');
      if (qtyDisplay) qtyDisplay.textContent = String(qty);
      card.classList.toggle('is-selected', qty > 0);
      const selectBtn = card.querySelector('[data-select-offer]');
      if (selectBtn && !selectBtn.disabled) {
        selectBtn.textContent = qty > 0 ? `Checkout (${qty})` : 'Buy Now';
        selectBtn.classList.toggle('btn-accent', qty > 0);
        selectBtn.classList.toggle('btn-primary', qty === 0);
      }
    });

    function appendSummaryItem(kind, id, qty, meta, customNote) {
      totalQty += qty;
      const lineTotal = meta.price * qty;
      total += lineTotal;
      if (meta.original_price && meta.original_price > meta.price) {
        totalSavings += (meta.original_price - meta.price) * qty;
      }
      const onCheckoutPage = Boolean(document.getElementById('phase-order'));
      const noteHtml = onCheckoutPage && kind === 'combo'
        ? `<div class="summary-note-edit-wrap">
            <input
              type="text"
              class="summary-note-edit-input"
              data-summary-note="${id}"
              value="${escapeHtml(customNote)}"
              maxlength="400"
              placeholder="Add customization or gift note (optional)..."
              aria-label="Customization note for ${escapeHtml(meta.name)}"
            >
          </div>`
        : customNote
          ? `<div class="summary-item-note">${escapeHtml(customNote)}</div>`
          : '';
      const badgeHtml = kind === 'offer'
        ? `<span class="pill-tag pill-lavender" style="font-size:0.65rem; padding:1px 6px; margin-left:4px;">Special Offer</span>`
        : '';
      rows.push(
        `<div class="summary-item-row" data-summary-id="${kind}-${id}">
          <div class="summary-item-info">
            <div class="summary-item-name">${escapeHtml(meta.name)}${badgeHtml}</div>
            <div class="summary-item-unit num">৳${meta.price.toLocaleString()} each</div>
            ${noteHtml}
          </div>
          <div class="summary-item-controls">
            <div class="summary-mini-stepper">
              <button type="button" class="summary-step-btn" data-summary-dec="${id}" data-summary-kind="${kind}" aria-label="Decrease ${escapeHtml(meta.name)}">−</button>
              <span class="num" style="min-width:18px; text-align:center; font-weight:700; font-size:0.8rem;">${qty}</span>
              <button type="button" class="summary-step-btn" data-summary-inc="${id}" data-summary-kind="${kind}" aria-label="Increase ${escapeHtml(meta.name)}">+</button>
            </div>
            <span class="num summary-line-total">৳${lineTotal.toLocaleString()}</span>
            <button type="button" class="summary-remove-btn" data-summary-remove="${id}" data-summary-kind="${kind}" aria-label="Remove ${escapeHtml(meta.name)}">×</button>
          </div>
        </div>`
      );
    }

    // Build summary rows from selections + offerSelections
    selections.forEach((qty, id) => {
      if (qty <= 0) return;
      const meta = comboCatalog.get(id);
      if (meta) appendSummaryItem('combo', id, qty, meta, getComboCustomNote(id));
    });
    offerSelections.forEach((qty, id) => {
      if (qty <= 0) return;
      const meta = offerCatalog.get(id);
      if (meta) appendSummaryItem('offer', id, qty, meta, '');
    });

    lastTotalQty = totalQty;

    if (emptyState && checkoutPanel) {
      emptyState.style.display = totalQty === 0 ? 'block' : 'none';
      checkoutPanel.style.display = totalQty === 0 ? 'none' : '';
      if (backRow) backRow.style.display = totalQty === 0 ? 'none' : 'flex';
    }

    if (listEl) {
      listEl.innerHTML = rows.length
        ? rows.join('')
        : '<span class="muted">Select at least one combo to start your order.</span>';
    }
    if (countPill) {
      countPill.textContent = `${totalQty} selected`;
    }
    if (phaseTabCount) {
      phaseTabCount.textContent = `${totalQty} item${totalQty === 1 ? '' : 's'}`;
      phaseTabCount.style.display = totalQty > 0 ? 'inline-flex' : 'none';
    }

    // Context-aware Step 1 / Back & Cross-add links on /order/ (Combos, Special Offers, or Both)
    const hasCombos = selections.size > 0;
    const hasOffers = offerSelections.size > 0;
    const step1Tab = document.getElementById('phase-tab-combos');
    const step1Label = document.getElementById('phase-tab-step1-label');
    const backBtn = document.getElementById('back-to-combos-btn');
    const backLabel = document.getElementById('back-to-combos-label');
    const otherBtn = document.getElementById('add-other-type-btn');
    const otherLabel = document.getElementById('add-other-type-label');
    if (step1Tab && step1Label) {
      if (hasCombos && hasOffers) {
        step1Tab.href = '/combo/';
        step1Label.textContent = 'Combos & Offers';
        if (backBtn) backBtn.href = '/combo/';
        if (backLabel) backLabel.textContent = 'Edit Combos';
        if (otherBtn) otherBtn.href = '/special-offers/';
        if (otherLabel) otherLabel.textContent = 'Edit Offers';
      } else if (hasOffers && !hasCombos) {
        step1Tab.href = '/special-offers/';
        step1Label.textContent = 'Special Offers';
        if (backBtn) backBtn.href = '/special-offers/';
        if (backLabel) backLabel.textContent = 'Back to Special Offers';
        if (otherBtn) otherBtn.href = '/combo/';
        if (otherLabel) otherLabel.textContent = 'Add Combos';
      } else {
        step1Tab.href = '/combo/';
        step1Label.textContent = 'Choose Combos';
        if (backBtn) backBtn.href = '/combo/';
        if (backLabel) backLabel.textContent = 'Back to Combos';
        if (otherBtn) otherBtn.href = '/special-offers/';
        if (otherLabel) otherLabel.textContent = 'Add Special Offers';
      }
    }
    if (clearBtn) {
      clearBtn.style.display = totalQty > 0 ? 'inline-flex' : 'none';
    }
    if (savingsRow && savingsEl) {
      savingsRow.style.display = totalSavings > 0 ? 'flex' : 'none';
      savingsEl.textContent = `Save ৳${totalSavings.toLocaleString()}`;
    }

    const deliveryCharge = selectedDeliveryZone ? (DELIVERY_CHARGES[selectedDeliveryZone] || 0) : 0;
    const grandTotal = totalQty > 0 ? total + deliveryCharge : 0;

    if (deliveryDisplay) {
      deliveryDisplay.textContent = selectedDeliveryZone ? `৳${deliveryCharge}` : 'Select area';
      deliveryDisplay.style.color = selectedDeliveryZone ? 'var(--ink)' : 'var(--muted)';
    }
    if (deliveryZoneNote) {
      deliveryZoneNote.textContent =
        selectedDeliveryZone === 'inside_feni'
          ? '(Inside Feni)'
          : selectedDeliveryZone === 'outside_feni'
            ? '(Outside Feni)'
            : '';
    }
    if (advChargePill) {
      advChargePill.textContent = selectedDeliveryZone ? `৳${deliveryCharge}` : '৳60 / ৳120';
    }
    if (checkoutWaLink) {
      const waDigits = document.getElementById('wa-chat-root')?.dataset.waDigits || '8801611193115';
      const msg = selectedDeliveryZone
        ? `Assalamu Alaikum Daizzy.online! I am sending ৳${deliveryCharge} (${selectedDeliveryZone === 'inside_feni' ? 'Inside Feni' : 'Outside Feni'}) delivery charge for my order.`
        : 'Assalamu Alaikum Daizzy.online! I would like to send my delivery charge or ask a question.';
      checkoutWaLink.href = `https://api.whatsapp.com/send?phone=${waDigits}&text=${encodeURIComponent(msg)}`;
    }
    if (totalEl) {
      totalEl.textContent = `৳${grandTotal.toLocaleString()}`;
    }
    if (submitLabel) {
      submitLabel.textContent =
        totalQty > 0
          ? `Place Order • ৳${grandTotal.toLocaleString()}`
          : 'Place Order';
    }
    if (continueBar) {
      continueBar.classList.toggle('is-visible', totalQty > 0);
      if (mobileCount) {
        mobileCount.textContent =
          totalSavings > 0
            ? `${totalQty} combo${totalQty === 1 ? '' : 's'} • Save ৳${totalSavings.toLocaleString()}`
            : `${totalQty} combo${totalQty === 1 ? '' : 's'} selected`;
      }
      if (mobileTotal) {
        mobileTotal.textContent = selectedDeliveryZone
          ? `৳${grandTotal.toLocaleString()}`
          : `৳${total.toLocaleString()} + ডেলিভারি`;
      }
    }
    syncFloatingMobileState();
    saveCart();
  }

  function adjustItemById(kind, itemId, delta) {
    const isOffer = kind === 'offer';
    const catalog = isOffer ? offerCatalog : comboCatalog;
    const map = isOffer ? offerSelections : selections;
    const id = Number(itemId);
    const meta = catalog.get(id);
    if (!meta) return;
    const stock = meta.stock;
    const current = map.get(id) || 0;
    let next = Math.max(0, current + delta);
    if (stock !== null && next > stock) {
      next = stock;
      if (window.Daizzy) window.Daizzy.showToast(`Only ${stock} remaining.`, 'error');
    }
    if (next === 0) {
      map.delete(id);
    } else {
      map.set(id, next);
    }
    updateSummary();
  }

  function adjustComboById(comboId, delta) {
    adjustItemById('combo', comboId, delta);
  }

  // Module-level delegated listeners (safe across soft navigations)
  function closeLiveVideoModal() {
    const vm = document.getElementById('combo-video-modal');
    const vs = document.getElementById('combo-video-stage');
    if (vm) vm.classList.remove('is-open');
    if (vs) vs.innerHTML = '';
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-watch-video]');
    if (btn) {
      const videoModal = document.getElementById('combo-video-modal');
      const videoStage = document.getElementById('combo-video-stage');
      const videoTitle = document.getElementById('video-modal-title');
      const videoExtLink = document.getElementById('video-modal-external');
      if (!videoModal || !videoStage) return;
      const kind = btn.dataset.videoKind || 'iframe';
      const src = btn.dataset.videoSrc || '';
      const watch = btn.dataset.videoWatch || src;
      const title = btn.dataset.videoTitle || 'Video';
      if (!src) return;

      if (videoTitle) videoTitle.textContent = title;
      if (videoExtLink) videoExtLink.href = watch;

      videoStage.innerHTML = '';
      if (kind === 'video') {
        const video = document.createElement('video');
        video.src = src;
        video.controls = true;
        video.autoplay = true;
        video.playsInline = true;
        videoStage.appendChild(video);
      } else {
        const iframe = document.createElement('iframe');
        iframe.src = src;
        iframe.title = title;
        iframe.referrerPolicy = 'strict-origin-when-cross-origin';
        iframe.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
        iframe.allowFullscreen = true;
        iframe.loading = 'lazy';
        videoStage.appendChild(iframe);
      }
      videoModal.classList.add('is-open');
      return;
    }

    const trigger = e.target.closest('.offer-card [data-offer-open]');
    if (trigger && !e.target.closest('button, a') && activeOpenOfferCardFn) {
      const card = trigger.closest('.offer-card');
      if (card) activeOpenOfferCardFn(card);
    }
  });

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-share-product]');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    const title = btn.dataset.shareTitle || 'Daizzy.online';
    const price = btn.dataset.sharePrice ? ` (৳${btn.dataset.sharePrice})` : '';
    const paramKey = btn.dataset.shareParam || '';
    const paramVal = btn.dataset.shareId || '';
    const query = paramKey && paramVal ? `?${encodeURIComponent(paramKey)}=${encodeURIComponent(paramVal)}` : '';
    const anchor = btn.dataset.shareAnchor ? `#${btn.dataset.shareAnchor}` : '';
    const url = `${window.location.origin}${window.location.pathname}${query}${anchor}`;
    const shareText = `Check out ${title}${price} on Daizzy.online!`;
    const cardImg = btn.closest('.combo-card')?.querySelector('[data-gallery-img]')?.src || btn.dataset.shareImage || '';

    if (navigator.share) {
      if (cardImg && typeof File === 'function' && navigator.canShare) {
        try {
          const resp = await fetch(cardImg, { mode: 'cors' });
          if (resp.ok) {
            const blob = await resp.blob();
            if (blob.type.startsWith('image/')) {
              const ext = blob.type.split('/')[1]?.split(';')[0] || 'jpg';
              const file = new File([blob], `daizzy-product.${ext}`, { type: blob.type });
              const payloadWithFile = {
                title: `${title} — Daizzy.online`,
                text: `${shareText}\n${url}`,
                url,
                files: [file],
              };
              if (navigator.canShare(payloadWithFile)) {
                await navigator.share(payloadWithFile);
                return;
              }
            }
          }
        } catch (_) {
          // Fall back to standard URL share if CORS or file sharing is unsupported
        }
      }
      try {
        await navigator.share({ title: `${title} — Daizzy.online`, text: shareText, url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      if (window.Daizzy) window.Daizzy.showToast('Product link copied!', 'success');
    } catch (_) {
      if (window.Daizzy) window.Daizzy.showToast(url, 'info');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const vm = document.getElementById('combo-video-modal');
    if (vm?.classList.contains('is-open')) {
      closeLiveVideoModal();
    }
    const om = document.getElementById('offer-detail-modal');
    if (om?.classList.contains('is-open')) {
      om.classList.remove('is-open');
    }
  });

  function initOrderPage() {
    if (deliveryNoticeTimer) {
      clearInterval(deliveryNoticeTimer);
      deliveryNoticeTimer = null;
    }
    activeOpenOfferCardFn = null;

    const mainEl = document.querySelector('main.page-main');
    const hasOrderPageDOM = Boolean(
      document.getElementById('phase-combos') ||
        document.getElementById('special-offers-grid') ||
        document.getElementById('phase-order')
    );
    if (!mainEl || !hasOrderPageDOM) return;
    if (mainEl.dataset.orderInited === '1') return;
    mainEl.dataset.orderInited = '1';

    loadCatalogAndCart();

    document.querySelectorAll('.combo-card').forEach((card) => {
      const decBtn = card.querySelector('[data-qty-action="dec"]');
      const incBtn = card.querySelector('[data-qty-action="inc"]');
      const selectBtn = card.querySelector('[data-select-combo]');
      const toggleItemsBtn = card.querySelector('[data-toggle-items]');
      const insideBox = card.querySelector('.combo-inside-box');

      if (toggleItemsBtn && insideBox) {
        toggleItemsBtn.addEventListener('click', () => {
          const expanded = insideBox.classList.toggle('is-expanded');
          toggleItemsBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
          const labelEl = toggleItemsBtn.querySelector('[data-toggle-label]');
          const extraCount = toggleItemsBtn.dataset.extraCount || '';
          if (labelEl) {
            labelEl.textContent = expanded ? 'Show less' : `More (+${extraCount})`;
          }
        });
      }

      const customToggle = card.querySelector('[data-toggle-custom]');
      const customPanel = card.querySelector('[data-custom-panel]');
      const customNoteInput = card.querySelector('[data-custom-note]');
      if (customToggle && customPanel) {
        customToggle.addEventListener('click', () => {
          const isHidden = customPanel.hasAttribute('hidden');
          if (isHidden) {
            customPanel.removeAttribute('hidden');
            customToggle.setAttribute('aria-expanded', 'true');
            customToggle.classList.add('is-open');
          } else {
            customPanel.setAttribute('hidden', '');
            customToggle.setAttribute('aria-expanded', 'false');
            customToggle.classList.remove('is-open');
          }
        });
      }

      card.querySelectorAll('[data-custom-chip]').forEach((chip) => {
        chip.addEventListener('click', () => {
          const active = chip.classList.toggle('is-active');
          chip.setAttribute('aria-pressed', active ? 'true' : 'false');
          syncCardCustomBadge(card);
          updateSummary();
        });
      });

      customNoteInput?.addEventListener('input', () => {
        customNoteInput.style.height = 'auto';
        customNoteInput.style.height = `${Math.max(60, customNoteInput.scrollHeight)}px`;
        syncCardCustomBadge(card);
        updateSummary();
      });

      if (decBtn) decBtn.addEventListener('click', () => adjustComboById(card.dataset.comboId, -1));
      if (incBtn) incBtn.addEventListener('click', () => adjustComboById(card.dataset.comboId, 1));
      if (selectBtn) {
        selectBtn.addEventListener('click', () => {
          const id = Number(card.dataset.comboId);
          if ((selections.get(id) || 0) === 0) {
            adjustComboById(id, 1);
            if (window.Daizzy) window.Daizzy.showToast('Combo added to your order', 'success');
          } else {
            saveCart();
            goToOrderPage();
          }
        });
      }
    });

    // Bind special offer cards on /special-offers/
    document.querySelectorAll('.combo-card[data-offer-id]').forEach((card) => {
      const decBtn = card.querySelector('[data-offer-qty-action="dec"]');
      const incBtn = card.querySelector('[data-offer-qty-action="inc"]');
      const selectBtn = card.querySelector('[data-select-offer]');
      if (decBtn) decBtn.addEventListener('click', () => adjustItemById('offer', card.dataset.offerId, -1));
      if (incBtn) incBtn.addEventListener('click', () => adjustItemById('offer', card.dataset.offerId, 1));
      if (selectBtn) {
        selectBtn.addEventListener('click', () => {
          const id = Number(card.dataset.offerId);
          if ((offerSelections.get(id) || 0) === 0) {
            adjustItemById('offer', id, 1);
            if (window.Daizzy) window.Daizzy.showToast('Added to your order', 'success');
          } else {
            saveCart();
            goToOrderPage();
          }
        });
      }
    });

    // Guard clicking Phase 2 link with empty cart on /combo/ or /special-offers/
    document.getElementById('phase-tab-order')?.addEventListener('click', (e) => {
      const onSelectionPage = Boolean(
        document.getElementById('phase-combos') || document.getElementById('special-offers-grid')
      );
      if (onSelectionPage && lastTotalQty === 0) {
        e.preventDefault();
        if (window.Daizzy) window.Daizzy.showToast('Please select at least one product first.', 'error');
      } else {
        saveCart();
      }
    });
    document.getElementById('proceed-to-order-btn')?.addEventListener('click', () => {
      saveCart();
    });

    document.getElementById('selected-items-list')?.addEventListener('input', (e) => {
      const noteInput = e.target.closest('[data-summary-note]');
      if (!noteInput) return;
      const id = Number(noteInput.dataset.summaryNote);
      const val = (noteInput.value || '').trim().slice(0, 400);
      if (val) {
        notesMap.set(id, { chips: [], text: val });
      } else {
        notesMap.delete(id);
      }
      saveCart();
    });

    document.getElementById('selected-items-list')?.addEventListener('click', (e) => {
      const decBtn = e.target.closest('[data-summary-dec]');
      const incBtn = e.target.closest('[data-summary-inc]');
      const remBtn = e.target.closest('[data-summary-remove]');
      if (decBtn) {
        adjustItemById(decBtn.dataset.summaryKind || 'combo', decBtn.dataset.summaryDec, -1);
      } else if (incBtn) {
        adjustItemById(incBtn.dataset.summaryKind || 'combo', incBtn.dataset.summaryInc, 1);
      } else if (remBtn) {
        const id = Number(remBtn.dataset.summaryRemove);
        const kind = remBtn.dataset.summaryKind || 'combo';
        if (kind === 'offer') offerSelections.delete(id);
        else selections.delete(id);
        updateSummary();
      }
    });

    document.getElementById('clear-cart-btn')?.addEventListener('click', () => {
      clearStoredCart();
      resetAllCustomNotes();
      updateSummary();
    });

    const form = document.getElementById('order-form');
    const errorBox = document.getElementById('order-error-box');
    const submitBtn = document.getElementById('place-order-btn');
    const modal = document.getElementById('order-success-modal');

    function closeModal() {
      if (modal) modal.classList.remove('is-open');
    }
    document.getElementById('close-success-modal')?.addEventListener('click', closeModal);

    // 15-second auto-dismissing Delivery Charge Mandatory popup (browser localStorage based)
    const noticeModal = document.getElementById('delivery-notice-modal');
    if (noticeModal) {
      const NOTICE_KEY = 'daizzy_delivery_notice_seen';
      let alreadySeen = false;
      try {
        alreadySeen = localStorage.getItem(NOTICE_KEY) === '1';
      } catch (_) {
        alreadySeen = false;
      }

      if (alreadySeen) {
        noticeModal.remove();
      } else {
        try {
          localStorage.setItem(NOTICE_KEY, '1');
        } catch (_) {
          // Ignore
        }
        noticeModal.classList.add('is-open');

        const timerLabel = document.getElementById('delivery-notice-timer');
        let remaining = 15;
        let closed = false;

        const dismissNotice = () => {
          if (closed) return;
          closed = true;
          if (deliveryNoticeTimer) {
            clearInterval(deliveryNoticeTimer);
            deliveryNoticeTimer = null;
          }
          noticeModal.classList.add('is-closing');
          setTimeout(() => {
            noticeModal.classList.remove('is-open', 'is-closing');
            noticeModal.remove();
          }, 280);
        };

        deliveryNoticeTimer = setInterval(() => {
          remaining -= 1;
          if (remaining > 0 && timerLabel) {
            timerLabel.textContent = `আপনা-আপনি বন্ধ হবে (${remaining}s)`;
          }
          if (remaining <= 0) {
            dismissNotice();
          }
        }, 1000);

        document.getElementById('close-delivery-notice')?.addEventListener('click', dismissNotice);
        noticeModal.addEventListener('click', (e) => {
          if (e.target === noticeModal) dismissNotice();
        });
      }
    }

    document.getElementById('copy-advance-number-btn')?.addEventListener('click', async () => {
      const numText = document.getElementById('advance-receiver-number')?.textContent?.trim() || '';
      const digitsOnly = numText.replace(/[^\d+]/g, '');
      try {
        await navigator.clipboard.writeText(digitsOnly || numText);
        if (window.Daizzy) window.Daizzy.showToast(`Copied ${numText}`, 'success');
      } catch (_) {
        if (window.Daizzy) window.Daizzy.showToast(numText, 'info');
      }
    });

    const advInput = document.getElementById('advance_payment_phone');
    const advWrap = document.getElementById('adv-phone-wrap');
    const advSameNote = document.getElementById('adv-same-note');
    const sameBtn = document.getElementById('adv-same-btn');
    const otherBtn = document.getElementById('adv-other-btn');

    function setBtnState(btn, active) {
      if (!btn) return;
      btn.classList.toggle('btn-accent', active);
      btn.classList.toggle('btn-glass', !active);
    }

    function resetAdvanceChoice() {
      if (advInput) advInput.value = '';
      if (advWrap) advWrap.style.display = 'none';
      if (advSameNote) advSameNote.style.display = 'none';
      setBtnState(sameBtn, false);
      setBtnState(otherBtn, false);
    }

    sameBtn?.addEventListener('click', () => {
      if (!advInput) return;
      advInput.value = 'Yes';
      if (advWrap) advWrap.style.display = 'none';
      if (advSameNote) advSameNote.style.display = 'inline-flex';
      setBtnState(sameBtn, true);
      setBtnState(otherBtn, false);
    });

    otherBtn?.addEventListener('click', () => {
      if (!advInput) return;
      if (['yes', 'ইয়েস', 'ইয়েস', 'হ্যাঁ'].includes(advInput.value.trim().toLowerCase())) {
        advInput.value = '';
      }
      if (advSameNote) advSameNote.style.display = 'none';
      if (advWrap) advWrap.style.display = 'block';
      setBtnState(otherBtn, true);
      setBtnState(sameBtn, false);
      advInput.focus();
    });

    document.getElementById('copy-order-code-btn')?.addEventListener('click', async () => {
      const code = document.getElementById('modal-order-code')?.textContent?.trim() || '';
      if (!code) return;
      try {
        await navigator.clipboard.writeText(code);
        if (window.Daizzy) window.Daizzy.showToast(`Copied order code ${code}`, 'success');
      } catch (_) {
        if (window.Daizzy) window.Daizzy.showToast(code, 'info');
      }
    });

    if (form) {
      const nameInput = document.getElementById('customer_name');
      const phoneInput = document.getElementById('phone');
      const addressInput = document.getElementById('full_address');
      const deliveryZoneGroup = document.getElementById('delivery-zone-group');
      const advChoiceGroup = document.getElementById('adv-choice-group');

      // Restore draft form fields if returning from /combo/
      try {
        const draftRaw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
        if (draftRaw) {
          const draft = JSON.parse(draftRaw);
          if (nameInput && draft.customer_name) nameInput.value = draft.customer_name;
          if (phoneInput && draft.phone) phoneInput.value = draft.phone;
          if (addressInput && draft.full_address) addressInput.value = draft.full_address;
        }
      } catch (_) {
        // Ignore
      }

      function saveDraft() {
        try {
          sessionStorage.setItem(
            DRAFT_STORAGE_KEY,
            JSON.stringify({
              customer_name: nameInput?.value || '',
              phone: phoneInput?.value || '',
              full_address: addressInput?.value || '',
            })
          );
        } catch (_) {
          // Ignore
        }
      }

      function setDeliveryZone(zone, manual = true) {
        selectedDeliveryZone = zone;
        if (manual) deliveryZoneManuallySet = true;
        deliveryZoneGroup?.classList.remove('is-error');
        document.querySelectorAll('[data-delivery-zone]').forEach((btn) => {
          const active = btn.dataset.deliveryZone === zone;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        updateSummary();
      }

      if (selectedDeliveryZone) {
        setDeliveryZone(selectedDeliveryZone, deliveryZoneManuallySet);
      }

      function resetDeliveryZone() {
        selectedDeliveryZone = '';
        deliveryZoneManuallySet = false;
        deliveryZoneGroup?.classList.remove('is-error');
        document.querySelectorAll('[data-delivery-zone]').forEach((btn) => {
          btn.classList.remove('is-active');
          btn.setAttribute('aria-pressed', 'false');
        });
      }

      document.querySelectorAll('[data-delivery-zone]').forEach((btn) => {
        btn.addEventListener('click', () => {
          setDeliveryZone(btn.dataset.deliveryZone || '', true);
        });
      });

      addressInput?.addEventListener('input', () => {
        if (!deliveryZoneManuallySet && /feni|ফেনী/i.test(addressInput.value)) {
          setDeliveryZone('inside_feni', false);
        }
      });

      [nameInput, phoneInput, addressInput, advInput].forEach((el) => {
        el?.addEventListener('input', () => {
          el.classList.remove('is-error');
          saveDraft();
        });
      });
      [sameBtn, otherBtn].forEach((btn) => {
        btn?.addEventListener('click', () => advChoiceGroup?.classList.remove('is-error'));
      });

      function showFieldError(msg, focusEl) {
        if (errorBox) {
          errorBox.textContent = msg;
          errorBox.style.display = 'block';
        }
        if (focusEl) {
          focusEl.classList.add('is-error');
          focusEl.focus?.();
        }
      }

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errorBox) {
          errorBox.style.display = 'none';
          errorBox.textContent = '';
        }
        [nameInput, phoneInput, addressInput, advInput, advChoiceGroup, deliveryZoneGroup].forEach((el) =>
          el?.classList.remove('is-error')
        );

        const items = [
          ...Array.from(selections.entries()).map(([combo_id, quantity]) => ({
            combo_id,
            quantity,
            custom_note: getComboCustomNote(combo_id),
          })),
          ...Array.from(offerSelections.entries()).map(([offer_id, quantity]) => ({
            offer_id,
            quantity,
            custom_note: '',
          })),
        ];

        if (!items.length) {
          showFieldError('Please select at least one product before placing your order.', null);
          return;
        }

        const customer_name = (nameInput?.value || '').trim();
        const phone = (phoneInput?.value || '').trim();
        const full_address = (addressInput?.value || '').trim();
        const advance_payment_phone = (advInput?.value || '').trim();

        if (customer_name.length < 2) {
          showFieldError('Please enter your full name.', nameInput);
          return;
        }
        if (phone.replace(/\D/g, '').length < 10) {
          showFieldError('Please enter a valid mobile number (e.g., 017XXXXXXXX).', phoneInput);
          return;
        }
        if (full_address.length < 6) {
          showFieldError('Please enter your complete delivery address.', addressInput);
          return;
        }
        if (!selectedDeliveryZone) {
          showFieldError('ডেলিভারি এরিয়া সিলেক্ট করুন: ফেনীর ভেতরে (৳৬০) অথবা ফেনীর বাইরে (৳১২০)।', deliveryZoneGroup);
          return;
        }
        if (!advance_payment_phone) {
          showFieldError('ডেলিভারি ও অ্যাডভান্স নাম্বার কি একই? হ্যাঁ অথবা না সিলেক্ট করুন।', advChoiceGroup);
          return;
        }

        const payload = {
          customer_name,
          phone,
          full_address,
          delivery_zone: selectedDeliveryZone,
          advance_payment_phone,
          items,
        };

        submitBtn.disabled = true;
        submitBtn.classList.add('is-loading');

        try {
          const res = await fetch('/api/orders/', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRFToken': window.Daizzy.csrfToken(),
            },
            body: JSON.stringify(payload),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) {
            throw new Error(data.error || 'Could not place order. Please check your details.');
          }

          document.getElementById('modal-customer-name').textContent = data.order.customer_name;
          document.getElementById('modal-order-code').textContent = data.order.order_code;
          document.getElementById('modal-order-total').textContent = `৳${Number(data.order.total_amount).toLocaleString()}`;
          let statusNote = 'Your order has been received! Our team will verify your delivery details and confirm shortly.';
          if (data.event_active) {
            statusNote = data.counted_immediately
              ? 'Your order has been counted on the live giveaway leaderboard!'
              : 'Your order is pending verification. Once confirmed by our team, it will count toward your giveaway rank.';
          }
          document.getElementById('modal-status-note').textContent = statusNote;
          if (window.Daizzy?.saveRecentOrder) {
            window.Daizzy.saveRecentOrder(data.order);
          }

          clearStoredCart();
          try {
            sessionStorage.removeItem(DRAFT_STORAGE_KEY);
          } catch (_) {
            // Ignore
          }
          resetAllCustomNotes();
          resetDeliveryZone();
          updateSummary();
          form.reset();
          resetAdvanceChoice();
          if (modal) modal.classList.add('is-open');
          if (window.Daizzy) window.Daizzy.showToast(`Order ${data.order.order_code} placed!`, 'success');
        } catch (err) {
          if (errorBox) {
            errorBox.textContent = err.message;
            errorBox.style.display = 'block';
          }
          if (window.Daizzy) window.Daizzy.showToast(err.message, 'error');
        } finally {
          submitBtn.disabled = false;
          submitBtn.classList.remove('is-loading');
        }
      });
    }

    // Combo / Special Offer video modal close controls
    const videoModal = document.getElementById('combo-video-modal');
    document.getElementById('close-video-modal')?.addEventListener('click', closeLiveVideoModal);
    videoModal?.addEventListener('click', (e) => {
      if (e.target === videoModal) closeLiveVideoModal();
    });

    // Multi-image gallery switcher on combo & special offer cards
    document.querySelectorAll('.combo-media[data-gallery]').forEach((media) => {
      const urls = (media.dataset.gallery || '').split('|').filter(Boolean);
      const img = media.querySelector('[data-gallery-img]');
      const dots = Array.from(media.querySelectorAll('[data-gallery-dot]'));
      if (urls.length < 2 || !img) return;

      let idx = 0;
      function showIndex(nextIdx) {
        idx = (nextIdx + urls.length) % urls.length;
        img.src = urls[idx];
        dots.forEach((d, i) => d.classList.toggle('is-active', i === idx));
      }

      media.querySelector('[data-gallery-prev]')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showIndex(idx - 1);
      });
      media.querySelector('[data-gallery-next]')?.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        showIndex(idx + 1);
      });
      dots.forEach((dot) => {
        dot.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          showIndex(Number(dot.dataset.galleryDot || 0));
        });
      });
    });

    // Mobile 1-col / 2-col grid layout toggle (Special Offers only)
    const gridEl = document.getElementById('special-offers-grid');
    const gridBtns = Array.from(document.querySelectorAll('[data-grid-cols]'));
    if (gridEl && gridBtns.length) {
      const GRID_KEY = 'daizzy_mobile_grid_cols';
      function applyMobileGrid(cols) {
        const isTwo = String(cols) === '2';
        gridEl.classList.toggle('is-mobile-2col', isTwo);
        gridBtns.forEach((btn) => {
          const active = btn.dataset.gridCols === (isTwo ? '2' : '1');
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-pressed', active ? 'true' : 'false');
        });
        try {
          localStorage.setItem(GRID_KEY, isTwo ? '2' : '1');
        } catch (_) {
          // Ignore
        }
      }
      let savedCols = '2';
      try {
        savedCols = localStorage.getItem(GRID_KEY) || '2';
      } catch (_) {
        savedCols = '2';
      }
      applyMobileGrid(savedCols);
      gridBtns.forEach((btn) => {
        btn.addEventListener('click', () => applyMobileGrid(btn.dataset.gridCols));
      });
    }

    // Special Offer Product Quick-View Modal
    const offerModal = document.getElementById('offer-detail-modal');
    if (offerModal) {
      const mImg = document.getElementById('offer-modal-img');
      const mBadge = document.getElementById('offer-modal-badge');
      const mPrev = document.getElementById('offer-modal-prev');
      const mNext = document.getElementById('offer-modal-next');
      const mTitle = document.getElementById('offer-modal-title');
      const mStock = document.getElementById('offer-modal-stock');
      const mDesc = document.getElementById('offer-modal-desc');
      const mPrice = document.getElementById('offer-modal-price');
      const mOrig = document.getElementById('offer-modal-original');
      const mSavings = document.getElementById('offer-modal-savings');
      const mQty = document.getElementById('offer-modal-qty');
      const mDec = document.getElementById('offer-modal-dec');
      const mInc = document.getElementById('offer-modal-inc');
      const mOrderBtn = document.getElementById('offer-modal-order-btn');

      let activeOfferId = null;
      let modalGallery = [];
      let modalImgIdx = 0;

      function syncOfferModalState() {
        if (!activeOfferId) return;
        const qty = offerSelections.get(activeOfferId) || 0;
        const meta = offerCatalog.get(activeOfferId);
        const soldOut = meta && meta.stock === 0;
        if (mQty) mQty.textContent = String(qty);
        if (mInc) mInc.disabled = Boolean(soldOut);
        if (mOrderBtn) {
          mOrderBtn.disabled = Boolean(soldOut);
          mOrderBtn.textContent = soldOut ? 'Sold Out' : qty > 0 ? `Checkout (${qty})` : 'Buy Now';
          mOrderBtn.classList.toggle('btn-accent', qty > 0);
          mOrderBtn.classList.toggle('btn-primary', qty === 0);
        }
      }

      function showModalImage(nextIdx) {
        if (!modalGallery.length || !mImg) return;
        modalImgIdx = (nextIdx + modalGallery.length) % modalGallery.length;
        mImg.src = modalGallery[modalImgIdx];
      }

      function closeOfferModal() {
        offerModal.classList.remove('is-open');
        activeOfferId = null;
      }

      activeOpenOfferCardFn = (card) => {
        activeOfferId = Number(card.dataset.offerId);
        const title = card.dataset.offerName || '';
        const price = Number(card.dataset.offerPrice || 0);
        const orig = Number(card.dataset.offerOriginal || 0);
        const stockRaw = card.dataset.offerStock;
        const stock = stockRaw !== '' ? Number(stockRaw) : null;
        const badge = (card.dataset.offerBadge || '').trim();
        const desc = (card.dataset.offerDesc || '').trim();
        modalGallery = (card.dataset.offerGallery || '').split('|').filter(Boolean);
        modalImgIdx = 0;

        if (mTitle) mTitle.textContent = title;
        if (mImg) {
          mImg.src =
            modalGallery[0] || card.querySelector('[data-gallery-img]')?.src || '/static/images/icon-512.png';
          mImg.alt = title;
        }
        if (mBadge) {
          mBadge.textContent = badge;
          mBadge.style.display = badge ? 'inline-flex' : 'none';
        }
        const multi = modalGallery.length > 1;
        if (mPrev) mPrev.style.display = multi ? 'inline-flex' : 'none';
        if (mNext) mNext.style.display = multi ? 'inline-flex' : 'none';

        if (mStock) {
          if (stock === 0) {
            mStock.textContent = 'Out of stock';
            mStock.className = 'pill-tag pill-danger';
            mStock.style.display = 'inline-flex';
          } else if (stock !== null && stock <= 10) {
            mStock.textContent = `Only ${stock} left`;
            mStock.className = 'pill-tag pill-warning num';
            mStock.style.display = 'inline-flex';
          } else {
            mStock.style.display = 'none';
          }
        }
        if (mDesc) {
          mDesc.textContent = desc || 'Limited-time special offer product from Daizzy.online.';
        }
        if (mPrice) mPrice.textContent = `৳${price.toLocaleString()}`;
        if (mOrig) {
          mOrig.textContent = `৳${orig.toLocaleString()}`;
          mOrig.style.display = orig > price ? 'inline' : 'none';
        }
        if (mSavings) {
          const saved = orig > price ? orig - price : 0;
          mSavings.textContent = `Save ৳${saved.toLocaleString()}`;
          mSavings.style.display = saved > 0 ? 'inline-flex' : 'none';
        }
        syncOfferModalState();
        offerModal.classList.add('is-open');
      };

      mPrev?.addEventListener('click', () => showModalImage(modalImgIdx - 1));
      mNext?.addEventListener('click', () => showModalImage(modalImgIdx + 1));
      mDec?.addEventListener('click', () => {
        if (!activeOfferId) return;
        adjustItemById('offer', activeOfferId, -1);
        syncOfferModalState();
      });
      mInc?.addEventListener('click', () => {
        if (!activeOfferId) return;
        adjustItemById('offer', activeOfferId, 1);
        syncOfferModalState();
      });
      mOrderBtn?.addEventListener('click', () => {
        if (!activeOfferId) return;
        if ((offerSelections.get(activeOfferId) || 0) === 0) {
          adjustItemById('offer', activeOfferId, 1);
          syncOfferModalState();
          if (window.Daizzy) window.Daizzy.showToast('Added to your order', 'success');
        } else {
          saveCart();
          goToOrderPage();
        }
      });

      document.getElementById('close-offer-modal')?.addEventListener('click', closeOfferModal);
      offerModal.addEventListener('click', (e) => {
        if (e.target === offerModal) closeOfferModal();
      });
    }

    // Special Offers Filter & Sort Pills (/special-offers/)
    const offersGrid = document.getElementById('special-offers-grid');
    const offerFilterBtns = document.querySelectorAll('[data-offer-filter]');
    if (offersGrid && offerFilterBtns.length) {
      const initialOfferCards = Array.from(offersGrid.querySelectorAll('.offer-card'));
      offerFilterBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const mode = btn.dataset.offerFilter || 'all';
          offerFilterBtns.forEach((b) => {
            const active = b === btn;
            b.classList.toggle('is-active', active);
            b.setAttribute('aria-pressed', active ? 'true' : 'false');
          });
          let ordered = initialOfferCards.slice();
          if (mode === 'price_asc') {
            ordered.sort((a, b) => Number(a.dataset.offerPrice || 0) - Number(b.dataset.offerPrice || 0));
          } else if (mode === 'discount') {
            ordered.sort((a, b) => Number(b.dataset.offerDiscount || 0) - Number(a.dataset.offerDiscount || 0));
          }
          ordered.forEach((card) => {
            const stockRaw = card.dataset.offerStock;
            const outOfStock = stockRaw !== '' && Number(stockRaw) === 0;
            card.style.display = mode === 'in_stock' && outOfStock ? 'none' : '';
            offersGrid.appendChild(card);
          });
        });
      });
    }

    updateSummary();
  }

  window.Daizzy = window.Daizzy || {};
  window.Daizzy.initOrderPage = initOrderPage;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initOrderPage, { once: true });
  } else {
    initOrderPage();
  }
})();
