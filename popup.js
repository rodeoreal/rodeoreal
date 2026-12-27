/*!
 * rodeo-popup.js — 로데오부동산 추천·급매 카드 팝업 (sanggalab.com / maemul.sanggalab.com 공용)
 *
 * 붙이는 법 (각 사이트 </body> 바로 앞, 한 줄):
 *   <script src="/rodeo-popup.js" data-config="/popup-config.json" defer></script>
 *   <link rel="stylesheet" href="/rodeo-popup.css">   ← <head> 안
 *
 * 설정은 popup-config.json 한 장으로 합니다.
 *   enabled: false  → 팝업 완전히 끔 (사이트는 그대로)
 *   delayMs         → 페이지가 다 뜬 뒤 몇 ms 후에 띄울지
 *   dismissDays     → '오늘 하루 보지 않기'를 누르면 며칠 동안 안 볼지 (1 = 다음 날 0시까지)
 *   items[]         → 최대 2건. { badge, title, cond, tag, url, id }
 *                     url 안에 ?open=매물ID 가 있으면 maemul 매물 카드를 바로 펼쳐 준다.
 *
 * 동작 규칙
 *   - 한 방문(탭)에 한 번만 띄웁니다 (sessionStorage).
 *   - 화면을 덮는 배경은 아래쪽만 옅게 어둡고, 누르면 닫힙니다. ESC·✕ 로도 닫힙니다.
 *   - 매물 내용은 JS로만 그리므로 검색엔진 HTML에는 아무것도 들어가지 않습니다.
 */
(function () {
  'use strict';
  if (window.__rodeoPopupLoaded) return;
  window.__rodeoPopupLoaded = true;

  var script = document.currentScript;
  var CONFIG_URL = (script && script.getAttribute('data-config')) || '/popup-config.json';
  var LS_DISMISS = 'rodeoPopup.dismissedUntil';
  var SS_SHOWN = 'rodeoPopup.shown';
  var DAY = 24 * 60 * 60 * 1000;

  var cfg = null;
  var items = [];
  var root = null;

  function read(kind, key) {
    try { var s = window[kind]; return s ? s.getItem(key) : null; } catch (e) { return null; }
  }
  function write(kind, key, val) {
    try { var s = window[kind]; if (s) s.setItem(key, val); } catch (e) {}
  }

  function track(name, params) {
    try { if (typeof window.trackEvent === 'function') window.trackEvent(name, params || {}); } catch (e) {}
    try { if (window.dataLayer && window.dataLayer.push) window.dataLayer.push(Object.assign({ event: name }, params || {})); } catch (e) {}
  }

  function isDismissed() {
    var until = Number(read('localStorage', LS_DISMISS) || 0);
    return until > Date.now();
  }
  function dismissForDays() {
    var days = Number(cfg && cfg.dismissDays) || 1;
    var d = new Date();
    d.setHours(24, 0, 0, 0); // 다음 날 0시
    if (days > 1) d.setTime(d.getTime() + (days - 1) * DAY);
    write('localStorage', LS_DISMISS, String(d.getTime()));
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function badgeClass(badge) {
    if (badge === '급매') return 'rp-badge rp-badge--urgent';
    if (badge === '추천') return 'rp-badge rp-badge--rec';
    return 'rp-badge rp-badge--default';
  }

  // 조건 줄: 숫자만 진하게 (보 5,000 / 월 300 …)
  function condNode(text) {
    var p = el('p', 'rp-cond');
    String(text || '').split(/(\d[\d,.]*)/).forEach(function (part, i) {
      if (!part) return;
      if (i % 2 === 1) p.appendChild(el('b', null, part));
      else p.appendChild(document.createTextNode(part));
    });
    return p;
  }

  var ICON_X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  var ICON_CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  var ICON_CAL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/></svg>';

  function build() {
    root = el('div');
    root.id = 'rodeo-popup';
    // Netlify 무료 배지(오른쪽 아래 고정)가 있는 사이트에서는 PC 카드가 배지에 가리지 않게 위로 올린다 (popup.css)
    if (document.querySelector('script[src*="/.netlify/scripts/hud"], #nl-badge-frame, #nl-hud-frame')) {
      root.classList.add('rp-has-netlify-badge');
    }

    var backdrop = el('div', 'rp-backdrop');
    backdrop.setAttribute('data-rp-close', 'backdrop');
    backdrop.setAttribute('aria-hidden', 'true');

    var card = el('section', 'rp-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'false');
    card.setAttribute('aria-labelledby', 'rp-heading');
    card.tabIndex = -1;

    var head = el('div', 'rp-head');
    var titles = el('div');
    if (cfg.brand) titles.appendChild(el('p', 'rp-brand', cfg.brand));
    var heading = el('h2', 'rp-heading', cfg.heading || '이번 주 추천·급매');
    heading.id = 'rp-heading';
    titles.appendChild(heading);
    head.appendChild(titles);

    var closeBtn = el('button', 'rp-close');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '팝업 닫기');
    closeBtn.setAttribute('data-rp-close', 'x');
    closeBtn.innerHTML = ICON_X;
    head.appendChild(closeBtn);
    card.appendChild(head);

    var list = el('div', 'rp-list');
    items.forEach(function (it) {
      var a = el('a', 'rp-item');
      a.href = it.url;
      if (it.id !== undefined) a.setAttribute('data-rp-id', String(it.id));
      a.setAttribute('data-ga', 'popup_detail');
      if (it.id !== undefined) a.setAttribute('data-ga-id', String(it.id));

      var top = el('div', 'rp-item-top');
      if (it.badge) top.appendChild(el('span', badgeClass(it.badge), it.badge));
      if (it.tag) top.appendChild(el('span', 'rp-tag', it.tag));
      var more = el('span', 'rp-more');
      more.innerHTML = '자세히 보기' + ICON_CHEV;
      top.appendChild(more);
      a.appendChild(top);

      a.appendChild(el('p', 'rp-title', it.title));
      a.appendChild(condNode(it.cond));

      a.addEventListener('click', function (e) { onItemClick(e, a, it); });
      list.appendChild(a);
    });
    card.appendChild(list);

    var foot = el('div', 'rp-foot');
    var dayoff = el('button', 'rp-dayoff');
    dayoff.type = 'button';
    dayoff.setAttribute('data-rp-close', 'day');
    dayoff.innerHTML = ICON_CAL + '<span>오늘 하루 보지 않기</span>';
    foot.appendChild(dayoff);
    foot.appendChild(el('span', 'rp-note', cfg.note || '매주 갱신 · 가격 단위 만원'));
    card.appendChild(foot);

    root.appendChild(backdrop);
    root.appendChild(card);
    root.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-rp-close]') : null;
      if (!t) return;
      var how = t.getAttribute('data-rp-close');
      if (how === 'day') dismissForDays();
      closePopup(how);
    });

    document.body.appendChild(root);
  }

  function onKey(e) {
    if (e.key === 'Escape' || e.key === 'Esc') closePopup('esc');
  }

  function show() {
    if (root) return;
    build();
    write('sessionStorage', SS_SHOWN, '1');
    void root.offsetWidth; // 열림 전환을 위해 한 번 강제로 그린다
    root.classList.add('is-open');
    document.addEventListener('keydown', onKey);
    track('popup_view', { popup_items: items.map(function (i) { return i.id || ''; }).join(',') });
  }

  function closePopup(how) {
    if (!root) return;
    var r = root;
    root = null;
    document.removeEventListener('keydown', onKey);
    r.classList.remove('is-open');
    setTimeout(function () { if (r.parentNode) r.parentNode.removeChild(r); }, 260);
    if (how !== 'day') track('popup_close', { how: how || '' });
  }

  // 같은 사이트(maemul) 안에서 ?open=ID 링크를 누르면, 페이지를 다시 읽지 않고 그 매물을 펼친다
  function onItemClick(e, a, it) {
    track('popup_detail', { listing_id: it.id ? String(it.id) : '', url: it.url });
    closePopup('detail');
    var u;
    try { u = new URL(a.href, location.href); } catch (err) { return; }
    var m = u.search.match(/[?&]open=(\d+)/);
    if (!m || u.origin !== location.origin) return;
    var target = document.querySelector('.item[data-id="' + m[1] + '"]');
    if (!target) return;
    e.preventDefault();
    if (target.tagName === 'DETAILS') target.open = true;
    try { history.replaceState(null, '', '?open=' + m[1] + (u.hash || '')); } catch (err) {}
    setTimeout(function () { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 60);
  }

  // maemul.sanggalab.com/?open=19 처럼 들어오면 해당 매물 카드를 펼쳐서 보여 준다
  function openFromQuery() {
    var m = location.search.match(/[?&]open=(\d+)/);
    if (!m) return;
    var target = document.querySelector('.item[data-id="' + m[1] + '"]');
    if (target && target.tagName === 'DETAILS') {
      target.open = true;
      setTimeout(function () { target.scrollIntoView({ block: 'start' }); }, 120);
    }
  }

  function boot() {
    openFromQuery();
    if (cfg.enabled === false || !items.length) return;
    if (isDismissed() || read('sessionStorage', SS_SHOWN)) return;
    var delay = Math.max(0, Number(cfg.delayMs) || 0);
    setTimeout(function () {
      if (isDismissed() || read('sessionStorage', SS_SHOWN)) return;
      show();
    }, delay);
  }

  fetch(CONFIG_URL, { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(function (c) {
      cfg = c || {};
      items = (Array.isArray(cfg.items) ? cfg.items : [])
        .filter(function (it) { return it && it.url && it.title; })
        .slice(0, 2);
      if (document.readyState === 'complete') boot();
      else window.addEventListener('load', boot, { once: true });
    })
    .catch(function (err) {
      // 설정을 못 읽어도 사이트에는 아무 영향이 없다 (팝업만 안 뜸)
      if (window.console && console.warn) console.warn('[rodeo-popup] 설정을 읽지 못했습니다:', err && err.message);
    });
})();
