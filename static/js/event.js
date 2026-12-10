/* Event Countdown, Winner Confetti & Live FLIP Leaderboard */
(function () {
  function initCountdown() {
    const wrapper = document.getElementById('countdown-wrapper');
    if (!wrapper) return;
    const deadlineIso = wrapper.dataset.deadline;
    const status = wrapper.dataset.status;
    const grid = document.getElementById('countdown-grid');
    const endedBox = document.getElementById('countdown-ended');

    const dEl = document.getElementById('cd-days');
    const hEl = document.getElementById('cd-hours');
    const mEl = document.getElementById('cd-mins');
    const sEl = document.getElementById('cd-secs');

    if (status !== 'active') {
      if (grid) grid.style.display = 'none';
      if (endedBox) endedBox.style.display = 'block';
      return;
    }

    const targetTime = new Date(deadlineIso).getTime();
    if (!Number.isFinite(targetTime)) return;

    function tick() {
      const diff = targetTime - Date.now();
      if (diff <= 0) {
        if (grid) grid.style.display = 'none';
        if (endedBox) endedBox.style.display = 'block';
        return;
      }
      const totalSeconds = Math.floor(diff / 1000);
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const mins = Math.floor((totalSeconds % 3600) / 60);
      const secs = totalSeconds % 60;

      dEl.textContent = String(days).padStart(2, '0');
      hEl.textContent = String(hours).padStart(2, '0');
      mEl.textContent = String(mins).padStart(2, '0');
      const secText = String(secs).padStart(2, '0');
      if (sEl.textContent !== secText) {
        sEl.textContent = secText;
        const secTile = sEl.closest('.countdown-tile');
        if (secTile && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          secTile.classList.remove('is-ticking');
          void secTile.offsetWidth;
          secTile.classList.add('is-ticking');
        }
      }

      const urgent = totalSeconds <= 60;
      grid.querySelectorAll('.countdown-tile').forEach((tile) => {
        tile.classList.toggle('is-urgent', urgent);
      });
    }

    tick();
    setInterval(tick, 1000);
  }

  function initCountUpStats() {
    const els = Array.from(document.querySelectorAll('[data-countup]'));
    if (!els.length) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    function animateEl(el) {
      if (el.dataset.counted === '1') return;
      el.dataset.counted = '1';
      const target = Math.max(0, Number(el.dataset.countup || 0));
      if (!target) {
        el.textContent = '0';
        return;
      }
      const duration = 680;
      const start = performance.now();
      function step(now) {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        el.textContent = String(Math.round(target * eased));
        if (t < 1) requestAnimationFrame(step);
        else el.textContent = String(target);
      }
      requestAnimationFrame(step);
    }

    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              animateEl(entry.target);
              obs.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.25 }
      );
      els.forEach((el) => obs.observe(el));
    } else {
      els.forEach(animateEl);
    }
  }

  function maybeCelebrateWinners() {
    const wrapper = document.getElementById('countdown-wrapper');
    if (!wrapper || wrapper.dataset.status !== 'winners_announced') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (sessionStorage.getItem('daizzy-confetti-shown')) return;
    if (typeof window.confetti === 'function') {
      sessionStorage.setItem('daizzy-confetti-shown', '1');
      window.confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#B8BEDD', '#D6CCC2', '#C9A24B', '#EBD9CF'],
      });
    }
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }

  function buildRankShareUrl(customerName) {
    const base = `${window.location.origin}/`;
    if (customerName) {
      return `${base}?rank=${encodeURIComponent(customerName)}#leaderboard`;
    }
    return `${base}#leaderboard`;
  }

  async function copyTextFallback(text) {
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

  async function shareLiveRanking(customerName = '') {
    const url = buildRankShareUrl(customerName);
    const title = customerName
      ? `${customerName} — Daizzy.online Live Giveaway Rank`
      : 'Daizzy.online — Live Giveaway Ranking';
    const text = customerName
      ? `Check ${customerName}'s live rank on the Daizzy.online Year-End Grand Giveaway 2026!`
      : 'Check the live customer rank leaderboard for Daizzy.online Year-End Grand Giveaway 2026!';

    if (navigator.share) {
      try {
        await navigator.share({ title, text, url });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    try {
      await copyTextFallback(url);
      if (window.Daizzy) {
        window.Daizzy.showToast(
          customerName ? `Copied ${customerName}'s live rank link!` : 'Live ranking link copied!',
          'success'
        );
      }
    } catch (_) {
      if (window.Daizzy) {
        window.Daizzy.showToast('Could not copy link. Copy the page URL from your browser.', 'error');
      }
    }
  }

  function renderPodium(podium) {
    const container = document.getElementById('podium-container');
    if (!container) return;
    if (!podium || !podium.length) {
      container.innerHTML = '';
      return;
    }

    const cardsHtml = podium.map((entry) => {
      const iconHtml =
        entry.rank === 1
          ? '<i data-lucide="crown" width="15" height="15"></i>'
          : `#${entry.rank}`;
      const tierLabel =
        entry.rank === 1 ? '1st • Champion' : entry.rank === 2 ? '2nd • Runner-Up' : '3rd • Finalist';
      const pedestalLabel =
        entry.rank === 1 ? '1st Prize Contender' : entry.rank === 2 ? '2nd Prize Contender' : '3rd Prize Contender';
      const pillClass = entry.rank === 1 ? 'pill-gold' : '';
      const plural = entry.order_count === 1 ? 'order' : 'orders';
      return `
        <div class="podium-slot-${entry.rank}">
          <article class="glass-2 podium-card is-rank-${entry.rank}">
            <div class="podium-top-bar">
              <span class="pill-tag ${pillClass}">${tierLabel}</span>
              <button
                type="button"
                class="share-icon-mini"
                data-share-rank
                data-share-name="${escapeHtml(entry.name)}"
                aria-label="Share ${escapeHtml(entry.name)}'s rank link"
                title="Share ${escapeHtml(entry.name)}'s live rank"
              >
                <i data-lucide="share-2" width="15" height="15"></i>
              </button>
            </div>
            <div class="podium-avatar-wrap">
              <div class="podium-avatar">${escapeHtml(entry.initials)}</div>
              <span class="podium-medal-badge medal-${escapeHtml(entry.medal)}">${iconHtml}</span>
            </div>
            <div class="podium-name">${escapeHtml(entry.name)}</div>
            <div class="muted num" style="font-size:0.84rem;">${escapeHtml(entry.phone)}</div>
            <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:8px; margin-top:2px;">
              <span class="pill-tag pill-lavender num">${entry.order_count} ${plural}</span>
              <span class="pill-tag num">৳${Number(entry.total_spent).toLocaleString()}</span>
            </div>
            <div class="podium-pedestal">${pedestalLabel}</div>
          </article>
        </div>
      `;
    });

    if (podium.length === 1) {
      cardsHtml.push(`
        <div class="podium-slot-2">
          <article class="glass-2 podium-card is-open-slot">
            <span class="pill-tag">2nd Place Open</span>
            <div class="podium-name" style="font-size:1.05rem;">Claim #2 Spot</div>
            <p class="muted" style="margin:0; font-size:0.82rem;">Order a combo to take the 2nd prize seat.</p>
            <a href="/order/" class="btn btn-glass btn-sm">Order Now</a>
          </article>
        </div>
      `);
    }
    if (podium.length === 1 || podium.length === 2) {
      cardsHtml.push(`
        <div class="podium-slot-3">
          <article class="glass-2 podium-card is-open-slot">
            <span class="pill-tag">3rd Place Open</span>
            <div class="podium-name" style="font-size:1.05rem;">Claim #3 Spot</div>
            <p class="muted" style="margin:0; font-size:0.82rem;">Order a combo to enter the Top 3 podium.</p>
            <a href="/order/" class="btn btn-glass btn-sm">Order Now</a>
          </article>
        </div>
      `);
    }

    container.innerHTML = cardsHtml.join('');
    if (window.lucide) window.lucide.createIcons();
  }

  function updateSearchBanner(rows) {
    const banner = document.getElementById('my-rank-banner');
    if (!banner) return;
    if (!currentQuery || !rows.length) {
      banner.style.display = 'none';
      banner.innerHTML = '';
      return;
    }
    const topMatch = rows[0];
    const plural = topMatch.order_count === 1 ? 'order' : 'orders';
    banner.style.display = 'flex';
    banner.innerHTML = `
      <div>
        <strong>Match found:</strong> ${escapeHtml(topMatch.name)} (${escapeHtml(topMatch.phone)}) is currently
        <span class="pill-tag pill-lavender num">Rank #${topMatch.rank}</span>
      </div>
      <div class="num" style="font-weight:700;">${topMatch.order_count} ${plural} • ৳${Number(topMatch.total_spent).toLocaleString()}</div>
    `;
  }

  function renderRankList(rows) {
    const list = document.getElementById('rank-list');
    const countLabel = document.getElementById('rank-count-label');
    if (!list) return;

    updateSearchBanner(rows);

    const prevRects = new Map();
    list.querySelectorAll('[data-rank-key]').forEach((el) => {
      prevRects.set(el.dataset.rankKey, el.getBoundingClientRect().top);
    });

    if (countLabel) {
      const labelWord = rows.length === 1 ? 'customer' : 'customers';
      countLabel.textContent = `Showing ${rows.length} ${labelWord}`;
    }

    if (!rows.length) {
      list.innerHTML = `
        <div class="glass-1" style="padding:32px; text-align:center;">
          <p style="margin:0 0 14px; font-weight:500;">No matching customers found.</p>
          <a href="/order/" class="btn btn-accent">Order Combos</a>
        </div>
      `;
      return;
    }

    list.innerHTML = rows
      .map((row) => {
        const key = `${row.name}-${row.phone}`;
        const topClass = row.rank <= 3 ? `is-top-${row.rank}` : '';
        const plural = row.order_count === 1 ? 'order' : 'orders';
        return `
          <div class="rank-row ${topClass}" data-rank-key="${escapeHtml(key)}">
            <span class="rank-chip ${escapeHtml(row.medal)}">#${row.rank}</span>
            <span class="avatar-circle">${escapeHtml(row.initials)}</span>
            <div class="rank-meta">
              <div class="rank-name">${escapeHtml(row.name)}</div>
              <div class="rank-phone">${escapeHtml(row.phone)}</div>
            </div>
            <div class="rank-stats">
              <div class="rank-orders num">${row.order_count} ${plural}</div>
              <div class="muted num" style="font-size:0.8rem;">৳${Number(row.total_spent).toLocaleString()}</div>
            </div>
            <button
              type="button"
              class="share-icon-mini"
              data-share-rank
              data-share-name="${escapeHtml(row.name)}"
              aria-label="Share ${escapeHtml(row.name)}'s rank link"
              title="Share link to ${escapeHtml(row.name)}'s rank"
            >
              <i data-lucide="share-2" width="15" height="15"></i>
            </button>
          </div>
        `;
      })
      .join('');

    if (window.lucide) window.lucide.createIcons();

    // FLIP reorder animation
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      list.querySelectorAll('[data-rank-key]').forEach((el) => {
        const oldTop = prevRects.get(el.dataset.rankKey);
        if (oldTop === undefined) return;
        const deltaY = oldTop - el.getBoundingClientRect().top;
        if (Math.abs(deltaY) > 1) {
          el.style.transform = `translateY(${deltaY}px)`;
          el.style.transition = 'none';
          requestAnimationFrame(() => {
            el.style.transition = 'transform 450ms cubic-bezier(0.22, 1, 0.36, 1)';
            el.style.transform = '';
          });
        }
      });
    }
  }

  let currentQuery = '';
  async function fetchLeaderboard(showFeedback = false) {
    try {
      const url = `/api/leaderboard/?q=${encodeURIComponent(currentQuery)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return;
      const data = await res.json();
      if (!data.ok) return;

      const cEl = document.getElementById('stat-customers');
      const oEl = document.getElementById('stat-orders');
      const tEl = document.getElementById('stat-top');
      if (cEl) cEl.textContent = Number(data.total_customers || 0).toLocaleString();
      if (oEl) oEl.textContent = Number(data.total_orders || 0).toLocaleString();
      if (tEl) tEl.textContent = Number(data.top_orders || 0).toLocaleString();

      renderPodium(data.podium || []);
      renderRankList(data.rows || []);
      if (showFeedback && window.Daizzy) {
        window.Daizzy.showToast('Leaderboard updated', 'success');
      }
    } catch (_) {
      // Silently ignore transient network hiccups during polling
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initCountdown();
    maybeCelebrateWinners();

    const searchInput = document.getElementById('rank-search');
    let debounceTimer = null;
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        currentQuery = e.target.value.trim();
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => fetchLeaderboard(false), 220);
      });
    }

    const refreshBtn = document.getElementById('refresh-rank-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => fetchLeaderboard(true));
    }

    document.getElementById('share-rank-btn')?.addEventListener('click', () => {
      shareLiveRanking('');
    });
    document.getElementById('share-leaderboard-header-btn')?.addEventListener('click', () => {
      shareLiveRanking('');
    });

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-share-rank]');
      if (!btn) return;
      shareLiveRanking(btn.dataset.shareName || '');
    });

    // Deep-link to live ranking when opened via /#leaderboard or /?rank=...#leaderboard
    const params = new URLSearchParams(window.location.search);
    const rankQuery = (params.get('rank') || '').trim();
    const leaderboardSection = document.getElementById('leaderboard');
    if (rankQuery && searchInput) {
      searchInput.value = rankQuery;
      currentQuery = rankQuery;
      fetchLeaderboard(false);
    }
    if (leaderboardSection && (window.location.hash === '#leaderboard' || rankQuery)) {
      setTimeout(() => {
        leaderboardSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }

    const annCard = document.getElementById('announcement-card');
    const annBtn = document.getElementById('announcement-toggle-btn');
    if (annCard && annBtn) {
      annBtn.addEventListener('click', () => {
        const expanded = annCard.classList.toggle('is-expanded');
        annBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        const label = annBtn.querySelector('[data-ann-label]');
        if (label) {
          label.textContent = expanded ? 'Show less' : 'Read full details';
        }
      });
    }

    setInterval(() => {
      if (!document.hidden) {
        fetchLeaderboard(false);
      }
    }, 15000);

    initCountUpStats();
  });
})();
