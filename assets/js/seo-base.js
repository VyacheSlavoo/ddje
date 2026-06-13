/* Canonical, Open Graph и schema.org — домен из BetoConfig.siteUrl или location.origin */
(function () {
  'use strict';

  const LEGACY_HOSTS = ['betoplus.ru'];

  function isLegacyHost(url) {
    return LEGACY_HOSTS.some((h) => url.indexOf(h) !== -1);
  }

  function absUrl(value) {
    if (!value) return window.BetoSiteUrl('/');
    if (/^https?:\/\//i.test(value)) {
      const configured = (window.BetoConfig?.siteUrl || '').replace(/\/$/, '');
      if (configured && value.startsWith(configured)) return value;
      if (isLegacyHost(value)) {
        try {
          const u = new URL(value);
          return window.BetoSiteUrl(u.pathname + u.search + u.hash);
        } catch (e) {
          return value;
        }
      }
      return value;
    }
    return window.BetoSiteUrl(value);
  }

  function patchHead() {
    const canonical = document.querySelector('link[rel="canonical"]');
    if (canonical) {
      const href = canonical.getAttribute('href');
      if (href) canonical.setAttribute('href', absUrl(href));
    }

    document.querySelectorAll('meta[property="og:url"], meta[property="og:image"]').forEach((el) => {
      const content = el.getAttribute('content');
      if (content) el.setAttribute('content', absUrl(content));
    });
  }

  function patchValue(key, val) {
    if (typeof val !== 'string') return val;
    if (isLegacyHost(val)) return absUrl(val);
    if (val.startsWith('/')) return absUrl(val);
    return val;
  }

  function walkJson(node) {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walkJson);
      return;
    }
    for (const key of Object.keys(node)) {
      const val = node[key];
      if (typeof val === 'string' && (key === 'url' || key === 'image' || key === 'item' || key === 'target' || key === '@id')) {
        node[key] = patchValue(key, val);
      } else if (typeof val === 'object') {
        walkJson(val);
      }
    }
  }

  function patchJsonLd() {
    document.querySelectorAll('script[type="application/ld+json"]').forEach((script) => {
      const raw = script.textContent;
      if (!raw) return;
      try {
        const data = JSON.parse(raw);
        walkJson(data);
        script.textContent = JSON.stringify(data);
      } catch (e) {
        LEGACY_HOSTS.forEach((host) => {
          raw = raw.replace(new RegExp('https?:\\/\\/' + host.replace(/\./g, '\\.'), 'gi'), window.BetoSiteUrl(''));
        });
        script.textContent = raw;
      }
    });
  }

  function run() {
    if (typeof window.BetoSiteUrl !== 'function') return;
    patchHead();
    patchJsonLd();
  }

  run();
})();
