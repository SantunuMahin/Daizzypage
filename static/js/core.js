/* Daizzy v4 Core Motion, Theme, CSRF, Toast & Modal Utilities */
(function () {
  const root = document.documentElement;
  const savedTheme = localStorage.getItem('daizzy-theme');
  if (savedTheme === 'dark' || savedTheme === 'light') {
    root.setAttribute('data-theme', savedTheme);
  } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    root.setAttribute('data-theme', 'dark');
  }

  function updateThemeIcons() {
    const isDark = root.getAttribute('data-theme') === 'dark';
    document.querySelectorAll('[data-theme-icon="sun"]').forEach((el) => {
      el.style.display = isDark ? 'inline-flex' : 'none';
    });
    document.querySelectorAll('[data-theme-icon="moon"]').forEach((el) => {
      el.style.display = isDark ? 'none' : 'inline-flex';
    });
  }

  function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
    return '';
  }

  function showToast(message, type = 'info') {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const toast = document.createElement('div');
    toast.className = 'toast-pill glass-3';
    toast.setAttribute('role', 'status');

    const dotColor =
      type === 'success' ? 'var(--success)' : type === 'error' ? 'var(--danger)' : 'var(--accent)';
    toast.innerHTML = `<span style="width:10px;height:10px;border-radius:9999px;background:${dotColor};flex-shrink:0;"></span><span></span>`;
    toast.querySelector('span:last-child').textContent = message;
    stack.appendChild(toast);

    let timer = setTimeout(() => toast.remove(), 3500);
    toast.addEventListener('mouseenter', () => clearTimeout(timer));
    toast.addEventListener('mouseleave', () => {
      timer = setTimeout(() => toast.remove(), 2000);
    });
  }

  function animateCountUp(el) {
    const target = Number(el.dataset.countup || '0');
    if (!Number.isFinite(target)) return;
    const prefix = el.dataset.prefix || '';
    const suffix = el.dataset.suffix || '';
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced || target === 0) {
      el.textContent = `${prefix}${target.toLocaleString()}${suffix}`;
      return;
    }
    const duration = 1000;
    const start = performance.now();
    function frame(now) {
      const t = Math.min(1, (now - start) / duration);
      const eased = t === 1 ? 1 : 1 - Math.pow(2, -10 * t);
      const current = Math.round(target * eased);
      el.textContent = `${prefix}${current.toLocaleString()}${suffix}`;
      if (t < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function initApp() {
    const navProgress = document.getElementById('nav-progress');
    try {
      if (window.lucide) {
        window.lucide.createIcons();
      } else {
        window.addEventListener('load', () => window.lucide && window.lucide.createIcons(), { once: true });
      }
    } catch (_) {
      // Ignore Lucide init errors so core interactions stay live
    }
    updateThemeIcons();

    // Instant visual feedback & background prefetching for fast page transitions
    const prefetched = new Set();
    function prefetchLink(el) {
      const a = el.closest && el.closest('a[href]');
      if (!a) return;
      const href = a.getAttribute('href') || '';
      if (!href || href.startsWith('#') || a.target === '_blank') return;
      let url;
      try {
        url = new URL(href, window.location.origin);
      } catch (_) {
        return;
      }
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return;
      if (url.pathname.startsWith('/admin/api') || prefetched.has(url.pathname)) return;
      prefetched.add(url.pathname);
      fetch(url.pathname + url.search, {
        credentials: 'same-origin',
        headers: { 'X-Prefetch': '1' },
      }).catch(() => null);
    }

    // Warm primary customer routes on browser idle for instant switching
    const warmRoutes = () => {
      ['/', '/combo/', '/special-offers/', '/order/'].forEach((p) => {
        if (p !== window.location.pathname && !prefetched.has(p)) {
          prefetched.add(p);
          fetch(p, {
            credentials: 'same-origin',
            headers: { 'X-Prefetch': '1' },
          }).catch(() => null);
        }
      });
    };
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(warmRoutes, { timeout: 1500 });
    } else {
      setTimeout(warmRoutes, 900);
    }

    document.addEventListener('pointerenter', (e) => prefetchLink(e.target), { capture: true, passive: true });
    document.addEventListener('touchstart', (e) => prefetchLink(e.target), { capture: true, passive: true });
    document.addEventListener('click', (e) => {
      const a = e.target.closest && e.target.closest('a[href]');
      if (!a || a.target === '_blank' || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const href = a.getAttribute('href') || '';
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;
      if (navProgress) navProgress.classList.add('is-active');
    });
    window.addEventListener('pageshow', () => {
      if (navProgress) navProgress.classList.remove('is-active');
    });

    const themeBtn = document.getElementById('theme-toggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
        root.setAttribute('data-theme', next);
        localStorage.setItem('daizzy-theme', next);
        updateThemeIcons();
      });
    }

    const navbar = document.getElementById('main-navbar');
    if (navbar) {
      let lastCondensed = null;
      let ticking = false;
      const updateNavbar = () => {
        const nextCondensed = window.scrollY > 24;
        if (nextCondensed !== lastCondensed) {
          navbar.classList.toggle('is-condensed', nextCondensed);
          lastCondensed = nextCondensed;
        }
        ticking = false;
      };
      window.addEventListener(
        'scroll',
        () => {
          if (!ticking) {
            ticking = true;
            requestAnimationFrame(updateNavbar);
          }
        },
        { passive: true }
      );
      updateNavbar();
    }

    // Pause ambient aurora drift on low-power devices
    if (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) {
      document.querySelectorAll('.aurora span, .poster-frame').forEach((el) => {
        el.style.animation = 'none';
      });
    }

    // Scroll reveal & count-up observer (fast rootMargin so scrolling never waits)
    const revealEls = document.querySelectorAll('.reveal');
    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              entry.target.classList.add('is-visible');
              observer.unobserve(entry.target);
            }
          });
        },
        { rootMargin: '80px 0px', threshold: 0.01 }
      );
      revealEls.forEach((el) => observer.observe(el));

      const countEls = document.querySelectorAll('[data-countup]');
      const countObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting) {
              animateCountUp(entry.target);
              countObserver.unobserve(entry.target);
            }
          });
        },
        { threshold: 0.2 }
      );
      countEls.forEach((el) => countObserver.observe(el));
    } else {
      revealEls.forEach((el) => el.classList.add('is-visible'));
      document.querySelectorAll('[data-countup]').forEach(animateCountUp);
    }

    // WhatsApp chat popover (event-delegated so clicks always work cleanly)
    function setWaOpen(open) {
      const waRoot = document.getElementById('wa-chat-root');
      const waToggle = document.getElementById('wa-chat-toggle');
      const waBox = document.getElementById('wa-chat-box');
      const waMsgInput = document.getElementById('wa-chat-message');
      if (!waRoot || !waToggle || !waBox) return;
      waRoot.classList.toggle('is-open', open);
      waToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      waBox.setAttribute('aria-hidden', open ? 'false' : 'true');
      if (open) {
        setTimeout(() => waMsgInput?.focus(), 80);
      }
    }

    function updateWaLink() {
      const waRoot = document.getElementById('wa-chat-root');
      const waMsgInput = document.getElementById('wa-chat-message');
      const waSendLink = document.getElementById('wa-send-link');
      if (!waRoot || !waSendLink) return;
      const digits = waRoot.dataset.waDigits || '8801611193115';
      const typed = (waMsgInput?.value || '').trim();
      const text = typed || 'Assalamu Alaikum Daizzy.online! I have a question about combos / delivery.';
      waSendLink.href = `https://api.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(text)}`;
    }

    document.addEventListener('click', (e) => {
      const waRoot = document.getElementById('wa-chat-root');
      if (!waRoot) return;
      if (e.target.closest('#wa-chat-toggle')) {
        e.preventDefault();
        setWaOpen(!waRoot.classList.contains('is-open'));
        return;
      }
      if (e.target.closest('#wa-chat-close')) {
        e.preventDefault();
        setWaOpen(false);
        return;
      }
      const promptChip = e.target.closest('[data-wa-prompt]');
      if (promptChip && waRoot.contains(promptChip)) {
        waRoot.querySelectorAll('[data-wa-prompt]').forEach((c) => c.classList.remove('is-active'));
        promptChip.classList.add('is-active');
        const waMsgInput = document.getElementById('wa-chat-message');
        if (waMsgInput) {
          waMsgInput.value = promptChip.dataset.waPrompt || '';
          waMsgInput.focus();
        }
        updateWaLink();
        return;
      }
      if (waRoot.classList.contains('is-open') && !waRoot.contains(e.target)) {
        setWaOpen(false);
      }
    });

    document.getElementById('wa-chat-message')?.addEventListener('input', updateWaLink);
    updateWaLink();

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop.is-open').forEach((modal) => {
          modal.classList.remove('is-open');
        });
        const waRoot = document.getElementById('wa-chat-root');
        if (waRoot?.classList.contains('is-open')) {
          setWaOpen(false);
          document.getElementById('wa-chat-toggle')?.focus();
        }
      }
    });

    // Register Service Worker & handle Android Install App prompt
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => null);
    }

    let deferredInstallPrompt = null;
    const installBtn = document.getElementById('install-app-btn');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installBtn) {
        installBtn.style.display = 'inline-flex';
      }
    });

    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        const choice = await deferredInstallPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          showToast('Installing Daizzy app...', 'success');
        }
        deferredInstallPrompt = null;
        installBtn.style.display = 'none';
      });
    }

    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      if (installBtn) installBtn.style.display = 'none';
      showToast('Daizzy app installed!', 'success');
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initApp);
  } else {
    initApp();
  }

  window.Daizzy = {
    getCookie,
    showToast,
    csrfToken: () => getCookie('csrftoken'),
  };
})();
