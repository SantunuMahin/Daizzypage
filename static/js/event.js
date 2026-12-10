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

    let countdownTimer = null;

    function tick() {
      const diff = targetTime - Date.now();
      if (diff <= 0) {
        if (grid) grid.style.display = 'none';
        if (endedBox) endedBox.style.display = 'block';
        if (countdownTimer) {
          clearInterval(countdownTimer);
          countdownTimer = null;
        }
        return;
      }
      if (grid) grid.style.display = '';
      if (endedBox) endedBox.style.display = 'none';

      const totalSeconds = Math.floor(diff / 1000);
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const mins = Math.floor((totalSeconds % 3600) / 60);
      const secs = totalSeconds % 60;

      if (dEl) dEl.textContent = String(days).padStart(2, '0');
      if (hEl) hEl.textContent = String(hours).padStart(2, '0');
      if (mEl) mEl.textContent = String(mins).padStart(2, '0');
      const secText = String(secs).padStart(2, '0');
      if (sEl && sEl.textContent !== secText) {
        sEl.textContent = secText;
        const secTile = sEl.closest('.countdown-tile');
        if (secTile && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          secTile.classList.remove('is-ticking');
          void secTile.offsetWidth;
          secTile.classList.add('is-ticking');
        }
      }

      const urgent = totalSeconds <= 60;
      if (grid) {
        grid.querySelectorAll('.countdown-tile').forEach((tile) => {
          tile.classList.toggle('is-urgent', urgent);
        });
      }
    }

    tick();
    countdownTimer = setInterval(tick, 1000);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) tick();
    });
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
            <a href="/combo/" class="btn btn-glass btn-sm">Order Now</a>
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
            <a href="/combo/" class="btn btn-glass btn-sm">Order Now</a>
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
      list.innerHTML = currentQuery
        ? `
          <div class="glass-1" style="padding:32px; text-align:center;">
            <p style="margin:0 0 14px; font-weight:500;">No matching customers found for "${escapeHtml(currentQuery)}".</p>
            <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:10px;">
              <button type="button" class="btn btn-glass btn-sm" data-clear-search>Clear Search</button>
              <a href="/combo/" class="btn btn-accent btn-sm">Order Combos</a>
            </div>
          </div>
        `
        : `
          <div class="glass-1" style="padding:32px; text-align:center;">
            <p style="margin:0 0 14px; font-weight:500;">No qualifying orders yet. Place the first order to claim #1.</p>
            <a href="/combo/" class="btn btn-accent">Order Combos</a>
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
    const refreshBtn = document.getElementById('refresh-rank-btn');
    if (showFeedback && refreshBtn) {
      refreshBtn.classList.add('is-spinning');
      refreshBtn.disabled = true;
    }
    try {
      const url = `/api/leaderboard/?q=${encodeURIComponent(currentQuery)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) {
        if (showFeedback && window.Daizzy) {
          window.Daizzy.showToast('Could not refresh leaderboard right now.', 'error');
        }
        return;
      }
      const data = await res.json();
      if (!data.ok) return;

      const cEl = document.getElementById('stat-customers');
      const oEl = document.getElementById('stat-orders');
      const tEl = document.getElementById('stat-top');
      if (cEl) {
        cEl.dataset.liveUpdated = '1';
        cEl.textContent = Number(data.total_customers || 0).toLocaleString();
      }
      if (oEl) {
        oEl.dataset.liveUpdated = '1';
        oEl.textContent = Number(data.total_orders || 0).toLocaleString();
      }
      if (tEl) {
        tEl.dataset.liveUpdated = '1';
        tEl.textContent = Number(data.top_orders || 0).toLocaleString();
      }

      renderPodium(data.podium || []);
      renderRankList(data.rows || []);
      if (showFeedback && window.Daizzy) {
        window.Daizzy.showToast('Leaderboard updated', 'success');
      }
    } catch (_) {
      if (showFeedback && window.Daizzy) {
        window.Daizzy.showToast('Network error while refreshing leaderboard.', 'error');
      }
    } finally {
      if (refreshBtn) {
        refreshBtn.classList.remove('is-spinning');
        refreshBtn.disabled = false;
      }
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    initCountdown();
    maybeCelebrateWinners();

    const searchInput = document.getElementById('rank-search');
    const clearBtn = document.getElementById('rank-search-clear');
    let debounceTimer = null;

    function syncClearBtn() {
      if (!clearBtn || !searchInput) return;
      clearBtn.hidden = !searchInput.value.trim();
    }

    function resetSearch() {
      if (!searchInput) return;
      clearTimeout(debounceTimer);
      searchInput.value = '';
      currentQuery = '';
      syncClearBtn();
      fetchLeaderboard(false);
      searchInput.focus();
    }

    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        currentQuery = e.target.value.trim();
        syncClearBtn();
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => fetchLeaderboard(false), 220);
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', resetSearch);
    }

    const refreshBtn = document.getElementById('refresh-rank-btn');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => fetchLeaderboard(true));
    }

    document.getElementById('share-rank-btn')?.addEventListener('click', () => {
      shareLiveRanking('');
    });

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-clear-search]')) {
        resetSearch();
        return;
      }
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
      syncClearBtn();
      fetchLeaderboard(false);
    } else {
      syncClearBtn();
    }
    if (leaderboardSection && (window.location.hash === '#leaderboard' || rankQuery)) {
      setTimeout(() => {
        leaderboardSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }

    const annCard = document.getElementById('announcement-card');
    const annContent = document.getElementById('announcement-content');
    const annBtn = document.getElementById('announcement-toggle-btn');
    if (annCard && annContent && annBtn) {
      function syncAnnouncementOverflow() {
        if (annCard.classList.contains('is-expanded')) {
          annCard.classList.remove('is-fits');
          return;
        }
        const fits = annContent.scrollHeight <= annContent.clientHeight + 8;
        annCard.classList.toggle('is-fits', fits);
      }

      annBtn.addEventListener('click', () => {
        const expanded = annCard.classList.toggle('is-expanded');
        annBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
        const label = annBtn.querySelector('[data-ann-label]');
        if (label) {
          label.textContent = expanded ? 'Show less' : 'Read full details';
        }
      });

      syncAnnouncementOverflow();
      let annResizeTimer = null;
      window.addEventListener('resize', () => {
        clearTimeout(annResizeTimer);
        annResizeTimer = setTimeout(syncAnnouncementOverflow, 150);
      });
    }

    setInterval(() => {
      if (!document.hidden) {
        fetchLeaderboard(false);
      }
    }, 15000);

    // Event Love React & Customer Reviews
    function spawnHeartBurst(sourceEl) {
      if (!sourceEl || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const rect = sourceEl.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const icons = ['❤️', '💖', '💜', '❤️', '💕', '❤️', '✨'];
      icons.forEach((glyph, idx) => {
        const span = document.createElement('span');
        span.className = 'love-heart-particle';
        span.textContent = glyph;
        const spreadX = Math.round((idx - 3) * 14 + (Math.random() * 10 - 5));
        span.style.left = `${cx}px`;
        span.style.top = `${cy}px`;
        span.style.setProperty('--hx', `${spreadX}px`);
        document.body.appendChild(span);
        setTimeout(() => span.remove(), 820);
      });
    }

    function syncLoveUI(loved, count, animate = false, sourceEl = null) {
      document.querySelectorAll('[data-love-event]').forEach((btn) => {
        btn.classList.toggle('is-loved', Boolean(loved));
        btn.setAttribute('aria-pressed', loved ? 'true' : 'false');
        if (animate && loved) {
          btn.classList.remove('is-popping');
          void btn.offsetWidth;
          btn.classList.add('is-popping');
        }
      });
      const numVal = Number(count || 0);
      document.querySelectorAll('[data-love-count]').forEach((el) => {
        el.textContent = numVal.toLocaleString();
      });
      const milestoneText = document.getElementById('love-milestone-text');
      const milestoneBar = document.getElementById('love-progress-bar');
      if (milestoneText && milestoneBar) {
        const goal = ((Math.floor(numVal / 50)) + 1) * 50;
        const pct = Math.min(100, Math.round((numVal / goal) * 100));
        milestoneText.textContent = `${numVal.toLocaleString()} / ${goal.toLocaleString()} ❤️ Milestone`;
        milestoneBar.style.width = `${pct}%`;
      }
      if (animate && loved && sourceEl) {
        spawnHeartBurst(sourceEl);
      }
    }

    let lovePending = false;
    async function triggerLoveToggle(sourceEl, onlyIfUnloved = false) {
      if (lovePending) return;
      const alreadyLoved = Boolean(document.querySelector('[data-love-event].is-loved'));
      if (onlyIfUnloved && alreadyLoved) {
        if (sourceEl) spawnHeartBurst(sourceEl);
        return;
      }
      lovePending = true;
      try {
        const csrf = window.Daizzy ? window.Daizzy.csrfToken() : '';
        const res = await fetch('/api/event/love/', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRFToken': csrf,
          },
          body: '{}',
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Could not update reaction.');
        syncLoveUI(data.loved, data.love_count, true, sourceEl);
        if (window.Daizzy) {
          window.Daizzy.showToast(
            data.loved ? 'Thank you for loving this event! ❤️' : 'Love reaction removed.',
            data.loved ? 'success' : 'info'
          );
        }
      } catch (err) {
        if (window.Daizzy) window.Daizzy.showToast(err.message, 'error');
      } finally {
        lovePending = false;
      }
    }

    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-love-event]');
      if (!btn) return;
      triggerLoveToggle(btn, false);
    });

    const doubleTapPoster = document.querySelector('[data-love-doubletap]');
    if (doubleTapPoster) {
      const burstIcon = doubleTapPoster.querySelector('.poster-love-burst');
      const firePosterLove = () => {
        if (burstIcon) {
          burstIcon.classList.remove('is-bursting');
          void burstIcon.offsetWidth;
          burstIcon.classList.add('is-bursting');
        }
        triggerLoveToggle(doubleTapPoster, true);
      };
      doubleTapPoster.addEventListener('dblclick', (e) => {
        if (e.target.closest('a, button')) return;
        firePosterLove();
      });
      let lastTap = 0;
      doubleTapPoster.addEventListener('touchend', (e) => {
        if (e.target.closest('a, button')) return;
        const now = Date.now();
        if (now - lastTap < 320) {
          e.preventDefault();
          firePosterLove();
          lastTap = 0;
        } else {
          lastTap = now;
        }
      });
    }

    // Rotate anonymized social-proof activity ticker
    const tickerEl = document.getElementById('live-activity-text');
    if (tickerEl && tickerEl.dataset.feed) {
      const feedItems = tickerEl.dataset.feed.split('||').filter(Boolean);
      if (feedItems.length > 1) {
        let feedIdx = 0;
        setInterval(() => {
          if (document.hidden) return;
          feedIdx = (feedIdx + 1) % feedItems.length;
          tickerEl.textContent = feedItems[feedIdx];
        }, 4500);
      }
    }

    document.querySelectorAll('[data-review-chip]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const commentEl = document.getElementById('review-comment');
        if (!commentEl) return;
        const text = (chip.dataset.reviewChip || '').trim();
        const cur = commentEl.value.trim();
        const nextActive = chip.classList.toggle('is-active');
        if (nextActive) {
          if (!cur) commentEl.value = text;
          else if (!cur.includes(text)) commentEl.value = `${cur} ${text}`.slice(0, 500);
        }
      });
    });

    const ratingInput = document.getElementById('review-rating-input');
    const ratingText = document.getElementById('review-rating-text');
    const rateButtons = document.querySelectorAll('[data-rate-heart]');
    function setHeartRating(val) {
      const n = Math.max(1, Math.min(5, Number(val) || 5));
      if (ratingInput) ratingInput.value = String(n);
      if (ratingText) ratingText.textContent = `${n}/5`;
      rateButtons.forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.rateHeart) <= n);
      });
    }
    rateButtons.forEach((btn) => {
      btn.addEventListener('click', () => setHeartRating(btn.dataset.rateHeart));
    });

    const reviewForm = document.getElementById('event-review-form');
    const reviewSubmitBtn = document.getElementById('submit-review-btn');
    const reviewsList = document.getElementById('reviews-list');
    const avgPill = document.getElementById('reviews-avg-pill');
    if (reviewForm) {
      reviewForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const nameEl = document.getElementById('review-name');
        const commentEl = document.getElementById('review-comment');
        const alsoLoveEl = document.getElementById('review-also-love');
        const reviewer_name = (nameEl?.value || '').trim();
        const comment = (commentEl?.value || '').trim();
        const rating = Number(ratingInput?.value || 5);
        const loved = alsoLoveEl ? alsoLoveEl.checked : true;

        if (reviewer_name.length < 2) {
          if (window.Daizzy) window.Daizzy.showToast('Please enter your name.', 'error');
          nameEl?.focus();
          return;
        }
        if (comment.length < 5) {
          if (window.Daizzy) window.Daizzy.showToast('Please write a short review (at least 5 characters).', 'error');
          commentEl?.focus();
          return;
        }

        if (reviewSubmitBtn) reviewSubmitBtn.disabled = true;
        try {
          const csrf = window.Daizzy ? window.Daizzy.csrfToken() : '';
          const res = await fetch('/api/event/reviews/', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-CSRFToken': csrf,
            },
            body: JSON.stringify({ reviewer_name, rating, comment, loved }),
          });
          const data = await res.json();
          if (!res.ok || !data.ok) throw new Error(data.error || 'Could not submit review.');

          syncLoveUI(data.viewer_loved, data.love_count, data.viewer_loved, reviewSubmitBtn);
          if (avgPill && data.summary) {
            const count = data.summary.total_reviews || 0;
            avgPill.textContent = `❤️ ${data.summary.avg_rating}/5 • ${count} review${count === 1 ? '' : 's'}`;
          }
          if (reviewsList && data.review) {
            document.getElementById('reviews-empty-card')?.remove();
            const r = data.review;
            const lovedBadge = r.loved
              ? '<span class="pill-tag pill-love" style="font-size:0.7rem; padding:2px 8px;">❤️ Loved</span>'
              : '';
            const cardHtml = `
              <article class="glass-2 review-card">
                <div class="review-card-head">
                  <div class="review-author">
                    <span class="avatar-circle review-avatar">${escapeHtml(r.initials)}</span>
                    <div>
                      <div class="review-name">${escapeHtml(r.reviewer_name)}</div>
                      <div class="muted num" style="font-size:0.74rem;">${escapeHtml(r.created_display)}</div>
                    </div>
                  </div>
                  <div class="review-badges">
                    <span class="pill-tag pill-gold num" style="font-size:0.7rem; padding:2px 8px;">❤ ${r.rating}/5</span>
                    ${lovedBadge}
                  </div>
                </div>
                <p class="review-comment">${escapeHtml(r.comment)}</p>
              </article>
            `;
            reviewsList.insertAdjacentHTML('afterbegin', cardHtml);
          }

          reviewForm.reset();
          setHeartRating(5);
          document.querySelectorAll('[data-review-chip]').forEach((c) => c.classList.remove('is-active'));
          if (alsoLoveEl) alsoLoveEl.checked = true;
          if (window.Daizzy) window.Daizzy.showToast('Thank you for your review & love! ❤️', 'success');
        } catch (err) {
          if (window.Daizzy) window.Daizzy.showToast(err.message, 'error');
        } finally {
          if (reviewSubmitBtn) reviewSubmitBtn.disabled = false;
        }
      });
    }

    // Event Hero Music Play Button (Spotify / YouTube / MP3, Manual or Autoplay)
    const musicBtn = document.getElementById('hero-music-btn');
    if (musicBtn) {
      const kind = musicBtn.dataset.musicKind || 'external';
      const src = musicBtn.dataset.musicSrc || '';
      const watchUrl = musicBtn.dataset.musicWatch || src;
      const shouldAutoplay = musicBtn.dataset.musicAutoplay === '1';
      const labelEl = musicBtn.querySelector('[data-music-label]');
      const audioEl = document.getElementById('hero-music-audio');
      const ytHost = document.getElementById('hero-music-yt-host');
      const spotifyPop = document.getElementById('hero-music-spotify-pop');
      let ytFrame = null;
      let isPlaying = false;

      function setMusicUI(playing) {
        isPlaying = Boolean(playing);
        musicBtn.classList.toggle('is-playing', isPlaying);
        musicBtn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
        if (labelEl) {
          labelEl.textContent = isPlaying ? 'Playing' : 'Music';
        }
      }

      function startMusic(fromAutoplay = false) {
        if (!src) return;
        if (kind === 'audio' && audioEl) {
          const playPromise = audioEl.play();
          if (playPromise && typeof playPromise.then === 'function') {
            playPromise
              .then(() => setMusicUI(true))
              .catch(() => {
                setMusicUI(false);
                if (fromAutoplay) {
                  const resumeOnce = () => {
                    audioEl.play().then(() => setMusicUI(true)).catch(() => null);
                  };
                  document.addEventListener('pointerdown', resumeOnce, { once: true });
                }
              });
          } else {
            setMusicUI(true);
          }
          return;
        }

        if (kind === 'youtube' && ytHost) {
          if (!ytFrame) {
            ytFrame = document.createElement('iframe');
            const sep = src.includes('?') ? '&' : '?';
            ytFrame.src = `${src}${sep}autoplay=1`;
            ytFrame.title = 'Event Background Music';
            ytFrame.allow = 'autoplay; encrypted-media';
            ytFrame.width = '1';
            ytFrame.height = '1';
            ytHost.appendChild(ytFrame);
          } else if (ytFrame.contentWindow) {
            ytFrame.contentWindow.postMessage('{"event":"command","func":"playVideo","args":""}', '*');
          }
          setMusicUI(true);
          return;
        }

        if (kind === 'spotify' && spotifyPop) {
          if (!spotifyPop.querySelector('iframe')) {
            const iframe = document.createElement('iframe');
            iframe.src = src;
            iframe.title = 'Spotify Event Music';
            iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
            iframe.loading = 'lazy';
            spotifyPop.appendChild(iframe);
          }
          spotifyPop.hidden = false;
          setMusicUI(true);
          return;
        }

        if (!fromAutoplay && watchUrl) {
          window.open(watchUrl, '_blank', 'noopener,noreferrer');
        }
      }

      function pauseMusic() {
        if (kind === 'audio' && audioEl) {
          audioEl.pause();
          setMusicUI(false);
          return;
        }
        if (kind === 'youtube' && ytFrame && ytFrame.contentWindow) {
          ytFrame.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
          setMusicUI(false);
          return;
        }
        if (kind === 'spotify' && spotifyPop) {
          spotifyPop.hidden = true;
          setMusicUI(false);
        }
      }

      musicBtn.addEventListener('click', () => {
        if (isPlaying) pauseMusic();
        else startMusic(false);
      });

      if (shouldAutoplay) {
        startMusic(true);
      }
    }

    // Share Event Reviews & Love (invite others to react & review)
    async function shareEventReviews() {
      const url = `${window.location.origin}/#event-reviews`;
      const countText = document.querySelector('[data-love-count]')?.textContent?.trim() || '0';
      const title = 'Daizzy.online — Event Love & Reviews';
      const text = `❤️ ${countText} people already loved this Daizzy.online Giveaway! Tap Love & share your review here:`;

      if (navigator.share) {
        try {
          await navigator.share({ title, text, url });
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }

      try {
        await copyTextFallback(`${text} ${url}`);
        if (window.Daizzy) {
          window.Daizzy.showToast('Review & Love invite link copied! Share it with friends ❤️', 'success');
        }
      } catch (_) {
        if (window.Daizzy) {
          window.Daizzy.showToast('Could not copy link. Copy the page URL from your browser.', 'error');
        }
      }
    }

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-share-reviews]')) {
        shareEventReviews();
      }
    });
  });
})();
