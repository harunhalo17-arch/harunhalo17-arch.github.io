/* ═══════════════════════════════════════════════════════════
   REAL -- Main JS
   projectreal.net
   ═══════════════════════════════════════════════════════════ */

import { apiMe } from './api.js';
import { injectIcons } from './icons.js';
import { logout, setSessionFlag, clearSessionFlag } from './auth.js';
injectIcons();

/* ── CROSS-TAB LOGOUT SYNC ── */
// When the user logs out in Tab A, localStorage('real_session') is removed.
// The storage event fires in all OTHER tabs so they can update their UI.
window.addEventListener('storage', (e) => {
  if (e.key === 'real_session' && e.newValue === null) {
    clearSessionFlag();
    // Reload to reflect logged-out state in the nav and protected content.
    location.reload();
  }
});

/* SELF-XSS CONSOLE WARNING */
(function () {
  if (window.__realConsoleWarningShown) return;
  window.__realConsoleWarningShown = true;

  console.log(
    '%cSTOP!',
    'color:#ff2d2d;font-size:48px;font-weight:900;line-height:1.2;text-shadow:0 0 12px rgba(255,45,45,.45);'
  );
  console.log(
    '%cIf someone told you to copy and paste something here, it is almost certainly a scam to steal your account (Account Stealing / Self-XSS). Never paste commands, account_session cookies, account_csrf tokens, or one-time codes into this console.',
    'color:#ff6b6b;font-size:18px;font-weight:700;line-height:1.5;'
  );
})();

/* ── NAV SCROLL STATE ── */
(function () {
  const nav = document.querySelector('.nav');
  if (!nav) return;
  const onScroll = () => {
    nav.classList.toggle('scrolled', window.scrollY > 24);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();

/* ── MOBILE NAV TOGGLE ── */
(function () {
  const btn    = document.querySelector('.nav-mobile-btn');
  const drawer = document.querySelector('.nav-drawer');
  if (!btn || !drawer) return;

  btn.addEventListener('click', () => {
    const open = drawer.classList.toggle('open');
    btn.setAttribute('aria-expanded', open);
    const spans = btn.querySelectorAll('span');
    if (open) {
      spans[0].style.transform = 'rotate(45deg) translate(4px, 4px)';
      spans[1].style.opacity   = '0';
      spans[2].style.transform = 'rotate(-45deg) translate(4px, -4px)';
    } else {
      spans[0].style.transform = '';
      spans[1].style.opacity   = '';
      spans[2].style.transform = '';
    }
  });

  // Close on link click
  drawer.querySelectorAll('a').forEach(a => {
    a.addEventListener('click', () => {
      drawer.classList.remove('open');
      btn.setAttribute('aria-expanded', false);
    });
  });
})();

/* ── SCROLL PROGRESS BAR ── */
(function () {
  const bar = document.querySelector('.scroll-progress');
  if (!bar) return;
  window.addEventListener('scroll', () => {
    const pct = window.scrollY / (document.documentElement.scrollHeight - window.innerHeight) * 100;
    bar.style.width = Math.min(pct, 100) + '%';
  }, { passive: true });
})();

/* ── REVEAL ON SCROLL (Intersection Observer) ── */
(function () {
  const targets = document.querySelectorAll('[data-reveal], [data-stagger]');
  if (!targets.length) return;

  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('revealed');
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

  targets.forEach(t => io.observe(t));
})();

/* ── GLOW CARD MOUSE TRACKING ── */
(function () {
  document.querySelectorAll('.glow-card').forEach(card => {
    card.addEventListener('mousemove', e => {
      const r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top)  + 'px');
    });
  });
})();

/* ── ANIMATED COUNTERS ── */
(function () {
  const counters = document.querySelectorAll('[data-count]');
  if (!counters.length) return;

  const io = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      const el     = entry.target;
      const target = parseFloat(el.dataset.count);
      const suffix = el.dataset.suffix || '';
      const prefix = el.dataset.prefix || '';
      const dur    = 1400;
      const start  = performance.now();

      const tick = (now) => {
        const p = Math.min((now - start) / dur, 1);
        const ease = 1 - Math.pow(1 - p, 3);
        const val  = target * ease;
        el.textContent = prefix + (Number.isInteger(target) ? Math.round(val) : val.toFixed(1)) + suffix;
        if (p < 1) requestAnimationFrame(tick);
        else el.textContent = prefix + target + suffix;
      };
      requestAnimationFrame(tick);
      io.unobserve(el);
    });
  }, { threshold: 0.5 });

  counters.forEach(c => io.observe(c));
})();

/* ── SCROLL FLOAT (parallax + reveal) ── */
(function () {
  const items = document.querySelectorAll('[data-float]');
  if (items.length) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -8% 0px' });
    items.forEach(el => io.observe(el));
  }

  const parallaxItems = document.querySelectorAll('[data-parallax]');
  if (parallaxItems.length) {
    const update = () => {
      const vh = window.innerHeight;
      parallaxItems.forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > vh) return;
        const speed = parseFloat(el.dataset.parallax) || 0.15;
        // Element's center distance from viewport center, * speed
        const offset = (r.top + r.height / 2 - vh / 2) * -speed;
        el.style.setProperty('--p', offset.toFixed(1));
      });
    };
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }
})();

/* ── MOBILE DOCK: section-aware active state ── */
(function () {
  const dock = document.querySelector('.mobile-dock');
  if (!dock) return;
  const items = dock.querySelectorAll('.dock-item[data-target]');
  if (!items.length) return;

  const targets = Array.from(items).map(it => {
    const sel = it.dataset.target;
    return { item: it, el: sel.startsWith('#') ? document.querySelector(sel) : null };
  });

  const setActive = (id) => {
    items.forEach(it => {
      it.classList.toggle('active', it.dataset.target === id);
    });
  };

  const onScroll = () => {
    const y = window.scrollY + window.innerHeight * 0.4;
    let current = '#top';
    targets.forEach(t => {
      if (t.el && t.el.offsetTop <= y) current = '#' + t.el.id;
    });
    setActive(current);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();
})();

/* ── IMAGE SKELETONS ── */
(function () {
  document.querySelectorAll('[data-skeleton]').forEach(wrap => {
    const img = wrap.querySelector('img');
    const sk  = wrap.querySelector('.skeleton-img');
    if (!img || !sk) return;
    const reveal = () => sk.classList.add('hidden');
    if (img.complete && img.naturalWidth) reveal();
    else {
      img.addEventListener('load', reveal);
      img.addEventListener('error', reveal);
    }
  });
})();

/* ── COOKIE CONSENT ── */
(function () {
  const COOKIE_NAME = 'real_cookie_consent';
  const MAX_AGE = 365 * 24 * 60 * 60;
  const DEFAULTS = { essential: true, functional: false, analytics: false, version: 1 };

  function readCookie(name) {
    const match = document.cookie.split('; ').find(row => row.startsWith(name + '='));
    if (!match) return null;
    try { return decodeURIComponent(match.slice(name.length + 1)); } catch { return null; }
  }

  function writeCookie(value) {
    document.cookie = `${COOKIE_NAME}=${encodeURIComponent(JSON.stringify(value))}; Max-Age=${MAX_AGE}; Path=/; SameSite=Lax; Secure`;
  }

  function readConsent() {
    const raw = readCookie(COOKIE_NAME);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      return {
        essential: true,
        functional: !!parsed.functional,
        analytics: false,
        version: parsed.version || 1,
      };
    } catch {
      return null;
    }
  }

  function applyConsent(consent) {
    window.realCookieConsent = consent;
    window.dispatchEvent(new CustomEvent('real:cookies-updated', { detail: consent }));
    if (consent.analytics) {
      document.querySelectorAll('script[type="text/plain"][data-cookie-category="analytics"]').forEach(script => {
        const s = document.createElement('script');
        Array.from(script.attributes).forEach(attr => {
          if (attr.name !== 'type' && attr.name !== 'data-cookie-category') s.setAttribute(attr.name, attr.value);
        });
        s.text = script.text;
        script.replaceWith(s);
      });
    }
  }

  function saveConsent(next) {
    const consent = { ...DEFAULTS, ...next, essential: true, analytics: false };
    writeCookie(consent);
    applyConsent(consent);
    hideBanner();
    closeModal();
    updateCookieStatus();
  }

  function ensureBanner() {
    let banner = document.querySelector('.cookie-banner');
    if (!banner) {
      banner = document.createElement('div');
      banner.className = 'cookie-banner';
      banner.setAttribute('role', 'alertdialog');
      banner.setAttribute('aria-label', 'Cookie consent');
      document.body.appendChild(banner);
    }
    banner.innerHTML = `
      <div class="cookie-inner">
        <div class="cookie-copy">
          <p class="cookie-eyebrow">Privacy preferences</p>
          <p class="cookie-text">We use essential cookies for login and security. Optional functional storage may remember your preferences. We do not use analytics or marketing cookies.</p>
        </div>
        <div class="cookie-actions">
          <button class="btn btn-primary" data-cookie-accept>Accept all</button>
          <button class="btn btn-ghost" data-cookie-essential>Necessary only</button>
          <button class="cookie-link-btn" data-cookie-settings>Manage settings</button>
        </div>
      </div>`;
    return banner;
  }

  function ensureModal() {
    let modal = document.getElementById('cookie-settings-modal');
    if (modal) return modal;
    modal = document.createElement('div');
    modal.id = 'cookie-settings-modal';
    modal.className = 'cookie-modal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'cookie-modal-title');
    modal.innerHTML = `
      <div class="cookie-modal-backdrop" data-cookie-close></div>
      <div class="cookie-modal-panel">
        <div class="cookie-modal-head">
          <div>
            <p class="cookie-eyebrow">Project Real</p>
            <h2 id="cookie-modal-title">Cookie settings</h2>
          </div>
          <button class="cookie-modal-close" data-cookie-close aria-label="Close cookie settings">×</button>
        </div>
        <p class="cookie-modal-intro">Choose which optional cookies Project Real may use. Essential cookies are always active because the account system cannot work without them.</p>
        <div class="cookie-toggle-list">
          <label class="cookie-toggle-row is-locked">
            <span>
              <strong>Essential</strong>
              <small>Login, account session, CSRF protection and bot protection.</small>
            </span>
            <input type="checkbox" checked disabled>
          </label>
          <label class="cookie-toggle-row">
            <span>
              <strong>Functional</strong>
              <small>Language choice, UI preferences and convenience settings.</small>
            </span>
            <input id="cookie-functional" type="checkbox">
          </label>
        </div>
        <div class="cookie-modal-actions">
          <button class="btn btn-primary" data-cookie-save>Save choices</button>
          <button class="btn btn-ghost" data-cookie-accept>Accept all</button>
          <button class="cookie-link-btn" data-cookie-essential>Necessary only</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    return modal;
  }

  function showBanner() {
    ensureBanner();
    setTimeout(() => document.querySelector('.cookie-banner')?.classList.add('visible'), 800);
  }

  function hideBanner() {
    document.querySelector('.cookie-banner')?.classList.remove('visible');
  }

  function openModal() {
    const consent = readConsent() || DEFAULTS;
    const modal = ensureModal();
    const functional = modal.querySelector('#cookie-functional');
    if (functional) functional.checked = !!consent.functional;
    modal.classList.add('visible');
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    document.getElementById('cookie-settings-modal')?.classList.remove('visible');
    document.body.style.overflow = '';
  }

  function updateCookieStatus() {
    const el = document.getElementById('cookie-status');
    if (!el) return;
    const consent = readConsent();
    if (!consent) {
      el.textContent = 'No preference has been saved yet.';
      return;
    }
    const enabled = [
      'essential',
      consent.functional ? 'functional' : null,
    ].filter(Boolean).join(', ');
    el.textContent = `Current selection: ${enabled}.`;
  }

  function ensureFooterManageLink() {
    const footerNav = document.querySelector('.footer nav');
    if (!footerNav || footerNav.querySelector('[data-cookie-manage]')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'footer-cookie-manage';
    btn.setAttribute('data-cookie-manage', '');
    btn.textContent = 'Cookie settings';
    footerNav.appendChild(btn);
  }

  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (target.closest('[data-cookie-accept]')) saveConsent({ functional: true, analytics: false });
    if (target.closest('[data-cookie-essential]')) saveConsent({ functional: false, analytics: false });
    if (target.closest('[data-cookie-settings], [data-cookie-manage]')) openModal();
    if (target.closest('[data-cookie-close]')) closeModal();
    if (target.closest('[data-cookie-save]')) {
      const modal = ensureModal();
      saveConsent({
        functional: !!modal.querySelector('#cookie-functional')?.checked,
        analytics: false,
      });
    }
  });

  window.RealCookies = {
    getConsent: readConsent,
    openSettings: openModal,
    reset() {
      document.cookie = `${COOKIE_NAME}=; Max-Age=0; Path=/; SameSite=Lax; Secure`;
      showBanner();
      updateCookieStatus();
    },
  };

  const consent = readConsent();
  ensureFooterManageLink();
  if (consent) applyConsent(consent);
  else showBanner();
  updateCookieStatus();
})();

/* ── NAV AUTH STATE ── */
(function () {
  const FLAG = 'real_session';
  let flag;
  try { flag = sessionStorage.getItem(FLAG) || localStorage.getItem(FLAG); } catch { flag = null; }

  const authOut  = document.getElementById('nav-auth-out');
  const authIn   = document.getElementById('nav-auth-in');
  const nameEl   = document.getElementById('nav-username');
  const ICONS = {
    signin: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 3H3.75A.75.75 0 0 0 3 3.75v8.5c0 .41.34.75.75.75H6.5"/><path d="M7.5 5l3 3-3 3M10.5 8H3.75"/></svg>',
    start: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.25v11.5M2.25 8h11.5"/></svg>',
    dashboard: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.75 3.25h4v4h-4zM9.25 3.25h4v2.75h-4zM9.25 8.75h4v4h-4zM2.75 9.5h4v3.25h-4z"/></svg>',
    logout: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6.5 3H3.75A.75.75 0 0 0 3 3.75v8.5c0 .41.34.75.75.75H6.5"/><path d="M9.5 5l3 3-3 3M12.5 8H5.75"/></svg>',
  };

  function addIcon(el, svg) {
    if (!el || el.querySelector('.nav-btn-icon')) return;
    el.insertAdjacentHTML('afterbegin', `<span class="nav-btn-icon">${svg}</span>`);
  }

  if (authOut) {
    addIcon(authOut.querySelector('a[href*="login"]'), ICONS.signin);
    addIcon(authOut.querySelector('a[href*="register"]'), ICONS.start);
  }

  if (flag) {
    if (authOut) authOut.style.display = 'none';
    if (authIn)  { authIn.style.display = 'flex'; }
    if (nameEl && flag !== '1') {
      nameEl.textContent = flag;
      nameEl.style.display = '';
    }
    const avatarEl = document.getElementById('nav-avatar');
    if (avatarEl && flag !== '1') {
      let cachedAvatar = null;
      try { cachedAvatar = sessionStorage.getItem('real_discord_avatar'); } catch {}
      avatarEl.classList.add('is-set');
      avatarEl.title = 'Account menu';
      avatarEl.style.cursor = 'pointer';
      if (cachedAvatar) {
        const img = document.createElement('img');
        img.src = cachedAvatar;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        avatarEl.appendChild(img);
      } else {
        avatarEl.textContent = flag[0].toUpperCase();
      }
    }
    const dashLink = authIn?.querySelector('a[href*="dashboard"]');
    if (dashLink) dashLink.style.display = 'none';
    const signoutBtn = document.getElementById('nav-signout');
    if (signoutBtn) {
      signoutBtn.style.display = 'none';
    }

    if (authIn && avatarEl && !authIn.querySelector('.nav-profile-menu')) {
      const wrap = document.createElement('div');
      wrap.className = 'nav-profile-wrap';
      avatarEl.parentNode.insertBefore(wrap, avatarEl);
      wrap.appendChild(avatarEl);
      if (nameEl) {
        wrap.appendChild(nameEl);
        nameEl.classList.add('nav-profile-name');
      }
      const menu = document.createElement('div');
      menu.className = 'nav-profile-menu';
      menu.hidden = true;
      menu.innerHTML = `
        <a href="/dashboard"><span class="nav-btn-icon">${ICONS.dashboard}</span>Dashboard</a>
        <button type="button" class="danger" data-profile-signout><span class="nav-btn-icon">${ICONS.logout}</span>Sign out</button>`;
      wrap.appendChild(menu);
      wrap.addEventListener('click', (e) => {
        if (e.target.closest('.nav-profile-menu')) return;
        e.stopPropagation();
        menu.hidden = !menu.hidden;
      });
      document.addEventListener('click', (e) => {
        if (!wrap.contains(e.target)) menu.hidden = true;
      });
      menu.querySelector('[data-profile-signout]')?.addEventListener('click', doSignOut);
    }

    apiMe().then(me => {
      if (!me) return;
      const name = me.username || flag;
      if (nameEl && name) nameEl.textContent = name;
      try {
        if (me.discordAvatarUrl) sessionStorage.setItem('real_discord_avatar', me.discordAvatarUrl);
        else sessionStorage.removeItem('real_discord_avatar');
      } catch {}
      if (avatarEl && name) {
        avatarEl.innerHTML = '';
        avatarEl.classList.add('is-set');
        if (me.discordAvatarUrl) {
          const img = document.createElement('img');
          img.src = me.discordAvatarUrl;
          img.alt = '';
          img.referrerPolicy = 'no-referrer';
          avatarEl.appendChild(img);
        } else {
          avatarEl.textContent = String(name)[0].toUpperCase();
        }
      }
    }).catch((err) => {
      // Only revert to logged-out state on real auth failures.
      // Network errors or 5xx keep the UI as-is so a brief server hiccup
      // doesn't falsely log the user out of the nav.
      const code = (err?.message || '').toUpperCase();
      const isAuthFailure = code === 'UNAUTHORIZED' || code === 'SESSION_REVOKED' || code === 'FORBIDDEN';
      if (!isAuthFailure) return;
      try { sessionStorage.removeItem(FLAG); } catch {}
      try { localStorage.removeItem(FLAG); } catch {}
      if (authOut) authOut.style.display = '';
      if (authIn)  authIn.style.display  = 'none';
      ['drawer-signin', 'drawer-register'].forEach(id => {
        const el = document.getElementById(id); if (el) el.style.display = '';
      });
      ['drawer-dashboard', 'drawer-signout'].forEach(id => {
        const el = document.getElementById(id); if (el) el.style.display = 'none';
      });
    });
  }

  // Drawer state
  const drawerSignin    = document.getElementById('drawer-signin');
  const drawerRegister  = document.getElementById('drawer-register');
  const drawerDashboard = document.getElementById('drawer-dashboard');
  const drawerSignout   = document.getElementById('drawer-signout');
  if (flag) {
    if (drawerSignin)    drawerSignin.style.display    = 'none';
    if (drawerRegister)  drawerRegister.style.display  = 'none';
    if (drawerDashboard) drawerDashboard.style.display = '';
    if (drawerSignout)   drawerSignout.style.display   = '';
  }

  function doSignOut() { logout(); }

  const signoutBtn = document.getElementById('nav-signout');
  if (signoutBtn) signoutBtn.addEventListener('click', doSignOut);
  if (drawerSignout) drawerSignout.addEventListener('click', doSignOut);
})();

/* ── APP-AUTH RECOVERY: pending state after Discord OAuth redirect ── */
// When the user clicks "Continue with browser" in Real and then uses Discord
// OAuth on the website, the app_auth&state params are lost after the OAuth
// redirect. This IIFE checks for a pending state saved in sessionStorage
// (written by login.html / register.html before navigating to Discord) and
// returns the browser to the explicit "Continue to App" consent screen.
(async function checkPendingAppAuth() {
  // Skip on the app_callback return page — login.html handles the ticket via
  // the consent screen. Running here too would create a duplicate deep-link race.
  if (new URLSearchParams(location.search).get('app_callback') === '1') return;

  let pendingState, pendingLoopbackPort;
  try {
    const raw = sessionStorage.getItem('real_pending_app_auth');
    if (!raw) return;
    const parsed = JSON.parse(raw);
    pendingState = parsed?.state;
    pendingLoopbackPort = parseInt(parsed?.loopbackPort || '0', 10);
    if (!pendingState) { sessionStorage.removeItem('real_pending_app_auth'); return; }
  } catch { return; }

  try {
    const me = await apiMe();
    if (me?.username) setSessionFlag(me.username, true);
    sessionStorage.removeItem('real_pending_app_auth');
    const lpSuffix = pendingLoopbackPort >= 1024 ? `&loopback_port=${pendingLoopbackPort}` : '';
    location.replace(`/login?app_auth=1&state=${encodeURIComponent(pendingState)}${lpSuffix}`);
  } catch {
    sessionStorage.removeItem('real_pending_app_auth');
  }
})();

/* ── PURCHASE MODAL ── */
(function () {
  const trigger  = document.querySelector('[data-purchase-trigger]');
  const modal    = document.getElementById('purchase-modal');
  const closeBtn = document.querySelector('[data-purchase-close]');
  if (!trigger || !modal) return;

  trigger.addEventListener('click', () => {
    modal.classList.add('open');
    document.body.style.overflow = 'hidden';
  });

  const close = () => {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  };

  if (closeBtn) closeBtn.addEventListener('click', close);
  modal.addEventListener('click', e => { if (e.target === modal) close(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });

  // Swipe down to close sheet
  const sheet = modal.querySelector('.modal-sheet');
  if (sheet) {
    let startY = 0;
    sheet.addEventListener('touchstart', e => { startY = e.touches[0].clientY; }, { passive: true });
    sheet.addEventListener('touchend', e => {
      if (e.changedTouches[0].clientY - startY > 64) close();
    }, { passive: true });
  }
})();
