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

  function initOrderActions() {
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

  function initComboManagement() {
    const form = document.getElementById('combo-form');
    const resetBtn = document.getElementById('combo-reset-btn');
    const heading = document.getElementById('combo-form-heading');
    const submitLabel = document.getElementById('combo-submit-label');

    function resetComboForm() {
      if (!form) return;
      form.reset();
      document.getElementById('combo-id').value = '';
      document.getElementById('combo-active').checked = true;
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
        document.getElementById('combo-price').value = btn.dataset.price || '';
        document.getElementById('combo-original').value = btn.dataset.original || '';
        document.getElementById('combo-stock').value = btn.dataset.stock || '';
        document.getElementById('combo-sort').value = btn.dataset.sort || '0';
        document.getElementById('combo-image-url').value = btn.dataset.imageUrl || '';
        document.getElementById('combo-active').checked = btn.dataset.active === '1';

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

  function initEventForm() {
    const form = document.getElementById('event-form');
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

  document.addEventListener('DOMContentLoaded', () => {
    initTabs();
    initOrderFilters();
    initManualOrderForm();
    initOrderActions();
    initComboManagement();
    initEventForm();
  });
})();
