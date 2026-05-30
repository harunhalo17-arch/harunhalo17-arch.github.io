(function () {
  var API = 'https://api.projectreal.net';
  var MODAL_STATES = ['pick','waiting','finalize','done','limit','err'];
  var LS_WAITING   = 'adwall_waiting';
  var LS_RESULT    = 'adwall_result';
  var LS_LV_ACTIVE = 'real_lv_active';
  var LS_LV_RETURN = 'real_lv_return';
  var LS_LV_RESULT = 'real_lv_result';
  var SS_KEY       = 'adwall_last_key';
  var SS_LV_CLAIM  = 'real_lv_claim';
  var LV_FLOW_VERSION = 'parent-popup-claim-v2';
  var LV_ORIGINAL_TITLE = document.title;
  var LINKVERTISE_URL = (function() {
    var btn = document.getElementById('get-free-btn');
    return (btn && btn.getAttribute('data-linkvertise-url')) || '';
  })();

  var lvBridgeListenerAttached = false;
  var lvBridgeStarted = false;
  var lvPendingFinalize = null;
  var lvTurnstileSiteKey = '';
  var lvTurnstileConfigPromise = null;
  var lvTurnstileWidgetId = null;
  var lvParentClaims = Object.create(null);
  var lvPopupMonitorTimer = null;
  var lvReturnRelayListenerAttached = false;
  var lvReturnResultListenerAttached = false;
  var _storageListener = null;

  var sessionFlag = null;
  try { sessionFlag = sessionStorage.getItem('real_session') || localStorage.getItem('real_session'); } catch(e) {}

  function modalShow(s) {
    MODAL_STATES.forEach(function(id) {
      var el = document.getElementById('modal-' + id);
      if (el) el.style.display = id === s ? '' : 'none';
    });
    var titleEl = document.getElementById('adwall-modal-title');
    if (titleEl) titleEl.textContent = s === 'done' ? 'Your free key.' : s === 'finalize' ? 'Security check.' : 'Choose your ad step.';
  }

  function getCsrf() {
    var m = document.cookie.match(/(?:^|;\s*)account_csrf=([^;]+)/);
    return m ? decodeURIComponent(m[1]) : '';
  }

  function setWaitingCopy(title, body) {
    var t = document.getElementById('modal-waiting-title');
    var b = document.getElementById('modal-waiting-body');
    if (t) t.textContent = title;
    if (b) b.textContent = body;
  }

  function resetWaitingCopy() {
    setWaitingCopy('Waiting for verification', 'Complete the steps in the other tab. This will update automatically.');
  }

  function tryAutoRedeem(key) {
    var msgEl = document.getElementById('adwall-auto-redeem-msg');
    if (!msgEl) return;
    msgEl.style.display = '';
    msgEl.style.color = 'var(--fg-30)';
    msgEl.textContent = 'Redeeming your key...';
    fetch(API + '/account/redeem', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
      body: JSON.stringify({ key: key })
    })
    .then(function(r) { return r.json().catch(function() { return {}; }).then(function(d) { if (!r.ok) throw new Error(d.message || d.error || String(r.status)); return d; }); })
    .then(function(data) {
      var days = Number(data.validDays || data.days || 0);
      msgEl.style.color = 'rgba(74,222,128,0.75)';
      msgEl.textContent = days > 0 ? '✓ ' + days + ' day' + (days === 1 ? '' : 's') + ' added to your balance.' : '✓ Key redeemed successfully.';
    })
    .catch(function(err) {
      msgEl.style.color = 'var(--fg-30)';
      msgEl.textContent = err && err.message === 'ADWALL_DAILY_LIMIT_REACHED'
        ? 'Daily free key limit reached. Try again tomorrow.'
        : 'Could not redeem automatically — copy the key and paste it in your dashboard.';
    });
  }

  function openModal() {
    var m = document.getElementById('adwall-modal');
    if (m) { m.style.display = 'flex'; document.body.style.overflow = 'hidden'; }
    resetWaitingCopy();
    var storedKey = null;
    try { storedKey = sessionStorage.getItem(SS_KEY); } catch(e) {}
    if (storedKey) {
      document.getElementById('adwall-key-display').textContent = storedKey;
      modalShow('done');
    } else {
      modalShow('pick');
    }
  }

  function teardownWaiting() {
    if (_storageListener) { window.removeEventListener('storage', _storageListener); _storageListener = null; }
    try { localStorage.removeItem(LS_WAITING); } catch(e) {}
  }

  window.adwallCloseModal = function() {
    teardownWaiting();
    document.title = LV_ORIGINAL_TITLE;
    var m = document.getElementById('adwall-modal');
    if (m) { m.style.display = 'none'; document.body.style.overflow = ''; }
  };

  window.adwallShowPick    = function() { document.title = LV_ORIGINAL_TITLE; resetWaitingCopy(); modalShow('pick'); };
  window.adwallModalCancel = function() { teardownWaiting(); document.title = LV_ORIGINAL_TITLE; resetWaitingCopy(); modalShow('pick'); };

  function showModalErr(msg) {
    var el = document.getElementById('modal-err-msg');
    if (el) el.textContent = msg;
    modalShow('err');
  }

  function storeLinkvertiseActiveClaim(data) {
    var startedAt = Date.now();
    var payload = { nonce: data.nonce, claimProof: data.claimProof, startedAt: startedAt };
    lvParentClaims[data.nonce] = { claimProof: data.claimProof, startedAt: startedAt };
    try { sessionStorage.setItem(SS_LV_CLAIM, JSON.stringify(payload)); } catch(ex) {}
    try { localStorage.setItem(LS_LV_ACTIVE, JSON.stringify(payload)); } catch(ex) {}
    return payload;
  }

  function clearLinkvertiseActiveClaim(nonce) {
    try { var s = JSON.parse(sessionStorage.getItem(SS_LV_CLAIM) || 'null'); if (!nonce || (s && s.nonce === nonce)) sessionStorage.removeItem(SS_LV_CLAIM); } catch(ex) {}
    try { var l = JSON.parse(localStorage.getItem(LS_LV_ACTIVE) || 'null'); if (!nonce || (l && l.nonce === nonce)) localStorage.removeItem(LS_LV_ACTIVE); } catch(ex) {}
  }

  function publishLinkvertiseResult(nonce, status, payload) {
    if (!nonce) return;
    try {
      var result = Object.assign({ nonce: nonce, status: status, ts: Date.now() }, payload || {});
      localStorage.setItem(LS_LV_RESULT, JSON.stringify(result));
      setTimeout(function() {
        try { var c = JSON.parse(localStorage.getItem(LS_LV_RESULT) || 'null'); if (c && c.nonce === nonce && c.ts === result.ts) localStorage.removeItem(LS_LV_RESULT); } catch(ex) {}
      }, 30000);
    } catch(ex) {}
  }

  function collectLinkvertiseReturnSignals() {
    try {
      var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      return {
        hasOpener: !!(window.opener && window.opener !== window),
        historyLength: history.length,
        navType: (nav && nav.type) || '',
        redirectCount: (nav && nav.redirectCount) || 0,
        transferSize: (nav && nav.transferSize) || 0,
        encodedBodySize: (nav && nav.encodedBodySize) || 0,
        visibilityState: document.visibilityState || '',
        userActivation: !!(navigator.userActivation && navigator.userActivation.hasBeenActive),
        webdriver: !!navigator.webdriver
      };
    } catch(e) { return {}; }
  }

  function doLinkvertiseClaim(hash, turnstileToken, nonce, returnReferrer, clientElapsedMs, claimProof, returnSignals) {
    openModal();
    modalShow('waiting');
    returnSignals = returnSignals || collectLinkvertiseReturnSignals();
    fetch(API + '/adwall/linkvertise/claim', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
      body: JSON.stringify({ hash: hash, turnstileToken: turnstileToken || '', nonce: nonce || '', claimProof: claimProof || '', returnReferrer: returnReferrer || '', clientElapsedMs: clientElapsedMs || 0, returnSignals: returnSignals })
    })
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (data && data.key) {
        document.getElementById('adwall-key-display').textContent = data.key;
        try { sessionStorage.setItem(SS_KEY, data.key); } catch(e) {}
        document.title = 'Key ready - Project Real';
        clearLinkvertiseActiveClaim(nonce);
        publishLinkvertiseResult(nonce, 'success', { key: data.key });
        modalShow('done');
        if (sessionFlag) tryAutoRedeem(data.key);
      } else if (data && (data.error === 'DAILY_LIMIT_REACHED' || data.error === 'RATE_LIMITED')) {
        clearLinkvertiseActiveClaim(nonce); publishLinkvertiseResult(nonce, 'limit'); modalShow('limit');
      } else if (data && (data.error === 'INVALID_HASH' || data.error === 'BYPASS_DETECTED')) {
        clearLinkvertiseActiveClaim(nonce); publishLinkvertiseResult(nonce, 'error', { error: data.error });
        showModalErr('Bypass detected. Please complete the link normally without using a bypass service.');
      } else if (data && (data.error === 'TURNSTILE_REQUIRED' || data.error === 'TURNSTILE_FAILED')) {
        clearLinkvertiseActiveClaim(nonce); publishLinkvertiseResult(nonce, 'error', { error: data.error });
        showModalErr('Security check failed. Please click the button again and complete the ProjectReal check.');
      } else if (data && data.error === 'INVALID_NONCE') {
        clearLinkvertiseActiveClaim(nonce); publishLinkvertiseResult(nonce, 'error', { error: data.error });
        showModalErr('Session expired or invalid. Please click the button again to start over.');
      } else {
        clearLinkvertiseActiveClaim(nonce); publishLinkvertiseResult(nonce, 'error', { error: (data && data.error) || 'UNKNOWN' });
        showModalErr((data && data.message) || 'Something went wrong. Please try again.');
      }
    })
    .catch(function() {
      clearLinkvertiseActiveClaim(nonce); publishLinkvertiseResult(nonce, 'error', { error: 'NETWORK' });
      showModalErr('Network error. Please try again.');
    });
  }

  function loadTurnstileConfig() {
    if (lvTurnstileConfigPromise) return lvTurnstileConfigPromise;
    lvTurnstileConfigPromise = fetch(API + '/public/config', { method: 'GET', credentials: 'include' })
      .then(function(r) { return r.json(); })
      .then(function(data) { lvTurnstileSiteKey = data && data.turnstile && data.turnstile.enabled ? (data.turnstile.siteKey || '') : ''; return lvTurnstileSiteKey; })
      .catch(function() { lvTurnstileSiteKey = ''; return ''; });
    return lvTurnstileConfigPromise;
  }

  function waitForTurnstileApi() {
    return new Promise(function(resolve, reject) {
      if (window.turnstile) { resolve(); return; }
      var started = Date.now();
      var timer = setInterval(function() {
        if (window.turnstile) { clearInterval(timer); resolve(); }
        else if (Date.now() - started > 10000) { clearInterval(timer); reject(new Error('TURNSTILE_LOAD_TIMEOUT')); }
      }, 100);
    });
  }

  function resetLinkvertiseTurnstile() {
    try { if (window.turnstile && lvTurnstileWidgetId !== null) window.turnstile.remove(lvTurnstileWidgetId); } catch(e) {}
    lvTurnstileWidgetId = null;
    var wrap = document.getElementById('adwall-turnstile-wrap');
    if (wrap) wrap.innerHTML = '';
  }

  function setTurnstileMessage(msg) {
    var el = document.getElementById('adwall-turnstile-msg');
    if (el) el.textContent = msg || '';
  }

  function renderLinkvertiseTurnstile() {
    resetLinkvertiseTurnstile();
    setTurnstileMessage('Loading security check...');
    Promise.all([loadTurnstileConfig(), waitForTurnstileApi()])
      .then(function(results) {
        var siteKey = results[0];
        var wrap = document.getElementById('adwall-turnstile-wrap');
        if (!lvPendingFinalize || !wrap) return;
        if (!siteKey) { setTurnstileMessage('Security check is unavailable. Please try again in a moment.'); return; }
        setTurnstileMessage('');
        lvTurnstileWidgetId = window.turnstile.render(wrap, {
          sitekey: siteKey, theme: 'dark',
          callback: function(token) {
            if (!lvPendingFinalize || !token) return;
            setTurnstileMessage('Issuing your key...');
            doLinkvertiseClaim(lvPendingFinalize.hash, token, lvPendingFinalize.nonce || '', lvPendingFinalize.returnReferrer || '', lvPendingFinalize.clientElapsedMs || 0, lvPendingFinalize.claimProof || '', lvPendingFinalize.returnSignals || {});
          },
          'error-callback': function() { setTurnstileMessage('Security check failed. Please try again.'); resetLinkvertiseTurnstile(); renderLinkvertiseTurnstile(); },
          'expired-callback': function() { setTurnstileMessage('Security check expired. Please complete it again.'); resetLinkvertiseTurnstile(); renderLinkvertiseTurnstile(); }
        });
      })
      .catch(function() { setTurnstileMessage('Security check could not load. Please refresh and try again.'); });
  }

  function finalizeLinkvertiseWithTurnstile(hash, nonce, returnReferrer, clientElapsedMs, claimProof, returnSignals) {
    openModal();
    lvPendingFinalize = { hash: hash, nonce: nonce || '', returnReferrer: returnReferrer || '', clientElapsedMs: clientElapsedMs || 0, claimProof: claimProof || '', returnSignals: returnSignals || collectLinkvertiseReturnSignals() };
    modalShow('finalize');
    renderLinkvertiseTurnstile();
  }

  function startLinkvertiseSameTab() {
    modalShow('waiting');
    setWaitingCopy('Opening Linkvertise', 'You will return here automatically after completing the Linkvertise steps.');
    fetch(API + '/adwall/linkvertise/init', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
      body: '{}'
    })
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (!data || !data.nonce || !data.claimProof) { showModalErr((data && data.message) || 'Could not start. Please try again.'); return; }
      storeLinkvertiseActiveClaim(data);
      window.location.href = LINKVERTISE_URL;
    })
    .catch(function() { showModalErr('Network error. Please try again.'); });
  }

  function attachLinkvertiseReturnRelayListener() {
    if (lvReturnRelayListenerAttached) return;
    lvReturnRelayListenerAttached = true;
    window.addEventListener('storage', function(e) {
      if (e.key !== LS_LV_RETURN || !e.newValue) return;
      var relay; try { relay = JSON.parse(e.newValue); } catch(ex) { return; }
      if (!relay || !relay.nonce || !relay.hash) return;
      var stored = lvParentClaims[relay.nonce];
      if ((!stored || !stored.claimProof) && relay.nonce) { try { stored = JSON.parse(localStorage.getItem(LS_LV_ACTIVE) || 'null'); } catch(ex) {} }
      var totalAgeMs = stored && stored.startedAt ? Math.max(0, Date.now() - stored.startedAt) : null;
      if (!stored || !stored.claimProof) return;
      try { localStorage.removeItem(LS_LV_RETURN); } catch(ex) {}
      doLinkvertiseClaim(relay.hash, '', relay.nonce, relay.referrer || 'https://linkvertise.com/', totalAgeMs || 0, stored.claimProof, { returnRelay: true, returnUserActivation: !!relay.userActivation, returnHistoryLength: relay.historyLength || 0, returnVisibilityState: relay.visibilityState || '', returnWebdriver: !!relay.webdriver, parentHistoryLength: history.length, parentVisibilityState: document.visibilityState || '', parentWebdriver: !!navigator.webdriver });
    });
  }

  function attachLinkvertiseReturnResultListener(nonce) {
    if (lvReturnResultListenerAttached || !nonce) return;
    lvReturnResultListenerAttached = true;
    window.addEventListener('storage', function(e) {
      if (e.key !== LS_LV_RESULT || !e.newValue) return;
      var result; try { result = JSON.parse(e.newValue); } catch(ex) { return; }
      if (!result || result.nonce !== nonce) return;
      openModal(); modalShow('waiting');
      if (result.status === 'success') {
        if (result.key) {
          document.getElementById('adwall-key-display').textContent = result.key;
          try { sessionStorage.setItem(SS_KEY, result.key); } catch(ex) {}
          document.title = 'Key ready - Project Real';
          modalShow('done');
        } else { setWaitingCopy('Key ready in your original tab', 'Return to the first Project Real tab to copy your key.'); }
      } else if (result.status === 'limit') {
        setWaitingCopy('Daily limit reached', 'Return to the original Project Real tab to see the current status.');
      } else {
        setWaitingCopy('Verification did not complete', 'Return to the original Project Real tab and try again from there.');
      }
    });
  }

  function setupResultListener() {
    try { localStorage.setItem(LS_WAITING, '1'); } catch(e) {}
    _storageListener = function(e) {
      if (e.key !== LS_RESULT || !e.newValue) return;
      var data; try { data = JSON.parse(e.newValue); } catch(ex) { return; }
      teardownWaiting();
      try { localStorage.removeItem(LS_RESULT); } catch(ex) {}
      if (data.provider === 'worink') doClaim(data.token);
    };
    window.addEventListener('storage', _storageListener);
  }

  function doClaim(wt) {
    openModal(); modalShow('waiting');
    fetch(API + '/adwall/worink/claim', {
      method: 'POST', credentials: 'include',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
      body: JSON.stringify({ wt: wt })
    })
    .then(function(r) { return r.json(); })
    .then(function(data) {
      if (data && data.key) {
        document.getElementById('adwall-key-display').textContent = data.key;
        try { sessionStorage.setItem(SS_KEY, data.key); } catch(e) {}
        modalShow('done');
        if (sessionFlag) tryAutoRedeem(data.key);
      } else if (data && data.error === 'DAILY_LIMIT_REACHED') {
        modalShow('limit');
      } else {
        showModalErr((data && data.message) || 'Something went wrong. Please try again.');
      }
    })
    .catch(function() { showModalErr('Network error. Please try again.'); });
  }

  function handleReturnFromAdwall(provider, token) {
    history.replaceState(null, '', window.location.pathname);
    if (provider === 'linkvertise') {
      var claimState = null;
      var returnSignals = collectLinkvertiseReturnSignals();
      try { claimState = JSON.parse(sessionStorage.getItem(SS_LV_CLAIM) || 'null'); } catch(e) {}
      if (!claimState || !claimState.nonce) { try { claimState = JSON.parse(localStorage.getItem(LS_LV_ACTIVE) || 'null'); } catch(e) {} }
      if (claimState && claimState.nonce && claimState.claimProof && (Date.now() - (claimState.startedAt || claimState.ts || Date.now())) < 600000) {
        openModal(); modalShow('waiting');
        setWaitingCopy('Finalizing your key', 'Project Real is verifying your completed Linkvertise step.');
        doLinkvertiseClaim(token, '', claimState.nonce, document.referrer || '', Math.max(0, Date.now() - (claimState.startedAt || claimState.ts || Date.now())), claimState.claimProof, returnSignals);
        return;
      }
      if ((document.referrer || '').toLowerCase().indexOf('linkvertise.com') !== -1) {
        var activeClaim = null;
        try { activeClaim = JSON.parse(localStorage.getItem(LS_LV_ACTIVE) || 'null'); } catch(e) {}
        openModal(); modalShow('waiting');
        if (activeClaim && activeClaim.nonce) {
          attachLinkvertiseReturnResultListener(activeClaim.nonce);
          try {
            localStorage.setItem(LS_LV_RETURN, JSON.stringify({ nonce: activeClaim.nonce, hash: token, referrer: document.referrer || '', userActivation: !!returnSignals.userActivation, historyLength: returnSignals.historyLength || 0, visibilityState: returnSignals.visibilityState || '', webdriver: !!returnSignals.webdriver, ts: Date.now() }));
            setWaitingCopy('Finishing in the original tab', 'Your key is being issued in the first Project Real tab. You can switch back now.');
          } catch(e) {
            setWaitingCopy('Return to the original Project Real tab', 'Your browser blocked automatic status sync. The first Project Real tab will continue.');
          }
        } else {
          setWaitingCopy('Return to the original Project Real tab', 'The first Project Real tab will finish your key if the ad session is still active.');
        }
        return;
      }
      openModal();
      showModalErr('Session expired or invalid. Please click the button again to start over.');
      return;
    }
    openModal();
    if (provider === 'worink') doClaim(token);
  }

  window.adwallStart = function(provider) {
    if (provider === 'worink') {
      modalShow('waiting');
      fetch(API + '/adwall/worink/init', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrf() },
        body: '{}'
      })
      .then(function(r) { return r.json(); })
      .then(function(data) {
        if (!data || !data.url) { showModalErr((data && data.message) || 'Could not start. Please try again.'); return; }
        window.open(data.url, '_blank');
      })
      .catch(function() { showModalErr('Network error. Please try again.'); });
    } else if (provider === 'linkvertise') {
      startLinkvertiseSameTab();
    }
  };

  document.addEventListener('DOMContentLoaded', function() {
    if (sessionFlag) {
      var guestEl = document.getElementById('adwall-done-guest');
      var dashEl  = document.getElementById('adwall-done-dashboard');
      if (guestEl) guestEl.style.display = 'none';
      if (dashEl)  dashEl.style.display  = '';
    }

    var params  = new URLSearchParams(window.location.search);
    var wt      = params.get('wt');
    var lvHash  = params.get('hash');

    if (wt)          handleReturnFromAdwall('worink', wt);
    else if (lvHash) handleReturnFromAdwall('linkvertise', lvHash);

    var openBtn = document.getElementById('get-free-btn');
    if (openBtn) {
      openBtn.addEventListener('click', function(e) {
        e.preventDefault();
        if (!sessionFlag) { location.href = '/login?next=/license'; return; }
        openModal();
      });
    }

    var closeBtn = document.getElementById('adwall-close');
    if (closeBtn) closeBtn.addEventListener('click', adwallCloseModal);

    document.addEventListener('keydown', function(e) {
      if (e.key !== 'Escape') return;
      var m = document.getElementById('adwall-modal');
      if (m && m.style.display !== 'none') {
        var currentState = MODAL_STATES.find(function(id) { var el = document.getElementById('modal-' + id); return el && el.style.display !== 'none'; });
        if (currentState !== 'done') adwallCloseModal();
      }
    });

    var newKeyBtn = document.getElementById('adwall-new-key-btn');
    if (newKeyBtn) {
      newKeyBtn.addEventListener('click', function() {
        try { sessionStorage.removeItem(SS_KEY); } catch(e) {}
        var msgEl = document.getElementById('adwall-auto-redeem-msg');
        if (msgEl) { msgEl.style.display = 'none'; msgEl.textContent = ''; }
        modalShow('pick');
      });
    }

    var copyBtn = document.getElementById('adwall-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', function() {
        var key = document.getElementById('adwall-key-display').textContent;
        var btn = this;
        navigator.clipboard.writeText(key).then(function() {
          btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M2.5 7.5l3 3 6-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
          setTimeout(function() { btn.innerHTML = '<svg width="14" height="14" viewBox="0 0 14 14" fill="none"><rect x="4" y="4" width="8" height="8" rx="1.5" stroke="currentColor" stroke-width="1.2"/><path d="M2 10V3a1 1 0 0 1 1-1h7" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>'; }, 2000);
        });
      });
    }
  });
})();
