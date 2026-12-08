(function () {
  'use strict';

  var SCRIPT_TAG =
    document.currentScript ||
    document.querySelector('script[data-site-id][data-host]');
  var SITE_ID = SCRIPT_TAG ? SCRIPT_TAG.getAttribute('data-site-id') : null;
  var API_HOST = SCRIPT_TAG ? SCRIPT_TAG.getAttribute('data-host') || '' : '';
  var STORAGE_KEY = 'slt_vid';
  var SESSION_KEY = 'slt_sid';
  var LANDING_KEY = 'slt_landing';
  var HONEYPOT_FIELD = 'hp';
  var UTM_KEYS = [
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_term',
    'utm_content',
  ];

  if (!SITE_ID) {
    console.warn('[SLT Tracker] Atributo data-site-id faltante.');
    return;
  }

  function isBot() {
    try {
      if (navigator.webdriver) return true;
      var ua = (navigator.userAgent || '').toLowerCase();
      if (/bot|crawl|spider|slurp|mediapartners|facebookexternalhit|headless|phantom|selenium|puppeteer/i.test(ua)) {
        return true;
      }
      if (window.callPhantom || window._phantom || window.__nightmare) return true;
    } catch (e) {}
    return false;
  }

  if (isBot()) return;

  function generateUUID() {
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function getVisitorId() {
    var vid = null;
    try {
      vid = localStorage.getItem(STORAGE_KEY);
      if (!vid) {
        vid = generateUUID();
        localStorage.setItem(STORAGE_KEY, vid);
      }
    } catch (e) {
      vid = generateUUID();
    }
    return vid;
  }

  function getSessionId() {
    try {
      var sid = sessionStorage.getItem(SESSION_KEY);
      if (!sid) {
        sid = generateUUID();
        sessionStorage.setItem(SESSION_KEY, sid);
      }
      return sid;
    } catch (e) {
      return generateUUID();
    }
  }

  function getLandingUrl() {
    try {
      var landing = sessionStorage.getItem(LANDING_KEY);
      if (!landing) {
        landing = window.location.href;
        sessionStorage.setItem(LANDING_KEY, landing);
      }
      return landing;
    } catch (e) {
      return window.location.href;
    }
  }

  function getUtm() {
    var out = {};
    try {
      var params = new URLSearchParams(window.location.search);
      for (var i = 0; i < UTM_KEYS.length; i++) {
        var value = params.get(UTM_KEYS[i]);
        if (value) out[UTM_KEYS[i]] = value.slice(0, 200);
      }
    } catch (e) {}
    return out;
  }

  function hashString(input) {
    var hash = 2166136261;
    for (var i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return ('00000000' + (hash >>> 0).toString(16)).slice(-8);
  }

  function canvasSignal() {
    try {
      var canvas = document.createElement('canvas');
      canvas.width = 200;
      canvas.height = 40;
      var ctx = canvas.getContext('2d');
      if (!ctx) return '';
      ctx.textBaseline = 'top';
      ctx.font = '14px Arial';
      ctx.fillStyle = '#f60';
      ctx.fillRect(0, 0, 100, 20);
      ctx.fillStyle = '#069';
      ctx.fillText('SLT-fp-ñ-λ-😀', 2, 2);
      return canvas.toDataURL().slice(-80);
    } catch (e) {
      return '';
    }
  }

  var cachedFingerprint = null;

  function getFingerprint() {
    if (cachedFingerprint) return cachedFingerprint;
    try {
      var nav = navigator;
      var languages = Array.isArray(nav.languages) ? nav.languages.join(',') : '';
      var timezone = '';
      try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
      } catch (e) {}

      var signals = [
        nav.userAgent || '',
        nav.language || '',
        languages,
        nav.platform || '',
        nav.hardwareConcurrency || '',
        nav.deviceMemory || '',
        screen.width || '',
        screen.height || '',
        screen.colorDepth || '',
        window.devicePixelRatio || '',
        new Date().getTimezoneOffset(),
        timezone,
        canvasSignal(),
      ].join('|');

      cachedFingerprint = 'fp_' + hashString(signals) + hashString('slt|' + signals);
      return cachedFingerprint;
    } catch (e) {
      return '';
    }
  }

  function getContext() {
    var utm = getUtm();
    return {
      visitorId: getVisitorId(),
      siteId: SITE_ID,
      fingerprint: getFingerprint(),
      pageUrl: window.location.href,
      pageTitle: document.title || '',
      referrer: document.referrer || '',
      landingUrl: getLandingUrl(),
      utm: utm,
    };
  }

  function sendEvent(eventType, customData) {
    var visitorId = getVisitorId();
    var utm = getUtm();
    var payload = {
      site_id: SITE_ID,
      visitor_id: visitorId,
      event_type: eventType || 'pageview',
      url: window.location.href,
      contact_id: (customData && customData.contact_id) || null,
      referrer: document.referrer || null,
      landing_url: getLandingUrl(),
      utm_source: utm.utm_source || null,
      utm_medium: utm.utm_medium || null,
      utm_campaign: utm.utm_campaign || null,
      utm_term: utm.utm_term || null,
      utm_content: utm.utm_content || null,
      fingerprint: getFingerprint() || null,
      metadata: Object.assign(
        {
          session_id: getSessionId(),
          page_title: document.title || '',
          screen: (screen.width || 0) + 'x' + (screen.height || 0),
          viewport: (window.innerWidth || 0) + 'x' + (window.innerHeight || 0),
          event_kind: eventType || 'pageview',
        },
        (customData && customData.metadata) || {}
      ),
      conversion_name: (customData && customData.name) || null,
      conversion_value:
        customData && typeof customData.value === 'number' ? customData.value : null,
      hp: (customData && customData.hp) || '',
    };

    var endpoint = (API_HOST ? API_HOST.replace(/\/$/, '') : '') + '/api/track';
    var dataStr = JSON.stringify(payload);

    if (navigator.sendBeacon) {
      var blob = new Blob([dataStr], { type: 'text/plain;charset=UTF-8' });
      navigator.sendBeacon(endpoint, blob);
    } else {
      fetch(endpoint, {
        method: 'POST',
        mode: 'cors',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: dataStr,
        keepalive: true,
      }).catch(function (err) {
        console.error('[SLT Tracker] Error:', err);
      });
    }
  }

  // ------------------------------------------------------------------
  // SPA Navigation tracking (history.pushState / replaceState / popstate)
  // ------------------------------------------------------------------
  var lastUrl = window.location.href;
  var originalPushState = history.pushState;
  var originalReplaceState = history.replaceState;

  history.pushState = function () {
    originalPushState.apply(this, arguments);
    handleRouteChange();
  };

  history.replaceState = function () {
    originalReplaceState.apply(this, arguments);
    handleRouteChange();
  };

  window.addEventListener('popstate', handleRouteChange);

  function handleRouteChange() {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      // Pequeño delay para que el DOM se actualice en frameworks SPA
      setTimeout(function () {
        sendEvent('pageview');
      }, 0);
    }
  }

  // ------------------------------------------------------------------
  // Clics y formularios propios del sitio (etiqueta de conversión)
  // El servidor decide si la acción cuenta como conversión según las
  // reglas configuradas en SLT → Pixel & Tracking. Aquí solo se capta
  // la acción; nunca se envían valores de campos del formulario.
  // ------------------------------------------------------------------
  function describeElement(el) {
    if (!el || !el.tagName) return '';
    var desc = el.tagName.toLowerCase();
    if (el.id) desc += '#' + el.id;
    if (el.className && typeof el.className === 'string') {
      var classes = el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3);
      if (classes.length) desc += '.' + classes.join('.');
    }
    return desc.slice(0, 200);
  }

  function elementText(el) {
    var text =
      (el && (el.innerText || el.textContent || el.value || el.getAttribute('aria-label'))) || '';
    return String(text).trim().replace(/\s+/g, ' ').slice(0, 120);
  }

  var clickTrackedSelectors = [
    'a',
    'button',
    '[role="button"]',
    'input[type="submit"]',
    'input[type="button"]',
    '[data-slt-track-click]',
    '[data-slt-conversion]',
    '.slt-track-click',
  ];

  function handleClick(e) {
    var target = e.target;
    if (!target || !target.closest) return;
    var el = target.closest(clickTrackedSelectors.join(','));
    if (!el) return;

    // El botón submit dentro de un formulario se capta como form_submit,
    // no como clic, para no duplicar la conversión.
    var type = (el.getAttribute('type') || '').toLowerCase();
    if (el.closest('form') && (type === 'submit' || (el.tagName === 'BUTTON' && !type))) {
      return;
    }

    var conversionName = el.getAttribute('data-slt-conversion');
    var eventType =
      el.getAttribute('data-slt-track-type') ||
      (conversionName ? 'conversion' : 'click');

    sendEvent(eventType, {
      name: conversionName || el.getAttribute('data-slt-track-name') || undefined,
      metadata: {
        element_text: elementText(el),
        element_selector: describeElement(el),
        href: el.href || el.getAttribute('href') || '',
      },
    });
  }

  document.addEventListener('click', handleClick, true);

  function handleFormSubmit(e) {
    var form = e.target;
    if (!form || form.tagName !== 'FORM') return;

    var conversionName = form.getAttribute('data-slt-conversion');
    sendEvent(conversionName ? 'conversion' : 'form_submit', {
      name: conversionName || undefined,
      metadata: {
        form_id: form.id || '',
        form_name: form.getAttribute('name') || '',
        form_action: form.action || form.getAttribute('action') || '',
        form_selector: describeElement(form),
        form_method: (form.getAttribute('method') || 'get').toLowerCase(),
        element_text: e.submitter ? elementText(e.submitter) : '',
      },
    });
  }

  document.addEventListener('submit', handleFormSubmit, true);

  // ------------------------------------------------------------------
  // API pública
  // ------------------------------------------------------------------
  window.slt = window.slt || {
    track: function (eventType, data) {
      sendEvent(eventType, data);
    },
    getVisitorId: getVisitorId,
    getSessionId: getSessionId,
    getFingerprint: getFingerprint,
    getContext: getContext,
    siteId: SITE_ID,
    // Permite añadir selectores personalizados
    addClickTrackSelector: function (selector) {
      if (clickTrackedSelectors.indexOf(selector) === -1) {
        clickTrackedSelectors.push(selector);
      }
    },
  };

  // ------------------------------------------------------------------
  // Inicialización
  // ------------------------------------------------------------------
  if (document.readyState === 'complete') {
    sendEvent('pageview');
  } else {
    window.addEventListener('load', function () {
      sendEvent('pageview');
    });
  }
})();