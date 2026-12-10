/* Admin Portal Tab Navigation, Combo CRUD, Manual Orders & Event Management */
(function () {
  function initTabs() {
    const tabBtns = document.querySelectorAll('[data-admin-tab]');
    const panels = document.querySelectorAll('.admin-panel-section');
    const savedTab = sessionStorage.getItem('daizzy-admin-tab');

    function activate(tabId) {
      tabBtns.forEach((btn) => {
        const active = btn.dataset.adminTab === tabId;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      panels.forEach((panel) => {
        panel.classList.toggle('is-active', panel.id === tabId);
      });
      sessionStorage.setItem('daizzy-admin-tab', tabId);
    }

    tabBtns.forEach((btn) => {
      btn.addEventListener('click', () => activate(btn.dataset.adminTab));
    });

    if (savedTab && document.getElementById(savedTab)) {
      activate(savedTab);
    }
  }

  function initOrderFilters() {
    const filterBtns = document.querySelectorAll('[data-order-filter]');
    const rows = document.querySelectorAll('[data-order-row]');
    const searchInput = document.getElementById('admin-order-search');
    let activeStatus = 'all';

    function applyFilters() {
      const q = (searchInput?.value || '').trim().toLowerCase();
      rows.forEach((row) => {
        const statusMatch = activeStatus === 'all' || row.dataset.status === activeStatus;
        const textMatch = !q || row.textContent.toLowerCase().includes(q);
        row.style.display = statusMatch && textMatch ? '' : 'none';
      });
    }

    filterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeStatus = btn.dataset.orderFilter;
        filterBtns.forEach((b) => {
          b.classList.toggle('btn-primary', b === btn);
          b.classList.toggle('btn-glass', b !== btn);
        });
        applyFilters();
      });
    });

    searchInput?.addEventListener('input', applyFilters);
  }

  function initManualOrderForm() {
    const form = document.getElementById('manual-order-form');
    const comboSelect = document.getElementById('mo-combo');
    const qtyInput = document.getElementById('mo-qty');
    const amountInput = document.getElementById('mo-amount');

    function syncAmountFromCombo() {
      const opt = comboSelect?.selectedOptions?.[0];
      const price = Number(opt?.dataset?.price || 0);
      const qty = Math.max(1, Number(qtyInput?.value || 1));
      if (price > 0 && amountInput) {
        amountInput.value = String(price * qty);
      }
    }

    comboSelect?.addEventListener('change', syncAmountFromCombo);
    qtyInput?.addEventListener('input', syncAmountFromCombo);

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(form);
      const payload = Object.fromEntries(formData.entries());

      try {
        const res = await fetch('/admin/api/orders/manual/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': window.Daizzy.csrfToken(),
          },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to add manual order.');
        window.Daizzy.showToast(`Manual order ${data.order.order_code} added!`, 'success');
        setTimeout(() => window.location.reload(), 450);
      } catch (err) {
        window.Daizzy.showToast(err.message, 'error');
      }
    });
  }

  async function copySlipText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }

  function initOrderActions() {
    document.querySelectorAll('[data-copy-slip]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('tr');
        const address = row?.querySelector('[data-slip-address]')?.textContent?.trim() || '';
        const items = row?.querySelector('[data-slip-items]')?.textContent?.trim() || '';
        const slip = [
          `Order: ${btn.dataset.slipCode || ''}`,
          `Name: ${btn.dataset.slipName || ''}`,
          `Phone: ${btn.dataset.slipPhone || ''}`,
          `Zone: ${btn.dataset.slipZone || ''}`,
          `Address: ${address}`,
          `Items: ${items}`,
          btn.dataset.slipAdv ? `Advance Phone: ${btn.dataset.slipAdv}` : null,
          `Total: ৳${btn.dataset.slipTotal || '0'} (Delivery: ৳${btn.dataset.slipDelivery || '0'})`,
        ]
          .filter(Boolean)
          .join('\n');
        try {
          await copySlipText(slip);
          window.Daizzy.showToast(`Copied parcel slip for ${btn.dataset.slipCode}`, 'success');
        } catch (_) {
          window.Daizzy.showToast('Could not copy slip automatically.', 'error');
        }
      });
    });

    document.querySelectorAll('[data-order-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const orderId = btn.dataset.orderId;
        const action = btn.dataset.orderAction;
        if (action === 'delete' && !window.confirm('Delete this order permanently?')) return;

        try {
          const res = await fetch(`/admin/api/orders/${orderId}/status/`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRFToken': window.Daizzy.csrfToken(),
            },
            body: JSON.stringify({ action }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to update order.');
          window.Daizzy.showToast('Order updated', 'success');
          setTimeout(() => window.location.reload(), 350);
        } catch (err) {
          window.Daizzy.showToast(err.message, 'error');
        }
      });
    });
  }

  function normalizeImageUrl(raw) {
    let url = (raw || '').trim();
    if (!url) return '';
    if (url.startsWith('/')) return url;
    if (!/^https?:\/\//i.test(url)) {
      if (url.startsWith('//')) {
        url = `https:${url}`;
      } else if (url.split('/')[0].includes('.')) {
        url = `https://${url}`;
      }
    }
    const driveMatch =
      url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/) ||
      url.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]+)/) ||
      url.match(/drive\.google\.com\/thumbnail\?[^#]*\bid=([A-Za-z0-9_-]+)/);
    if (driveMatch) {
      return `https://drive.google.com/thumbnail?id=${driveMatch[1]}&sz=w1200`;
    }
    if (url.includes('dropbox.com/')) {
      if (url.includes('dl=0')) url = url.replace('dl=0', 'raw=1');
      else if (url.includes('dl=1')) url = url.replace('dl=1', 'raw=1');
      else if (!url.includes('raw=1')) url += `${url.includes('?') ? '&' : '?'}raw=1`;
    }
    return url;
  }

  function bindImagePreview(fileInputId, urlInputId, wrapId, imgId, statusId) {
    const fileEl = document.getElementById(fileInputId);
    const urlEl = document.getElementById(urlInputId);
    const wrapEl = document.getElementById(wrapId);
    const imgEl = document.getElementById(imgId);
    const statusEl = document.getElementById(statusId);
    if (!imgEl || !wrapEl) return () => {};

    let objectUrl = null;
    function showUrl(src, label) {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
      const normalized = normalizeImageUrl(src);
      if (!normalized) {
        wrapEl.style.display = 'none';
        imgEl.removeAttribute('src');
        if (statusEl) statusEl.textContent = '';
        return;
      }
      wrapEl.style.display = 'flex';
      if (statusEl) statusEl.textContent = 'Checking preview...';
      imgEl.onload = () => {
        if (statusEl) statusEl.textContent = label || 'Image loaded cleanly';
      };
      imgEl.onerror = () => {
        if (statusEl) statusEl.textContent = 'Could not load URL preview — check public access or use a direct image link';
      };
      imgEl.src = normalized;
    }

    urlEl?.addEventListener('input', () => {
      if (urlEl.value.trim() && fileEl) fileEl.value = '';
      showUrl(urlEl.value, 'Image URL ready');
    });

    fileEl?.addEventListener('change', () => {
      const file = fileEl.files?.[0];
      if (!file) return;
      if (urlEl) urlEl.value = '';
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = URL.createObjectURL(file);
      wrapEl.style.display = 'flex';
      imgEl.onload = () => {
        if (statusEl) statusEl.textContent = `Selected file: ${file.name}`;
      };
      imgEl.onerror = () => {
        if (statusEl) statusEl.textContent = 'Could not preview selected file';
      };
      imgEl.src = objectUrl;
    });

    return showUrl;
  }

  function initComboManagement() {
    const form = document.getElementById('combo-form');
    const resetBtn = document.getElementById('combo-reset-btn');
    const heading = document.getElementById('combo-form-heading');
    const submitLabel = document.getElementById('combo-submit-label');
    const showComboPreview = bindImagePreview(
      'combo-image-file',
      'combo-image-url',
      'combo-image-preview-wrap',
      'combo-image-preview',
      'combo-image-preview-status'
    );

    function resetComboForm() {
      if (!form) return;
      form.reset();
      document.getElementById('combo-id').value = '';
      document.getElementById('combo-active').checked = true;
      showComboPreview('');
      if (heading) heading.textContent = 'Add New Combo Product';
      if (submitLabel) submitLabel.textContent = 'Save Combo Product';
      if (resetBtn) resetBtn.style.display = 'none';
    }

    resetBtn?.addEventListener('click', resetComboForm);

    document.querySelectorAll('[data-edit-combo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('combo-id').value = btn.dataset.id || '';
        document.getElementById('combo-name').value = btn.dataset.name || '';
        document.getElementById('combo-badge').value = btn.dataset.badge || '';
        document.getElementById('combo-items').value = btn.dataset.items || '';
        const optEl = document.getElementById('combo-custom-options');
        if (optEl) optEl.value = btn.dataset.customOptions || '';
        document.getElementById('combo-price').value = btn.dataset.price || '';
        document.getElementById('combo-original').value = btn.dataset.original || '';
        document.getElementById('combo-stock').value = btn.dataset.stock || '';
        document.getElementById('combo-sort').value = btn.dataset.sort || '0';
        const fileEl = document.getElementById('combo-image-file');
        if (fileEl) fileEl.value = '';
        document.getElementById('combo-image-url').value = btn.dataset.imageUrl || '';
        const extraImgEl = document.getElementById('combo-extra-image-urls');
        if (extraImgEl) extraImgEl.value = btn.dataset.extraImageUrls || '';
        const videoEl = document.getElementById('combo-video-url');
        if (videoEl) videoEl.value = btn.dataset.videoUrl || '';
        document.getElementById('combo-active').checked = btn.dataset.active === '1';
        showComboPreview(btn.dataset.imageUrl || '', 'Current combo URL');

        if (heading) heading.textContent = `Editing: ${btn.dataset.name}`;
        if (submitLabel) submitLabel.textContent = 'Update Combo Product';
        if (resetBtn) resetBtn.style.display = 'inline-flex';
        form?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(form);
      formData.set('is_active', document.getElementById('combo-active').checked ? '1' : '0');

      try {
        const res = await fetch('/admin/api/combos/', {
          method: 'POST',
          headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          body: formData,
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save combo.');
        window.Daizzy.showToast(`Saved combo "${data.combo.name}"`, 'success');
        setTimeout(() => window.location.reload(), 450);
      } catch (err) {
        window.Daizzy.showToast(err.message, 'error');
      }
    });

    document.querySelectorAll('[data-toggle-combo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.toggleCombo;
        try {
          const res = await fetch(`/admin/api/combos/${id}/toggle/`, {
            method: 'POST',
            headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Toggle failed.');
          window.Daizzy.showToast('Combo visibility updated', 'success');
          setTimeout(() => window.location.reload(), 350);
        } catch (err) {
          window.Daizzy.showToast(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('[data-delete-combo]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.deleteCombo;
        if (!window.confirm('Delete this combo product? Existing order history will keep item snapshots.')) return;
        try {
          const res = await fetch(`/admin/api/combos/${id}/delete/`, {
            method: 'POST',
            headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Delete failed.');
          window.Daizzy.showToast('Combo deleted', 'success');
          setTimeout(() => window.location.reload(), 350);
        } catch (err) {
          window.Daizzy.showToast(err.message, 'error');
        }
      });
    });
  }

  function initSpecialOfferManagement() {
    const form = document.getElementById('offer-form');
    const resetBtn = document.getElementById('offer-reset-btn');
    const heading = document.getElementById('offer-form-heading');
    const submitLabel = document.getElementById('offer-submit-label');
    const showOfferPreview = bindImagePreview(
      'offer-image-file',
      'offer-image-url',
      'offer-image-preview-wrap',
      'offer-image-preview',
      'offer-image-preview-status'
    );

    function resetOfferForm() {
      if (!form) return;
      form.reset();
      document.getElementById('offer-id').value = '';
      heading.textContent = 'Add Special Offer Product';
      submitLabel.textContent = 'Save Special Offer';
      resetBtn.style.display = 'none';
      showOfferPreview('', '');
    }

    resetBtn?.addEventListener('click', resetOfferForm);

    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(form);
      formData.set('is_active', document.getElementById('offer-active').checked ? '1' : '0');

      try {
        const res = await fetch('/admin/api/special-offers/', {
          method: 'POST',
          headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          body: formData,
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not save special offer.');
        window.Daizzy.showToast('Special offer saved!', 'success');
        setTimeout(() => window.location.reload(), 400);
      } catch (err) {
        window.Daizzy.showToast(err.message, 'error');
      }
    });

    document.querySelectorAll('[data-edit-offer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById('offer-id').value = btn.dataset.editOffer;
        document.getElementById('offer-title').value = btn.dataset.title || '';
        document.getElementById('offer-badge').value = btn.dataset.badge || '';
        document.getElementById('offer-description').value = btn.dataset.description || '';
        document.getElementById('offer-price').value = btn.dataset.price || '';
        document.getElementById('offer-original').value = btn.dataset.original || '';
        document.getElementById('offer-stock').value = btn.dataset.stock || '';
        document.getElementById('offer-sort').value = btn.dataset.sort || '0';
        document.getElementById('offer-image-url').value = btn.dataset.imageUrl || '';
        const extraOfferImgEl = document.getElementById('offer-extra-image-urls');
        if (extraOfferImgEl) extraOfferImgEl.value = btn.dataset.extraImageUrls || '';
        document.getElementById('offer-video-url').value = btn.dataset.videoUrl || '';
        document.getElementById('offer-active').checked = btn.dataset.active === '1';
        heading.textContent = `Editing: ${btn.dataset.title}`;
        submitLabel.textContent = 'Update Special Offer';
        resetBtn.style.display = 'inline-flex';
        showOfferPreview(btn.dataset.imageUrl || '', 'Current special offer image');
        form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    });

    document.querySelectorAll('[data-toggle-offer]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.toggleOffer;
        try {
          const res = await fetch(`/admin/api/special-offers/${id}/toggle/`, {
            method: 'POST',
            headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Toggle failed.');
          window.Daizzy.showToast('Special offer visibility updated', 'success');
          setTimeout(() => window.location.reload(), 350);
        } catch (err) {
          window.Daizzy.showToast(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('[data-delete-offer]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.deleteOffer;
        if (!window.confirm('Delete this special offer product?')) return;
        try {
          const res = await fetch(`/admin/api/special-offers/${id}/delete/`, {
            method: 'POST',
            headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Delete failed.');
          window.Daizzy.showToast('Special offer deleted', 'success');
          setTimeout(() => window.location.reload(), 350);
        } catch (err) {
          window.Daizzy.showToast(err.message, 'error');
        }
      });
    });
  }

  function initEventForm() {
    const form = document.getElementById('event-form');
    bindImagePreview(
      'ev-poster-file',
      'ev-poster-url',
      'ev-poster-preview-wrap',
      'ev-poster-preview',
      'ev-poster-preview-status'
    );
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const formData = new FormData(form);
      const maskBox = form.querySelector('input[name="mask_phone_publicly"]');
      const pendingBox = form.querySelector('input[name="count_pending_orders"]');
      formData.set('mask_phone_publicly', maskBox?.checked ? '1' : '0');
      formData.set('count_pending_orders', pendingBox?.checked ? '1' : '0');

      try {
        const res = await fetch('/admin/api/event/', {
          method: 'POST',
          headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          body: formData,
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not update event settings.');
        window.Daizzy.showToast('Event settings saved!', 'success');
        setTimeout(() => window.location.reload(), 450);
      } catch (err) {
        window.Daizzy.showToast(err.message, 'error');
      }
    });
  }

  function initVisitorFilters() {
    const searchInput = document.getElementById('admin-visitor-search');
    const deviceButtons = document.querySelectorAll('[data-visitor-device]');
    const clearBtn = document.getElementById('clear-visitors-btn');
    let activeDevice = 'all';

    function applyVisitorFilter() {
      const q = (searchInput?.value || '').trim().toLowerCase();
      document.querySelectorAll('[data-visitor-row]').forEach((row) => {
        const device = row.dataset.device || '';
        const text = row.textContent.toLowerCase();
        const matchesDevice = activeDevice === 'all' || device === activeDevice;
        const matchesText = !q || text.includes(q);
        row.style.display = matchesDevice && matchesText ? '' : 'none';
      });
    }

    deviceButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeDevice = btn.dataset.visitorDevice || 'all';
        deviceButtons.forEach((b) => {
          b.classList.toggle('btn-primary', b === btn);
          b.classList.toggle('btn-glass', b !== btn);
        });
        applyVisitorFilter();
      });
    });

    searchInput?.addEventListener('input', applyVisitorFilter);

    clearBtn?.addEventListener('click', async () => {
      if (!window.confirm('Clear all tracked visitor IP logs?')) return;
      try {
        const res = await fetch('/admin/api/visitors/clear/', {
          method: 'POST',
          headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not clear visitor logs.');
        window.Daizzy.showToast('Visitor logs cleared', 'success');
        setTimeout(() => window.location.reload(), 350);
      } catch (err) {
        window.Daizzy.showToast(err.message, 'error');
      }
    });
  }

  function initQuickStockAdjust() {
    document.querySelectorAll('[data-stock-adjust]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const kind = btn.dataset.stockKind;
        const itemId = Number(btn.dataset.stockId);
        const delta = Number(btn.dataset.stockDelta || 0);
        btn.disabled = true;
        try {
          const res = await fetch('/admin/api/stock/', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRFToken': window.Daizzy.csrfToken(),
            },
            body: JSON.stringify({ kind, item_id: itemId, delta }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Could not update stock.');
          const label = document.querySelector(`[data-stock-label="${kind}-${itemId}"]`);
          if (label) {
            label.textContent = `Stock: ${data.stock !== null ? data.stock : '∞'}`;
          }
          const editBtn =
            document.querySelector(`[data-edit-combo][data-id="${itemId}"]`) ||
            document.querySelector(`[data-edit-offer="${itemId}"]`);
          if (editBtn) {
            editBtn.dataset.stock = data.stock !== null ? String(data.stock) : '';
          }
          window.Daizzy.showToast(`Stock updated (${data.stock})`, 'success');
        } catch (err) {
          window.Daizzy.showToast(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  function initReviewModeration() {
    document.querySelectorAll('[data-toggle-review]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.dataset.toggleReview;
        btn.disabled = true;
        try {
          const res = await fetch(`/admin/api/reviews/${id}/toggle/`, {
            method: 'POST',
            headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Could not update review.');
          const pill = document.querySelector(`[data-review-status-pill="${id}"]`);
          if (pill) {
            pill.textContent = data.is_approved ? 'Visible' : 'Hidden';
            pill.classList.toggle('pill-success', Boolean(data.is_approved));
            pill.classList.toggle('pill-warning', !data.is_approved);
          }
          btn.textContent = data.is_approved ? 'Hide' : 'Approve';
          window.Daizzy.showToast(data.is_approved ? 'Review approved' : 'Review hidden', 'success');
        } catch (err) {
          window.Daizzy.showToast(err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    document.querySelectorAll('[data-delete-review]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm('Delete this event review permanently?')) return;
        const id = btn.dataset.deleteReview;
        btn.disabled = true;
        try {
          const res = await fetch(`/admin/api/reviews/${id}/delete/`, {
            method: 'POST',
            headers: { 'X-CSRFToken': window.Daizzy.csrfToken() },
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Could not delete review.');
          document.querySelector(`[data-admin-review-row="${id}"]`)?.remove();
          window.Daizzy.showToast('Review deleted', 'success');
        } catch (err) {
          window.Daizzy.showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });
    document.getElementById('insert-clean-ann-btn')?.addEventListener('click', () => {
      const ta = document.getElementById('ev-bn');
      if (!ta) return;
      ta.value = [
        '🎉 বছরের শেষটা হোক Daizzy-এর সঙ্গে আনন্দ ও চমকে ভরপুর! 🎉',
        '',
        'এবার থাকছে অর্ডারের ভিত্তিতে আকর্ষণীয় সব গ্র্যান্ড ও স্পেশাল সারপ্রাইজ পুরস্কার!',
        '',
        '🏆 1st Prize (Grand Prize): টপ ১ম বিজয়ীর জন্য থাকছে দারুণ এক গ্র্যান্ড সারপ্রাইজ গিফট!',
        '🥈 2nd Prize (Special Prize): টপ ২য় বিজয়ীর জন্য থাকছে আকর্ষণীয় স্পেশাল গিফট!',
        '🥉 3rd Prize (Surprise Prize): থাকছে আরও একটি চমৎকার ও আকর্ষণীয় সারপ্রাইজ গিফট!',
        '',
        '✨ যত বেশি অর্ডার, পুরস্কার জেতার তত বেশি সুযোগ!',
      ].join('\n');
      window.Daizzy.showToast('Mystery prize announcement template inserted — click Save Event Settings to publish.', 'info');
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initOrderFilters();
    initManualOrderForm();
    initOrderActions();
    initQuickStockAdjust();
    initComboManagement();
    initSpecialOfferManagement();
    initVisitorFilters();
    initEventForm();
    initReviewModeration();
  });
})();
