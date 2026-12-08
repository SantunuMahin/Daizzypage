/* Combo Selection & Order Checkout Interactions */
(function () {
  const selections = new Map();

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }

  function updateSummary() {
    const listEl = document.getElementById('selected-items-list');
    const totalEl = document.getElementById('order-total-display');
    const mobileBar = document.getElementById('mobile-checkout-bar');
    const mobileCount = document.getElementById('mobile-bar-count');
    const mobileTotal = document.getElementById('mobile-bar-total');
    let total = 0;
    let totalQty = 0;
    const rows = [];

    document.querySelectorAll('.combo-card').forEach((card) => {
      const id = Number(card.dataset.comboId);
      const name = card.dataset.comboName;
      const price = Number(card.dataset.comboPrice);
      const qty = selections.get(id) || 0;

      const qtyDisplay = card.querySelector('[data-qty-display]');
      if (qtyDisplay) qtyDisplay.textContent = String(qty);
      card.classList.toggle('is-selected', qty > 0);
      const selectBtn = card.querySelector('[data-select-combo]');
      if (selectBtn && !selectBtn.disabled) {
        selectBtn.textContent = qty > 0 ? 'Go to Checkout' : 'Select Combo';
      }

      if (qty > 0) {
        totalQty += qty;
        const lineTotal = price * qty;
        total += lineTotal;
        rows.push(
          `<div style="display:flex; justify-content:space-between; gap:8px;">
            <span>${escapeHtml(name)} <strong class="num">×${qty}</strong></span>
            <span class="num" style="font-weight:600;">৳${lineTotal.toLocaleString()}</span>
          </div>`
        );
      }
    });

    if (listEl) {
      listEl.innerHTML = rows.length
        ? rows.join('')
        : '<span class="muted">Select at least one combo to start your order.</span>';
    }
    if (totalEl) {
      totalEl.textContent = `৳${total.toLocaleString()}`;
    }
    if (mobileBar) {
      mobileBar.classList.toggle('is-visible', totalQty > 0);
      if (mobileCount) {
        mobileCount.textContent = `${totalQty} combo${totalQty === 1 ? '' : 's'} selected`;
      }
      if (mobileTotal) {
        mobileTotal.textContent = `৳${total.toLocaleString()}`;
      }
    }
  }

  function adjustCombo(card, delta) {
    const id = Number(card.dataset.comboId);
    const stockRaw = card.dataset.comboStock;
    const stock = stockRaw !== '' ? Number(stockRaw) : null;
    const current = selections.get(id) || 0;
    let next = Math.max(0, current + delta);
    if (stock !== null && next > stock) {
      next = stock;
      if (window.Daizzy) window.Daizzy.showToast(`Only ${stock} remaining for this combo.`, 'error');
    }
    if (next === 0) {
      selections.delete(id);
    } else {
      selections.set(id, next);
    }
    updateSummary();
  }

  document.addEventListener('DOMContentLoaded', () => {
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

      if (decBtn) decBtn.addEventListener('click', () => adjustCombo(card, -1));
      if (incBtn) incBtn.addEventListener('click', () => adjustCombo(card, 1));
      if (selectBtn) {
        selectBtn.addEventListener('click', () => {
          const id = Number(card.dataset.comboId);
          if ((selections.get(id) || 0) === 0) {
            adjustCombo(card, 1);
            if (window.Daizzy) window.Daizzy.showToast('Combo added to your order', 'success');
          } else {
            document.getElementById('customer_name')?.focus();
          }
        });
      }
    });

    const form = document.getElementById('order-form');
    const errorBox = document.getElementById('order-error-box');
    const submitBtn = document.getElementById('place-order-btn');
    const modal = document.getElementById('order-success-modal');

    function closeModal() {
      if (modal) modal.classList.remove('is-open');
    }
    document.getElementById('close-success-modal')?.addEventListener('click', closeModal);
    document.getElementById('modal-continue-btn')?.addEventListener('click', closeModal);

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
          // Ignore storage errors in restricted private browsers
        }
        noticeModal.classList.add('is-open');

        const timerLabel = document.getElementById('delivery-notice-timer');
        let remaining = 15;
        let closed = false;

        const dismissNotice = () => {
          if (closed) return;
          closed = true;
          clearInterval(countdownInterval);
          noticeModal.classList.add('is-closing');
          setTimeout(() => {
            noticeModal.classList.remove('is-open', 'is-closing');
            noticeModal.remove();
          }, 280);
        };

        const countdownInterval = setInterval(() => {
          remaining -= 1;
          if (remaining > 0 && timerLabel) {
            timerLabel.textContent = `আপনা-আপনি বন্ধ হবে (${remaining}s)`;
          }
          if (remaining <= 0) {
            dismissNotice();
          }
        }, 1000);

        setTimeout(dismissNotice, 15000);
        document.getElementById('close-delivery-notice')?.addEventListener('click', dismissNotice);
        noticeModal.addEventListener('click', (e) => {
          if (e.target === noticeModal) dismissNotice();
        });
      }
    }

    // Copy Daizzy advance payment receiver number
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

    // Simple Yes / No toggle for advance payment phone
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

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errorBox) {
          errorBox.style.display = 'none';
          errorBox.textContent = '';
        }

        const items = Array.from(selections.entries()).map(([combo_id, quantity]) => ({
          combo_id,
          quantity,
        }));

        if (!items.length) {
          if (errorBox) {
            errorBox.textContent = 'Please select at least one combo before placing your order.';
            errorBox.style.display = 'block';
          }
          return;
        }

        const payload = {
          customer_name: document.getElementById('customer_name').value.trim(),
          phone: document.getElementById('phone').value.trim(),
          full_address: document.getElementById('full_address').value.trim(),
          advance_payment_phone: document.getElementById('advance_payment_phone').value.trim(),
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

          selections.clear();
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

    updateSummary();
  });
})();
