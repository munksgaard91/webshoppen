/* Webshoppen – frontend. Vanilla JS, hash-routing. Al data hentes via api().
 * Medarbejdere får topmenu (Overblik, Min profil). Admin får sidepanel med admin-sider. */
(function () {
  'use strict';

  var C = window.WEBSHOP_CONFIG || {};
  // ?demo virker kun lokalt – på live-siden ville det logge en rigtig bruger ud
  var LOKAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var DEMO = !C.API_URL || (LOKAL && /[?&]demo\b/.test(location.search));
  var app = document.getElementById('app');
  var modalRoot = document.getElementById('modal-root');

  var S = null;       // brugerens state
  var A = null;       // admin-state (hentes kun når admin åbner admin-sider)
  var session = null; // { token } eller { email } i demo
  var ui = { profilFane: 'bestillinger', bestFilter: 'ny', postType: 'alle', postPerson: '', mdkAaben: {} };

  var MAANEDER = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'];
  var TYPER = {
    optjent: 'Optjent', koeb: 'Køb', gave: 'Gave givet', gave_modtaget: 'Gave modtaget',
    projekt: 'Event', refusion: 'Refusion', justering: 'Justering',
    hjul: "Feelin' Lucky?", gevinst: 'Gevinst', donation: 'Webcoins doneret', donation_modtaget: 'Webcoins modtaget'
  };

  // ---------- Hjælpere ----------

  function store(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v);
    } catch (e) { return null; }
  }
  function esc(s) {
    return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(n) { return Math.round(Number(n) || 0).toLocaleString('da-DK'); }
  // Kr rundes altid op til hele kroner (beløb til RAB)
  function kr(n) { return 'kr ' + fmt(Math.ceil(Number(n) - 1e-9)); }
  // Webcoins skrives altid helt ud.
  function enhed(n) { return Math.abs(Math.round(Number(n) || 0)) === 1 ? 'Webcoin' : 'Webcoins'; }
  function wc(n) { return fmt(n) + ' ' + enhed(n); }
  function wcSmall(n) { return fmt(n) + ' <small>' + enhed(n) + '</small>'; }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }
  function fornavn(n) { return String(n || '').split(' ')[0]; }
  function initialerAf(navn) { return String(navn || '?').split(' ').map(function (x) { return x[0]; }).join('').slice(0, 2).toUpperCase(); }
  function dato(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short' }) + ' · ' + d.toLocaleTimeString('da-DK', { hour: '2-digit', minute: '2-digit' });
  }
  // Optjening har kun en dato (fra kildearket), intet klokkeslæt
  function postDato(p) {
    if (p.type !== 'optjent') return dato(p.tid);
    var d = new Date(p.tid);
    return isNaN(d) ? '' : d.toLocaleDateString('da-DK', { day: 'numeric', month: 'short' });
  }
  function maanedLabel(key) {
    var p = String(key).split('-');
    return cap(MAANEDER[Number(p[1]) - 1] || '') + ' ' + p[0];
  }
  function hilsen() {
    var h = new Date().getHours();
    if (h < 5) return 'Godnat';
    if (h < 9) return 'Godmorgen';
    if (h < 12) return 'Godformiddag';
    if (h < 18) return 'God eftermiddag';
    return 'Godaften';
  }
  function beloebCell(b) {
    var cls = b > 0 ? 'plus' : b < 0 ? 'minus' : 'zero';
    return '<span class="' + cls + ' num">' + (b > 0 ? '+' : '') + wc(b) + '</span>';
  }
  // Profilbillede ud fra initialer (Config BILLEDE_URL). Billedet lægger sig over initialerne;
  // findes det ikke (onerror), fjernes det, og initialerne står tilbage.
  function fotoUrl(ini) {
    var p = S && S.billedeUrl;
    if (!p || !ini) return '';
    return p.replace(/\{ini\}/g, String(ini).toLowerCase()).replace(/\{INI\}/g, String(ini).toUpperCase());
  }
  function pAvatar(ini, tekst, cls) {
    // Ekstra modtagere (EKS1 …, ikke brugere): intet foto, neutralt ikon i stedet for "EKS1"
    if (/^EKS\d+$/.test(String(ini || ''))) return '<span class="' + cls + '">👤</span>';
    var url = fotoUrl(ini);
    return '<span class="' + cls + (url ? ' has-img' : '') + '">' + esc(tekst) +
      (url ? '<img src="' + esc(url) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : '') + '</span>';
  }
  function avatar(me, lg) {
    var c = 'avatar' + (lg ? ' lg' : '');
    // Admin har ingen initialer i Brugere – brug mailens første del (rmu@ → rmu)
    var ini = me.initialer || (me.admin ? String(me.email || '').split('@')[0] : '');
    if (fotoUrl(ini)) return pAvatar(ini, me.initialer || initialerAf(me.navn), c);
    if (me.billede) return '<span class="' + c + '"><img src="' + esc(me.billede) + '" alt="" referrerpolicy="no-referrer"></span>';
    return '<span class="' + c + '">' + esc(me.initialer || initialerAf(me.navn)) + '</span>';
  }
  // Best One-logoet (samme SVG som salgsdashboardet), farves med currentColor.
  // Best One-logo (SVG). Må kun vises i blå eller hvid – farven styres af CSS (.bo-logo).
  var LOGO_PATHS = ["M212.4,93.2h-64.6c1.3,4.6,3.9,8.1,7.6,10.6c3.8,2.5,8.5,3.7,14.2,3.7c4.3,0,8-0.6,11.1-1.8c3.1-1.2,6.3-3.2,9.4-5.9l16.4,17.1c-8.6,9.6-21.3,14.4-37.9,14.4c-10.4,0-19.5-2-27.4-5.9c-7.9-3.9-14-9.4-18.3-16.4c-4.3-7-6.5-14.9-6.5-23.8c0-8.7,2.1-16.6,6.3-23.5c4.2-6.9,10-12.4,17.5-16.3c7.4-3.9,15.8-5.9,25.1-5.9c8.9,0,16.9,1.8,24.1,5.5c7.2,3.7,12.9,9,17.1,15.9c4.2,6.9,6.3,15.2,6.3,24.7C212.9,85.7,212.7,88.3,212.4,93.2z M153.4,65.6c-3.2,2.7-5.3,6.5-6.2,11.2h36.4c-0.9-4.7-2.9-8.4-6.1-11.2c-3.2-2.7-7.2-4.1-12.1-4.1C160.6,61.5,156.6,62.9,153.4,65.6z", "M237.4,128.7c-7.2-1.7-13-3.9-17.4-6.6l9.3-21.3c4,2.5,8.9,4.5,14.4,6c5.6,1.5,11.1,2.2,16.6,2.2c5,0,8.6-0.5,10.7-1.6c2.1-1,3.2-2.5,3.2-4.5s-1.3-3.4-3.9-4.2c-2.6-0.8-6.6-1.6-12.2-2.4c-7.1-0.9-13.1-2-18.1-3.4c-5-1.4-9.3-4-12.9-7.9c-3.6-3.8-5.4-9.2-5.4-16.1c0-5.7,1.7-10.7,5.1-15.2c3.4-4.4,8.3-7.9,14.8-10.5c6.5-2.6,14.3-3.9,23.4-3.9c6.5,0,12.8,0.7,19.2,2c6.3,1.3,11.6,3.2,15.9,5.6l-9.3,21.2c-7.9-4.4-16.4-6.6-25.6-6.6c-4.9,0-8.5,0.6-10.8,1.7c-2.3,1.1-3.4,2.7-3.4,4.5c0,2.1,1.3,3.5,3.8,4.3c2.5,0.8,6.7,1.7,12.5,2.5c7.3,1.1,13.4,2.4,18.2,3.8c4.8,1.4,9,4,12.5,7.8c3.6,3.8,5.3,9,5.3,15.8c0,5.6-1.7,10.6-5.1,15c-3.4,4.4-8.4,7.9-15,10.4c-6.6,2.5-14.6,3.8-23.9,3.8C251.9,131.2,244.6,130.4,237.4,128.7z", "M310.4,44.2V21h31.2v23.1h20.3v23.3h-20.3V97c0,3.2,0.8,5.7,2.5,7.5c1.7,1.8,4,2.7,6.8,2.7c3.6,0,6.8-0.9,9.5-2.8l7.7,21.8c-2.6,1.6-5.8,2.9-9.6,3.8c-3.8,0.9-7.8,1.3-12.1,1.3c-11.6,0-20.5-2.8-26.7-8.5c-6.2-5.7-9.3-14.2-9.3-25.4V67.4V44.2z", "M418.3,123.5c-9.7-5.1-17.3-12.2-22.8-21.3c-5.5-9.1-8.3-19.3-8.3-30.7c0-11.4,2.8-21.6,8.3-30.7c5.5-9.1,13.1-16.2,22.8-21.3c9.7-5.1,20.6-7.7,32.7-7.7s23,2.6,32.7,7.7c9.7,5.1,17.3,12.2,22.8,21.3c5.5,9.1,8.3,19.3,8.3,30.7c0,11.4-2.8,21.6-8.3,30.7c-5.5,9.1-13.1,16.2-22.8,21.3c-9.7,5.1-20.6,7.7-32.7,7.7S428,128.7,418.3,123.5z M466.8,100.2c4.7-2.7,8.4-6.6,11.2-11.6c2.7-5,4.1-10.7,4.1-17.1c0-6.4-1.4-12.2-4.1-17.1c-2.7-5-6.5-8.8-11.2-11.6c-4.7-2.7-10-4.1-15.7-4.1c-5.8,0-11,1.4-15.7,4.1c-4.7,2.7-8.4,6.6-11.2,11.6c-2.7,5-4.1,10.7-4.1,17.1c0,6.5,1.4,12.2,4.1,17.1c2.7,5,6.5,8.8,11.2,11.6c4.7,2.7,9.9,4.1,15.7,4.1C456.8,104.3,462.1,103,466.8,100.2z", "M606.5,50.7c6.7,6.6,10.1,16.5,10.1,29.7v50.8h-31.2V85.5c0-12.1-4.9-18.2-14.6-18.2c-5.4,0-9.7,1.8-12.9,5.2c-3.2,3.5-4.8,8.7-4.8,15.7v43h-31.2V42.3h29.7V52c3.5-3.6,7.7-6.4,12.5-8.3c4.8-1.9,10.1-2.9,15.7-2.9C590.9,40.9,599.8,44.2,606.5,50.7z", "M719.6,93.2H655c1.3,4.6,3.9,8.1,7.6,10.6c3.8,2.5,8.5,3.7,14.2,3.7c4.3,0,8-0.6,11.1-1.8c3.1-1.2,6.3-3.2,9.4-5.9l16.4,17.1c-8.6,9.6-21.3,14.4-37.9,14.4c-10.4,0-19.5-2-27.4-5.9c-7.9-3.9-14-9.4-18.3-16.4c-4.3-7-6.5-14.9-6.5-23.8c0-8.7,2.1-16.6,6.3-23.5c4.2-6.9,10-12.4,17.5-16.3c7.4-3.9,15.8-5.9,25.1-5.9c8.9,0,16.9,1.8,24.1,5.5c7.2,3.7,12.9,9,17.1,15.9c4.2,6.9,6.3,15.2,6.3,24.7C720.1,85.7,719.9,88.3,719.6,93.2z M660.7,65.6c-3.2,2.7-5.3,6.5-6.2,11.2h36.4c-0.9-4.7-2.9-8.4-6.2-11.2c-3.2-2.7-7.2-4.1-12.1-4.1C667.9,61.5,663.9,62.9,660.7,65.6z", "M102.9,61c-4.3-7-10.3-12.4-18-16.3c-7.7-3.9-16.4-5.9-26.1-5.9c-6.8,0-13,1-18.8,2.9V7.2H8.3l0.1,74.9h0c0,0.9-0.1,1.8-0.1,2.8c0,8.9,2.2,16.9,6.5,23.9c4.3,7,10.4,12.5,18.1,16.5c7.7,4,16.3,5.9,25.9,5.9c9.7,0,18.4-2,26.1-5.9c7.7-4,13.7-9.5,18-16.5c4.3-7,6.4-15,6.4-23.9S107.2,68,102.9,61z M72.4,100.6c-3.5,3.8-8,5.7-13.5,5.7c-5.5,0-10-1.9-13.5-5.7c-3.5-3.8-5.3-9-5.3-15.8c0-6.6,1.8-11.8,5.3-15.5c3.5-3.7,8-5.6,13.5-5.6c5.5,0,10,1.9,13.5,5.6c3.5,3.7,5.3,8.9,5.3,15.5C77.6,91.6,75.9,96.8,72.4,100.6z"];
  function boLogo(cls) {
    return '<svg class="bo-logo ' + (cls || '') + '" viewBox="0 0 727 141" role="img" aria-label="Best One">' + LOGO_PATHS.map(function (d) { return '<path fill="currentColor" d="' + d + '"/>'; }).join('') + '</svg>';
  }
  // Best One "b"-mærket alene (samme glyf som i logoet) – til dekoration.
  function bMark(cls) {
    return '<svg class="b-mark ' + (cls || '') + '" viewBox="8 7 102 125" aria-hidden="true"><path fill="currentColor" d="' + LOGO_PATHS[6] + '"/></svg>';
  }
  function spark(vals) {
    var w = 170, h = 44, n = vals.length;
    var max = Math.max.apply(null, vals.concat([1]));
    var pts = vals.map(function (v, i) { return [i * (w / (n - 1)), h - 4 - (v / max) * (h - 12)]; });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var last = pts[pts.length - 1];
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<path d="' + line + ' L' + w + ' ' + h + ' L0 ' + h + ' Z" fill="var(--brand-2)" opacity=".12"/>' +
      '<path d="' + line + '" fill="none" stroke="var(--brand-2)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' +
      '<circle cx="' + last[0] + '" cy="' + last[1] + '" r="4" fill="var(--brand)" stroke="var(--card)" stroke-width="1.5"/></svg>';
  }
  function logo() {
    return '<a class="brand" href="#/">' + boLogo() + '<span class="brand-sep"></span><span class="brand-name">Webshoppen</span></a>';
  }
  function coin(cls) {
    return '<svg class="coin ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--gold)"/><circle cx="12" cy="12" r="8.3" fill="none" stroke="var(--gold-deep)" stroke-width="1.4"/><path d="M7.2 8.6 9 15.4l3-5.2 3 5.2 1.8-6.8" fill="none" stroke="var(--gold-deep)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  // Mønt der drejer 360° om sig selv (login + saldo-kortet): for- og bagside + kant af tynde lag, så den har tykkelse.
  // Startvinklen følger uret, så mønten ikke springer tilbage, når siden tegnes om.
  function coinSpin(cls) {
    var kant = '';
    for (var i = 0; i < 7; i++) kant += '<i class="ce" style="--z:' + (i - 3) * 0.5 + 'px"></i>';
    return '<i class="coin-3d ' + cls + '" aria-hidden="true"><i class="coin-rot" style="animation-delay:-' + (Date.now() % 4000) + 'ms">' +
      '<i class="cf">' + coin() + '</i>' + kant + '<i class="cf cb">' + coin() + '</i></i></i>';
  }

  var IKON = {
    tag: '<path d="M21.4 11.6l-9-9A2 2 0 0 0 11 2H4a2 2 0 0 0-2 2v7c0 .55.22 1.05.59 1.42l9 9a2 2 0 0 0 2.82 0l7-7a2 2 0 0 0 0-2.82zM6.5 8A1.5 1.5 0 1 1 6.5 5a1.5 1.5 0 0 1 0 3z"/>',
    home: '<path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    tv: '<path d="M3 5h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2v9h16V7z"/><path d="M8 20h8v1.5H8z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6z"/>',
    eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3"/>',
    book: '<path d="M5 4h10a4 4 0 0 1 4 4v12H9a4 4 0 0 1-4-4z"/>',
    cart: '<path d="M3 4h2l2.4 10.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 7H6.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="9" cy="19" r="1.6"/><circle cx="17" cy="19" r="1.6"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M2 20c0-3.5 3-5.5 7-5.5s7 2 7 5.5z"/><circle cx="17" cy="9" r="2.8"/><path d="M16.5 14.2c3 .2 5.5 2 5.5 5.3h-4"/>',
    box: '<path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/>',
    coin: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 9.5 10 15l2-3.6 2 3.6 1.5-5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    star: '<path d="M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z"/>',
    down: '<path d="M17 7 7 17M7 9v8h8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    send: '<path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2"/>',
    unlock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    list: '<rect x="3" y="4" width="18" height="3" rx="1"/><rect x="3" y="10.5" width="18" height="3" rx="1"/><rect x="3" y="17" width="12" height="3" rx="1"/>',
    sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3M4.6 4.6l2.1 2.1M17.3 17.3l2.1 2.1M4.6 19.4l2.1-2.1M17.3 6.7l2.1-2.1" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    logout: '<path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M15 8l4 4-4 4M19 12H9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    burger: '<path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    fold: '<path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
    gift: '<path d="M4 11h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zM3 7h18v4H3zM12 7v14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M12 7c-1.5-3-5-4-5-1.5S10 7 12 7zm0 0c1.5-3 5-4 5-1.5S14 7 12 7z" fill="none" stroke="currentColor" stroke-width="1.6"/>',
    info: '<circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 11v6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="7.5" r="1.4"/>',
    sync: '<path d="M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18 3v4h-4M6 21v-4h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  function ico(n) { return '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + IKON[n] + '</svg>'; }

  // bliv = står, indtil den fjernes (fx "Sender …", mens backend arbejder)
  function toast(titel, tekst, fejl, bliv) {
    var el = document.createElement('div');
    el.className = 'toast' + (fejl ? ' err' : '');
    el.innerHTML = esc(titel) + (tekst ? '<small>' + esc(tekst) + '</small>' : '');
    document.getElementById('toasts').appendChild(el);
    if (!bliv) setTimeout(function () { el.remove(); }, fejl ? 6000 : 4000);
    return el;
  }

  // ---------- API ----------

  // Forsiden, som backend sendte med i svaret på den seneste handling (så refresh() ikke skal lave et kald mere)
  var friskBoot = null;
  function api(action, data) {
    var p;
    friskBoot = null;
    // "Vis som medarbejder" er kun visning: intet må gemmes som den medarbejder
    if (ui.visSom && action !== 'admin_vis_som') {
      var stop = new Error('Kun visning – intet bliver gemt.'); stop.code = 'VIS_SOM';
      return Promise.reject(stop);
    }
    if (DEMO) {
      p = window.Mock.call(session.email, action, data);
    } else {
      var t0 = Date.now();
      p = fetch(C.API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token: session.token, action: action, data: data || {} })
      }).then(function (r) {
        // Apps Script svarer en sjælden gang med en HTML-fejlside i stedet for JSON
        return r.text().then(function (t) {
          try { return JSON.parse(t); } catch (x) { var e = new Error('Forbindelsen fejlede – prøv igen om lidt.'); e.code = 'NET'; throw e; }
        });
      }).then(function (j) {
        // Samlet ventetid (klik → svar) og backends eget tidsforbrug (ms: start/handling/boot/ialt) – ses i konsollen
        // (filtrér på "webshoppen"). Forskellen er Googles opstart af scriptet + netværk.
        if (j.ms) console.info('[webshoppen] ' + action + ' · i alt ' + (Date.now() - t0) + ' ms · backend ' + j.ms.ialt + ' ms', j.ms);
        if (!j.ok) { var e = new Error(j.error); e.code = j.code; throw e; }
        if (j.boot) friskBoot = j.boot;
        return j.data;
      });
    }
    return p.catch(function (e) {
      if (e.code === 'TOKEN_EXPIRED') { logout(e.message); }
      else if (e.code === 'NOT_REGISTERED') { renderNotReg(); }
      else if (e.code === 'VEDLIGEHOLD' && S && !S.me.admin) { S.vedligehold = true; closeModal(); render(); }
      throw e;
    });
  }

  // Forsiden i ét kald (state + admin-data). Svarer backend "Ukendt handling" (ikke opdateret endnu), bruges de gamle kald.
  function hentBoot() {
    return api('boot').catch(function (e) {
      if (e.code !== 'BAD') throw e;
      return api('state').then(function (s) {
        return s.me.admin ? api('admin_state').then(function (a) { return { state: s, admin: a }; }) : { state: s, admin: null };
      });
    });
  }

  // Sidste forside gemmes i browseren, så siden vises med det samme ved næste besøg og opdateres, når backend svarer.
  // CACHE_V hæves, når state skifter form, så en gammel cache ikke tegnes med en nyere app.js.
  var CACHE_V = 2;
  function gemCache() {
    if (!DEMO && session && S && !ui.visSom) store('webshoppen-cache', JSON.stringify({ v: CACHE_V, noegle: session.token, state: S, admin: A }));
  }
  function laesCache() {
    if (DEMO || !session) return null;
    try {
      var c = JSON.parse(store('webshoppen-cache') || 'null');
      return c && c.v === CACHE_V && c.noegle === session.token && c.state ? c : null;
    } catch (e) { return null; }
  }

  function refresh() {
    var frisk = friskBoot;
    friskBoot = null;
    var p = frisk ? Promise.resolve(frisk)
      : A && S && S.me.admin ? hentBoot() : api('state').then(function (s) { return { state: s, admin: null }; });
    return p.then(function (b) {
      S = b.state; if (b.admin) A = b.admin; gemCache();
      ui.fraCache = false;
      // Handlinger, der stadig er undervejs, lægges oven på (ellers kunne et svar fra et tidligere kald skjule dem)
      afventer.forEach(function (f) { f(); });
      if (!ui.spinning) render();
    });
  }

  // ---------- Login ----------

  function start(klar) {
    var cache = !klar && laesCache();
    if (cache) {
      // Kan cachen ikke tegnes (fx fra en ældre version), smides den væk, og vi venter på backend i stedet
      ui.fraCache = true; // den gemte side har gamle tidspunkter – ingen "ikke hentet siden"-advarsel, før de friske tal er her
      try { S = cache.state; A = cache.admin; render(); } catch (e) { store('webshoppen-cache', null); cache = null; S = null; A = null; }
    }
    if (!cache && !klar) app.innerHTML = '<div class="boot"><span class="spinner"></span></div>';
    (klar ? Promise.resolve(klar) : hentBoot()).then(function (b) {
      S = b.state; A = b.admin;
      afventer.forEach(function (f) { f(); });
      ui.fraCache = false;
      gemCache();
      if (!ui.spinning) { render(); if (!S.me.admin) visGaver(); }
    }).catch(function (e) {
      if (cache) {
        if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') {
          toast('Kunne ikke opdatere', e.message, true);
          // Prøv igen om lidt – indtil friske tal er hentet, er hjulknapperne låst (ui.fraCache)
          setTimeout(function () { refresh().catch(function () {}); }, 5000);
        }
        return;
      }
      if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') {
        app.innerHTML = '<div class="center-screen"><div class="login-card">' + boLogo('logo-login') + '<h1>Hov</h1><p>' + esc(e.message) + '</p><button class="btn primary" data-act="reload">Prøv igen</button></div></div>';
      }
    });
  }

  // Gaver modtaget siden sidst (fra admin eller en kollega) vises som popup ved login, indtil man trykker Tak
  // Popup ved login: nye gaver (med konfetti) og/eller bestillinger, admin har annulleret (pengene er sat tilbage)
  function visGaver() {
    var g = S.gaver || [], an = S.annulleret || [];
    if ((!g.length && !an.length) || S.vedligehold) return; // vises, når shoppen er åben igen
    var gaveDel = g.length ? '<div class="gave-liste">' + g.map(function (x) {
        var hvad = x.beloeb ? '<b class="num">' + wc(x.beloeb) + '</b> ' + coin() : '<b>' + esc(x.hvad) + '</b>';
        return '<div class="gave-item">' + pAvatar(x.fra, x.fra || 'A', 'mini-av md') + '<div><div>' + hvad + ' <span class="muted">fra ' + esc(x.fraNavn) + '</span></div>' +
          (x.besked ? '<q>' + esc(x.besked) + '</q>' : '') + '</div></div>';
      }).join('') + '</div>' : '';
    var annDel = an.length ? (g.length ? '<h3 class="ann-titel">' + (an.length === 1 ? 'Annulleret bestilling' : 'Annullerede bestillinger') + '</h3>' : '') +
      '<div class="gave-liste">' + an.map(function (x) {
        return '<div class="gave-item ann-item"><span class="ann-ikon" aria-hidden="true">↩️</span><div><div><b>' + esc(x.hvad) + '</b>' +
          (x.til ? ' <span class="muted">til ' + esc(x.til) + '</span>' : '') + '</div>' +
          '<small class="muted"><span class="num">' + wc(x.beloeb) + '</span> er sat tilbage på din saldo</small></div></div>';
      }).join('') + '</div>' : '';
    var titel = g.length ? (g.length === 1 ? 'Du har fået en gave!' : 'Du har fået ' + g.length + ' gaver!')
      : (an.length === 1 ? 'Din bestilling blev annulleret' : an.length + ' bestillinger blev annulleret');
    openModal('<div class="gave-pop"><div class="gave-ikon">' + (g.length ? '🎁' : '↩️') + '</div><h2>' + titel + '</h2>' + gaveDel + annDel +
      '<div class="modal-acts"><button class="btn primary grow" data-act="gaver-ok">' + (g.length ? 'Tak! 🎉' : 'OK') + '</button></div></div>');
    if (g.length) konfetti();
  }


  function renderLogin(besked) {
    var demo = '';
    if (DEMO) {
      demo = '<div class="demo-tag">Demo-tilstand</div><div class="demo-list">' + window.Mock.demoBrugere.map(function (u) {
        return '<button data-act="demo-login" data-email="' + esc(u.email) + '"><span class="avatar">' + esc(u.initialer) + '</span><span><b>' + esc(u.navn) + '</b><br><small class="faint">' + esc(u.gruppe || '—') + (u.email === 'demo.admin@best-one.dk' ? ' · admin' : '') + '</small></span></button>';
      }).join('') + '</div><p style="margin:18px 0 0"><button class="btn sm" data-act="demo-reset">Nulstil demodata</button></p>';
    }
    app.innerHTML = '<div class="center-screen"><div class="login-card">' +
      coinSpin('coin-xl') +
      boLogo('logo-login') +
      '<h1>Webshoppen</h1>' +
      '<p>' + esc(besked || 'Log ind med din Best One-konto') + '</p>' +
      (DEMO ? demo : '<div class="gbtn" id="gbtn"></div>') +
      '</div></div>';
    if (!DEMO) loadGis(function () {
      google.accounts.id.initialize({ client_id: C.GOOGLE_CLIENT_ID, callback: onCredential, auto_select: true, use_fedcm_for_prompt: true });
      google.accounts.id.renderButton(document.getElementById('gbtn'), { theme: document.documentElement.getAttribute('data-theme') === 'dark' ? 'filled_black' : 'outline', size: 'large', shape: 'pill', text: 'signin_with', locale: 'da' });
      google.accounts.id.prompt();
    });
  }

  function loadGis(cb) {
    if (window.google && google.accounts && google.accounts.id) return cb();
    // index.html sætter scriptet i gang allerede i <head>, når man ikke er logget ind – så ventes der bare på det
    var s = document.getElementById('gsi');
    if (!s) {
      s = document.createElement('script');
      s.id = 'gsi';
      s.src = 'https://accounts.google.com/gsi/client';
      s.async = true;
      document.head.appendChild(s);
    }
    s.addEventListener('load', cb);
    s.addEventListener('error', function () { toast('Google-login kunne ikke hentes', 'Tjek din forbindelse og genindlæs.', true); });
  }

  // Google-beviset (1 time) byttes til Webshoppens egen login-nøgle (30 dage), så man ikke ryger ud hver time
  function onCredential(r) {
    session = { token: r.credential };
    api('login').then(function (res) {
      session = { token: res.token };
      store('webshoppen-session', JSON.stringify(session));
      start(res.boot);
    }).catch(function (e) {
      if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') toast('Login fejlede', e.message, true);
    });
  }

  function logout(besked) {
    session = null; S = null; A = null; ui.visSom = null;
    store('webshoppen-session', null);
    store('webshoppen-cache', null);
    if (!DEMO && window.google && google.accounts) google.accounts.id.disableAutoSelect();
    closeModal();
    renderLogin(besked);
  }

  // "Luk shoppen" fra admin: overlay uden luk-knap. Tjekker hvert 30. sek., om shoppen er åben igen.
  function renderVedligehold() {
    app.innerHTML = '<div class="center-screen"><div class="login-card vedl-card">' +
      '<div class="vedl-ico" aria-hidden="true">🛠️</div>' +
      '<h1>Shoppen opdateres</h1>' +
      '<p>Vi åbner snart igen</p>' +
      '</div></div>';
    document.title = 'Shoppen opdateres · Webshoppen';
    if (!ui.vedlTjek) ui.vedlTjek = setInterval(function () {
      api('state').then(function (st) {
        if (st.vedligehold) return;
        clearInterval(ui.vedlTjek); ui.vedlTjek = null;
        S = st; gemCache(); render(); visGaver();
      }).catch(function () {});
    }, 30000);
  }

  function renderNotReg() {
    store('webshoppen-cache', null);
    app.innerHTML = '<div class="center-screen"><div class="login-card">' +
      '<h1>Ikke registreret</h1>' +
      '<p>Du er desværre ikke registreret i Webshoppen.</p>' +
      '<button class="btn" data-act="logout">' + ico('logout') + 'Log ud</button>' +
      '</div></div>';
  }

  // ---------- Layout ----------

  function route() { return location.hash.replace(/^#\/?/, ''); }

  var SIDER = {
    '': { titel: 'Overblik', fn: pageOverblik },
    'profil': { titel: 'Min profil', fn: pageProfil },
    'tv': { titel: 'TV', fn: pageTv },
    'admin/bestillinger': { titel: 'Bestillinger', fn: pageAdminBestillinger, admin: true },
    'admin/brugere': { titel: 'Brugere', fn: pageAdminBrugere, admin: true },
    'admin/konkurrencer': { titel: 'Konkurrencer', fn: pageAdminKonkurrencer, admin: true },
    'admin/regler': { titel: 'Regler', fn: pageRegler, admin: true },
    'admin/posteringer': { titel: 'Posteringer', fn: pageAdminPosteringer, admin: true },
    'admin/feedback': { titel: 'Feedback', fn: pageAdminFeedback, admin: true }
  };

  function navLink(path, ikon, tekst, extra) {
    var on = route() === path ? ' class="on"' : '';
    return '<a href="#/' + path + '"' + on + ' title="' + esc(tekst) + '">' + (ikon ? ico(ikon) : '') + '<span>' + tekst + '</span>' + (extra || '') + '</a>';
  }

  function render() {
    if (!S) return;
    if (S.vedligehold && !S.me.admin && !ui.visSom) { renderVedligehold(); return; }
    var r = route();
    var side = SIDER[r] || SIDER[''];
    if (side.admin && !S.me.admin) side = SIDER[''];
    // Admin deltager ikke: overblikket er et admin-overblik i stedet for medarbejdernes forside
    if (side === SIDER[''] && S.me.admin) side = { titel: 'Overblik', fn: pageAdminOverblik, admin: true };
    if (side === SIDER.profil && !S.me.initialer) side = SIDER[''];
    if (side.admin && !A) {
      api('admin_state').then(function (a) { A = a; render(); }).catch(function (e) { toast('Fejl', e.message, true); });
      app.innerHTML = '<div class="boot"><span class="spinner"></span></div>';
      return;
    }
    var indhold = side.fn();
    // TV i fuld skærm: menuer skjules (hele siden er i fuld skærm, så den bliver der, når siden tegnes igen)
    document.documentElement.classList.toggle('tv-fuld', !!document.fullscreenElement && side === SIDER.tv);
    app.innerHTML = S.me.admin ? adminShell(indhold) : brugerShell(indhold);
    document.title = side.titel + ' · Webshoppen';
    visLukket();
  }

  // Medarbejder: slank topmenu, intet sidepanel.
  function brugerShell(indhold) {
    var me = S.me;
    var bar = ui.visSom ? '<div class="vis-som-bar">' + ico('eye') + '<span>Du ser siden som <b>' + esc(me.navn) + '</b> · ' + esc(me.gruppe) + ' · kun visning</span>' +
      '<button class="btn sm" data-act="vis-som-slut">Tilbage til admin</button></div>' : '';
    return bar + '<header class="top"><div class="top-in">' + logo() +
      '<nav class="tabs">' + navLink('', '', 'Overblik') + navLink('profil', '', 'Min profil') + navLink('tv', '', 'TV') + '</nav>' +
      '<div class="top-r">' +
      '<button class="icon-btn" data-act="theme" title="Skift tema" aria-label="Skift tema">' + ico('sun') + '</button>' +
      '<div class="me-menu"><button class="me-btn" data-act="me-menu" aria-haspopup="true" title="' + esc(me.navn) + '">' + avatar(me) + '</button>' +
      '<div class="me-drop" role="menu"><div class="me-who"><b>' + esc(me.navn) + '</b><small>' + esc([me.gruppe, me.initialer].filter(Boolean).join(' · ')) + '</small></div>' +
      '<button data-act="logout" role="menuitem">' + ico('logout') + 'Log ud</button></div></div>' +
      '</div></div></header>' +
      '<main class="main"><div class="wrap">' + indhold + '</div></main>';
  }

  // Sidepanelet kan foldes sammen til kun ikoner. Valget huskes i browseren.
  function sideFoldet() { try { return localStorage.getItem('ws-side-foldet') === '1'; } catch (e) { return false; } }

  // Admin: sidepanel med admin-sider.
  function adminShell(indhold) {
    var me = S.me;
    var nyeBest = A ? A.bestillinger.filter(function (b) { return b.status === 'ny'; }).length : 0;
    var nyFb = A ? (A.forslag || []).filter(function (f) { return !f.laest; }).length : 0;
    return '<div class="shell' + (sideFoldet() ? ' foldet' : '') + '" id="shell">' +
      '<div class="scrim" data-act="close-nav"></div>' +
      '<aside class="side">' +
      '<div class="side-head">' + logo() + '<button class="icon-btn side-fold" data-act="fold-side" title="' + (sideFoldet() ? 'Fold ud' : 'Fold sammen') + '" aria-label="Fold sidepanelet">' + ico('fold') + '</button></div>' +
      '<nav class="nav">' + navLink('', 'home', 'Overblik') +
      navLink('admin/bestillinger', 'cart', 'Bestillinger', nyeBest ? '<span class="badge">' + nyeBest + '</span>' : '') +
      navLink('admin/brugere', 'users', 'Brugere') +
      navLink('admin/konkurrencer', 'star', 'Konkurrencer') +
      navLink('admin/regler', 'book', 'Regler') +
      navLink('admin/posteringer', 'list', 'Posteringer') +
      navLink('admin/feedback', 'chat', 'Feedback', nyFb ? '<span class="badge">' + nyFb + '</span>' : '') +
      navLink('tv', 'tv', 'TV') +
      '<a role="button" tabindex="0" class="nav-vis" data-act="vis-som" title="Vis som medarbejder">' + ico('eye') + '<span>Vis som medarbejder</span></a></nav>' +
      '<div class="side-foot">' +
      '<div class="me">' + avatar(me) + '<div class="who"><b>' + esc(fornavn(me.navn)) + '</b><small>Admin</small></div>' +
      '<button class="icon-btn" data-act="theme" title="Skift tema" aria-label="Skift tema">' + ico('sun') + '</button>' +
      '<button class="icon-btn" data-act="logout" title="Log ud" aria-label="Log ud">' + ico('logout') + '</button></div>' +
      '</div></aside>' +
      '<div class="shell-main">' +
      '<header class="top top-admin"><div class="top-in"><button class="icon-btn" data-act="open-nav" aria-label="Menu">' + ico('burger') + '</button>' + logo() + '</div></header>' +
      '<main class="main"><div class="wrap">' +
      (S.vedligehold ? '<div class="vedl-bar"><span>🛠️ <b>Shoppen er lukket</b> – medarbejderne ser "Shoppen opdateres".</span><button class="btn primary sm" data-act="vedl" data-l="0">Åbn shoppen</button></div>' : '') +
      indhold + '</div></main>' +
      '</div></div>';
  }

  // Overlay når shoppen er lukket (uden for åbningstid eller admin er "Ikke til stede").
  function visLukket() {
    var shop = S.shop || { aaben: true };
    if (shop.aaben || S.me.admin || ui.lukketSet || route() !== '') return;
    ui.lukketSet = true;
    openModal('<div class="closed">' + coin('coin-xl') +
      '<h2>Shoppen har lukket</h2>' +
      '<p>' + (shop.grund === 'fravaer' ? 'Vi er ikke på kontoret lige nu.' : 'Åben hverdage ' + esc(shop.tider || '08:00–15:45') + '.') + '</p>' +
      (shop.tekst ? '<p class="closed-when">' + esc(shop.tekst) + '</p>' : '') +
      '<p>Du kan forudbestille til når shoppen åbner igen.</p>' +
      '<button class="btn primary grow" data-act="close">OK</button></div>');
  }

  // ---------- Sider ----------

  function mineRegler() {
    // Gruppens egne regler først, derefter dem for alle (Konkurrencer, Fælles mål)
    var r = S.regler.filter(function (x) { return x.gruppe === S.me.gruppe; }).concat(S.regler.filter(function (x) { return x.gruppe === 'Alle'; }));
    // Månedens Webber står øverst hos alle med denne måneds præmie
    return '<div class="rule"><span>Månedens Webber</span><b>' + mdkVaerdi() + '</b></div>' +
      r.map(function (x) { return '<div class="rule"><span>' + esc(x.navn) + '</span><b>' + regelVaerdi(x) + '</b></div>'; }).join('');
  }
  // Regelens værdi med mønten til sidst, fx "20 Webcoins 🪙"
  function mdkVaerdi() {
    var p = S.mdk && S.mdk.praemie;
    return p ? esc(p) + (/webcoin/i.test(p) ? ' ' + coin() : '') : 'Coming soon';
  }
  function regelVaerdi(x) {
    if (x.kilde === 'faelles_maal') return '<button class="rule-link" data-act="faelles-maal">' + esc(x.tekst || 'Se status') + '</button>';
    return esc(x.tekst || x.sats) + ' ' + coin();
  }

  function statusTag(b) {
    var forud = b.forud && b.status === 'ny';
    return '<span class="tag ' + esc(b.status) + '">' + (forud ? 'Forudbestilt' : esc(cap(b.status))) + '</span>';
  }

  function vareBillede(v) {
    if (v.billede) return '<span class="thumb"><img src="' + esc(v.billede) + '" alt="" loading="lazy"></span>';
    return '<span class="thumb">' + esc(v.ikon || '🛍️') + '</span>';
  }

  function pageOverblik() {
    var me = S.me, st = S.stats;
    var kanKoebe = !!me.initialer;
    var tb = S.teambudget;
    var shop = S.shop || { aaben: true };
    var lukket = !shop.aaben;

    // 1. Saldo + teambudget + regler
    var saldo = '<section class="saldo-card"><span class="saldo-deco" aria-hidden="true">' + bMark() + '</span>' +
      '<div class="saldo-top"><span class="hello">' + hilsen() + ', ' + esc(fornavn(me.navn)) + ' 👋</span>' +
      (me.gruppe ? '<span class="info"><button class="info-link" data-act="regler-boks"><span class="info-txt">Hvordan optjener jeg?</span><span class="info-btn">' + ico('info') + '</span></button>' +
        '<span class="pop pop-regler" role="tooltip"><b class="pop-title">' + esc(me.gruppe) + '</b>' + mineRegler() + '</span></span>' : '') +
      '</div>' +
      (kanKoebe
        ? '<div class="saldo-big num">' + coinSpin('coin-lg') + '<span>' + fmt(st.saldo) + '</span><small>' + enhed(st.saldo) + '</small></div>' +
          '<button class="btn sm saldo-doner" data-act="doner-coins"' + (st.saldo >= 1 && S.kolleger.some(function (u) { return u.gruppe; }) ? '' : ' disabled') + '>' + ico('gift') + 'Donér Webcoins</button>'
        : '<div class="saldo-big"><span style="font-size:40px">Admin</span></div><div class="saldo-sub">Du deltager ikke. Her ser du siden, som medarbejderne gør.</div>') +
      '</section>';

    var team = tb ? '<section class="card tb-card">' +
      '<div class="tb-head"><span class="eyebrow">Teambudget</span>' + (tb.saeson ? '<span class="tag">Sæson ' + esc(tb.saeson) + '</span>' : '') + '</div>' +
      '<div class="tb-big num">' + kr(tb.rest) + '</div>' +
      '<div class="tb-sub num">Brugt i sæsonen: <b class="brugt">' + kr(tb.brugt) + '</b></div></section>'
      : (me.admin ? '<section class="card tb-card"><div class="eyebrow">Teambudget</div><div class="empty">Ikke koblet på arket endnu.</div></section>' : '');

    var top = '<div class="row-top' + (team ? '' : ' solo') + '">' + saldo + team + '</div>';

    // 2. Bestil – liste i fuld bredde
    var menu = '<section class="block"><div class="block-head"><h2 class="block-title">Bestil</h2>' +
      (lukket ? '<span class="tag annulleret">Lukket' + (shop.tekst ? ' · ' + esc(shop.tekst) : '') + '</span>' : '') +
      '<span class="note">' + (lukket ? 'Forudbestil, så leveres det, når shoppen åbner.' : 'Personlig levering, forvent lidt ventetid.') + '</span></div>' +
      (S.menu.length ? '<div class="card list compact">' + S.menu.slice().sort(function (a, b) {
        // Billigst først; "Andet?" (kommer snart) altid til sidst
        return (a.snart - b.snart) || (a.pris - b.pris);
      }).map(function (v) {
        var raad = st.saldo >= v.pris && kanKoebe && !v.snart && !v.udsolgt;
        if (v.snart) return forslagRaekke(vareBillede(v), v.navn, '', 'vare', kanKoebe);
        return '<div class="row' + (v.udsolgt ? ' udsolgt' : '') + '">' + vareBillede(v) +
          '<div class="row-main"><b>' + esc(v.navn) + '</b>' + (v.udsolgt ? ' <span class="tag annulleret">Udsolgt</span>' : v.foerPris ? '<span class="tilbud-maerke">' + ico('tag') + 'På tilbud!</span>' : '') +
            (v.besked ? '<small class="vare-besked">' + esc(v.besked) + '</small>' : '') + '</div>' +
          '<div class="row-price num">' + (v.snart ? '<span class="tag">Kommer snart</span>' : (v.foerPris ? '<s class="foer-pris">' + fmt(v.foerPris) + '</s>' : '') + '<span class="amt' + (v.foerPris ? ' tilbud' : '') + '">' + fmt(v.pris) + '</span><span class="unit">' + enhed(v.pris) + '</span>' + coin()) + '</div>' +
          '<div class="row-acts">' +
          '<button class="btn sm" data-act="giv" data-id="' + esc(v.id) + '"' + (raad && S.kolleger.length ? '' : ' disabled') + '>' + ico('gift') + 'Donér</button>' +
          '<button class="btn primary sm" data-act="koeb" data-id="' + esc(v.id) + '"' + (raad ? '' : ' disabled') + '>' + (lukket ? 'Forudbestil' : 'Bestil') + '</button></div></div>';
      }).join('') + '</div>' : '<div class="card empty">Menuen er tom.</div>') +
      '</section>';

    var banner = lukket && me.admin ? '<div class="banner">Shoppen er lukket for medarbejderne lige nu' + (shop.grund === 'fravaer' ? ' (du er ikke til stede)' : '') + '. ' + esc(shop.tekst || '') + '</div>' : '';
    return banner + stemBanner() + top + menu + lucky(kanKoebe) + maanedHoved() + kollega(kanKoebe) + faellesMaal();
  }

  // Stor overskrift over det, der gælder for indeværende måned (Månedens Webber + Fælles mål)
  function maanedHoved() {
    var nu = new Date(S.nu);
    return '<div class="maaned-hoved"><span class="maaned-pill">' + cap(MAANEDER[nu.getMonth()]) + ' ' + nu.getFullYear() + '</span><h2>Månedlige konkurrencer og mål</h2></div>';
  }

  // Fælles mål (fanen Maal) – "Fælles mål | Se status" i regel-boksen scroller hertil.
  // Månedens mål afgøres dagen efter månedens udgang; sidste måneds resultat vises, når tallene er skrevet ind.
  // Ikon foran en præmie/belønning: valgt i admin ('coin' = Webcoin-mønten, ellers en emoji); uden valg mønt ved Webcoins, ellers 🎁
  function praemieIkon(ikon, praemie) {
    if (ikon === 'coin') return coin();
    if (ikon) return esc(ikon);
    return /webcoin/i.test(praemie || '') ? coin() : '🎁';
  }
  // Emoji-vælger til præmier i admin: knap med det valgte ikon + skjult felt
  var IKON_VALG = ['coin', '🎁', '🍕', '🍔', '🌮', '🍣', '🥐', '🍰', '🧁', '🍩', '🍪', '🍫', '🍦', '🍿', '🥤', '☕', '🍺', '🍷', '🥂', '🍾',
    '🎉', '🏆', '🥇', '⭐', '🎬', '🎮', '🎳', '🎯', '🎤', '🎟️', '🏖️', '✈️', '💆', '🛍️', '🎧', '📚', '💎', '💰', '🔥', '⚡'];
  function ikonFelt(id, ikon) {
    return '<input type="hidden" id="' + id + '" value="' + esc(ikon || '') + '">' +
      '<button type="button" class="btn ikon-knap" data-act="ikon-vaelg" data-felt="' + id + '" title="Vælg ikon" aria-label="Vælg ikon">' + (ikon ? praemieIkon(ikon) : '🎁') + '</button>';
  }

  function decimal(n) { return Number(n).toLocaleString('da-DK', { maximumFractionDigits: 2 }); }
  // Progressbar: fyldet går fra rødt (under 50 %) over orange mod grønt, og er helt grønt, når målet er nået.
  // Under/over: "6,8 t · mål under 6,5 t" / "14 af 20 anmeldelser". Til højre ✓ / ✕ (– uden status).
  // Fyldets farve følger status: lyseblå ved 0 % → Best One-blå ved 99 % (--p, CSS color-mix). Nået = .fuld (dyb grøn).
  function maalFarve(pct) { return Math.max(0, Math.min(99, Math.round(pct))); }
  // Tekst på mørkt fyld: tallet i baren bliver hvidt ved ≥ 60 % (procenten står uden for baren)
  function maalTekst(m) { return m.naaet ? '' : (m.pct >= 60 ? ' lys-v' : ''); }
  function maalRaekke(m, slut) {
    var e = m.enhed ? ' ' + esc(m.enhed) : '';
    var label = m.nu === null ? (slut ? 'Opgøres' : 'Ingen status endnu') : m.retning === 'under'
      ? '<span><b>' + decimal(m.nu) + e + '</b> · mål under ' + decimal(m.graense) + e + '</span>'
      : '<span><b>' + decimal(m.nu) + '</b> af ' + decimal(m.graense) + e + '</span>';
    var ikon = m.nu === null ? '<span class="maal-ikon" title="Ingen status endnu">–</span>'
      : m.naaet ? '<span class="maal-ikon ok" title="' + (slut ? 'Nået' : 'På mål lige nu') + '">✓</span>'
      : '<span class="maal-ikon nej" title="' + (slut ? 'Ikke nået' : 'Ikke på mål lige nu') + '">✕</span>';
    return '<div class="maal-row"><div class="maal-txt"><b>' + esc(m.navn) + '</b><small>' + esc(m.tekst) + '</small></div>' +
      '<div class="bar bar-big' + (m.naaet ? ' fuld' : '') + maalTekst(m) + '"><i style="width:' + m.pct + '%;--p:' + maalFarve(m.pct) + '"></i><span class="bar-label num">' + label + '</span></div>' +
      '<b class="maal-pct num">' + (m.nu === null ? '' : m.pct + ' %') + '</b>' + ikon + '</div>';
  }
  // Belønningen for månedens fælles mål: "Hvis vi når 3 ud af 4 mål i november: Teamfrokost" + hvor mange der er nået lige nu.
  // Ved sidste måned (slut) står resultatet i stedet.
  function maalPraemie(p, slut, mNavn, tag) {
    if (!p || !p.ialt) return '';
    var hvad = p.praemie ? esc(p.praemie) : slut ? 'Ingen belønning' : 'Coming soon'; // en afsluttet måned uden belønning kommer ikke
    var status = slut
      ? '<span class="tag ' + (p.opnaaet ? 'ok' : 'annulleret') + '">' + (p.opnaaet ? 'Nået 🎉' : 'Ikke nået') + '</span>'
      : '<span class="tag' + (p.opnaaet ? ' ok' : '') + '">' + p.naaet + ' af ' + p.ialt + ' på mål lige nu</span>';
    // Denne måneds belønning er et stort blåt kort (som saldo-kortet), så man kan se, hvad der er på spil
    return '<' + (tag || 'div') + ' class="maal-praemie' + (slut ? '' : ' stor') + (p.opnaaet ? ' opnaaet' : '') + '"><span class="mp-ikon" aria-hidden="true">' + praemieIkon(p.ikon, p.praemie) + '</span>' +
      '<div class="mp-txt">' + (slut ? '' : '<span class="mp-eyebrow">Holdets belønning</span>') + '<small>' + (slut ? (mNavn ? cap(mNavn) + ' · ' : '') + p.naaet + ' af ' + p.ialt + ' mål nået · krav ' + p.antal : 'Hvis vi når ' + p.antal + ' ud af ' + p.ialt + ' mål i ' + mNavn) + '</small>' +
      '<b>' + hvad + '</b></div>' + status + (tag === 'summary' ? '<span class="mp-pil" aria-hidden="true"></span>' : '') + '</' + (tag || 'div') + '>';
  }
  // Tidligere måneders resultater – hver måned foldet sammen (kun belønning + Nået/Ikke nået), så siden ikke vokser
  function tidligereResultater(liste) {
    if (!liste || !liste.length) return '';
    return '<h3 class="maal-sub">Tidligere resultater</h3>' + liste.map(function (t) {
      var mn = MAANEDER[Number(t.maaned.slice(5)) - 1];
      var p = t.praemie && t.praemie.ialt ? t.praemie : { ialt: t.maal.length, naaet: t.maal.filter(function (m) { return m.naaet; }).length, antal: t.maal.length, praemie: '' };
      return '<details class="card maal-liste maal-tidl">' + maalPraemie(p, true, mn, 'summary') + t.maal.map(function (m) { return maalRaekke(m, true); }).join('') + '</details>';
    }).join('');
  }
  function faellesMaal() {
    var f = S.faellesMaal || { maal: [], sidste: { maal: [] } };
    var nu = new Date(S.nu);
    var mNavn = MAANEDER[nu.getMonth()], naeste = MAANEDER[(nu.getMonth() + 1) % 12];
    var denne = f.maal.map(function (m) { return maalRaekke(m, false); }).join('');
    var sidste = f.sidste.maal.map(function (m) { return maalRaekke(m, true); }).join('');
    var forrige = MAANEDER[(nu.getMonth() + 11) % 12];
    var ide = '<div class="maal-ide"><span>💡 Har du en idé til hvad vi skal lave næste gang?</span><button class="btn sm" data-act="forslag" data-type="praemie">' + ico('send') + 'Send forslag</button></div>';
    // Ny måned uden mål endnu: sidste måneds mål bliver stående (med resultat), indtil de nye er lagt ind
    if (!denne && sidste) {
      return '<section class="block" id="faelles-maal"><div class="block-head"><h2 class="block-title">Fælles mål</h2><span class="note">Resultat for ' + forrige + ' · nye mål på vej</span></div>' +
        '<div class="card maal-liste">' + maalPraemie(f.sidste.praemie, true) + sidste + ide + '</div></section>';
    }
    return '<section class="block" id="faelles-maal"><div class="block-head"><h2 class="block-title">Fælles mål</h2><span class="note">Afgøres 1. ' + naeste + '</span></div>' +
      '<div class="card maal-liste">' + (denne ? maalPraemie(f.praemie, false, mNavn) + denne : '<p class="faint" style="margin:0">Ingen mål for ' + mNavn + ' endnu.</p>') +
      '<div class="maal-ide"><span>💡 Har du en idé til hvad vi skal lave næste gang?</span><button class="btn sm" data-act="forslag" data-type="praemie">' + ico('send') + 'Send forslag</button></div></div>' +
      (f.tidligere ? tidligereResultater(f.tidligere) : sidste ? '<h3 class="maal-sub">Resultat for ' + forrige + '</h3><div class="card maal-liste">' + maalPraemie(f.sidste.praemie, true) + sidste + '</div>' : '') + '</section>';
  }

  // TV: fælles mål i stort format til skærmen på kontoret (kan castes fra Chrome). Fuld skærm skjuler menuerne,
  // tallene hentes igen hvert 5. minut (tvTimer), og skærmen holdes tændt (Wake Lock), mens den står i fuld skærm.
  function pageTv() {
    var f = S.faellesMaal || { maal: [], sidste: { maal: [] } };
    var nu = new Date(S.nu);
    var slut = !f.maal.length && f.sidste.maal.length;
    var mIdx = slut ? (nu.getMonth() + 11) % 12 : nu.getMonth();
    var aar = slut && nu.getMonth() === 0 ? nu.getFullYear() - 1 : nu.getFullYear();
    var mNavn = MAANEDER[mIdx];
    var maal = slut ? f.sidste.maal : f.maal;
    var hentet = new Date(ui.tvHentet || Date.now());
    var kl = ('0' + hentet.getHours()).slice(-2) + ':' + ('0' + hentet.getMinutes()).slice(-2);
    var fuld = !!document.fullscreenElement;
    return '<div class="tv">' +
      '<div class="tv-head"><div><span class="tv-eyebrow">Fælles mål</span><h1>' + cap(mNavn) + ' ' + aar + '</h1></div>' +
      '<div class="tv-r"><span class="tv-opd">' + (slut ? 'Resultat · nye mål på vej' : 'Afgøres 1. ' + MAANEDER[(mIdx + 1) % 12]) + ' · opdateret ' + kl + '</span>' +
      '<button class="btn tv-knap" data-act="tv-fuld">' + (fuld ? 'Afslut fuld skærm' : '⛶ Fuld skærm') + '</button></div></div>' +
      (maal.length
        ? maalPraemie(slut ? f.sidste.praemie : f.praemie, slut, mNavn).replace('maal-praemie', 'maal-praemie stor') +
          '<div class="card maal-liste tv-liste">' + maal.map(function (m) { return maalRaekke(m, slut); }).join('') + '</div>'
        : '<div class="card"><div class="empty">Ingen fælles mål for ' + mNavn + ' endnu.</div></div>') +
      '</div>';
  }
  // Nye tal hvert 5. minut, mens TV-siden er åben (synken i backend kører hver time)
  setInterval(function () {
    if (route() !== 'tv' || !S || document.hidden) return;
    refresh().then(function () { ui.tvHentet = Date.now(); render(); }).catch(function () {});
  }, 5 * 60 * 1000);
  var tvLaas = null;
  document.addEventListener('fullscreenchange', function () {
    if (document.fullscreenElement && navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { tvLaas = l; }).catch(function () {});
    if (!document.fullscreenElement && tvLaas) { tvLaas.release().catch(function () {}); tvLaas = null; }
    render();
  });

  // "Andet?"-række med én hvid knap, der sender et forslag direkte til admin
  function forslagRaekke(billede, navn, undertekst, type, kan) {
    return '<div class="row forslag-row">' + billede +
      '<div class="row-main"><b>' + esc(navn) + '</b>' + (undertekst ? '<small class="variants">' + esc(undertekst) + '</small>' : '') + '</div>' +
      '<div class="row-acts"><button class="btn" data-act="forslag" data-type="' + type + '"' + (kan ? '' : ' disabled') + '>' + ico('send') + 'Send forslag</button></div></div>';
  }

  // Konfetti i Best One-farver. Ren DOM + CSS-animation, ryddes op efter 4 sek.
  function konfetti() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var farver = ['#225581', '#2f74b5', '#79b0ff', '#c9dcf2', '#ffffff', '#8b97ab'];
    var boks = document.createElement('div');
    boks.className = 'confetti';
    for (var i = 0; i < 140; i++) {
      var c = document.createElement('i');
      var w = 6 + Math.random() * 6;
      c.style.cssText = 'left:' + (Math.random() * 100) + 'vw;width:' + w + 'px;height:' + (w * (0.4 + Math.random() * 0.8)) + 'px;background:' + farver[i % farver.length] +
        ';animation-duration:' + (2.2 + Math.random() * 1.6) + 's;animation-delay:' + (Math.random() * 0.4) + 's;--dx:' + ((Math.random() - 0.5) * 40) + 'vw;--rot:' + (360 + Math.random() * 720) + 'deg';
      boks.appendChild(c);
    }
    document.body.appendChild(boks);
    setTimeout(function () { boks.remove(); }, 4500);
  }

  // ---------- Månedens Webber ----------

  // Påmindelse øverst på forsiden de sidste 10 dage af måneden – kun for medarbejdere, der ikke har stemt endnu.
  // Klik ruller ned til Månedens Webber.
  function stemBanner() {
    var m = S.mdk;
    if (!m || S.me.admin || m.minStemme || !S.kolleger || !S.kolleger.length) return '';
    var nu = new Date(S.nu);
    var sidsteDag = new Date(nu.getFullYear(), nu.getMonth() + 1, 0).getDate();
    var tilbage = sidsteDag - nu.getDate(); // 0 = sidste dag
    if (tilbage > 9) return '';
    var hvornaar = tilbage === 0 ? 'i dag er sidste dag' : tilbage === 1 ? 'kun 1 dag tilbage' : tilbage + ' dage tilbage';
    return '<button class="stem-banner" data-act="til-mdk"><span class="sb-ikon" aria-hidden="true">🏆</span>' +
      '<span class="sb-tekst"><b>Husk at stemme på Månedens Webber</b><small>' + cap(MAANEDER[nu.getMonth()]) + ' slutter snart – ' + hvornaar + '.</small></span>' +
      '<span class="sb-knap">Stem nu ↓</span></button>';
  }

  function kollega(kanKoebe) {
    var m = S.mdk;
    if (!m) return '';
    var mNavn = MAANEDER[Number(m.maaned.slice(5)) - 1];
    var nu = new Date(S.nu);
    var dageTilbage = new Date(nu.getFullYear(), nu.getMonth() + 1, 0).getDate() - nu.getDate();
    var forrigeNavn = MAANEDER[(nu.getMonth() + 11) % 12];
    var naesteNavn = MAANEDER[(nu.getMonth() + 1) % 12];
    var kandidater = S.kolleger.filter(function (u) { return u.gruppe; });
    var forkort = function (navn) { return String(navn || '').split(' ').map(function (x) { return x[0]; }).join('').slice(0, 2).toUpperCase(); };

    // Venstre: kun sidste måneds vinder. Ingen vinder endnu = tom plads, der teaser at det kan være dig.
    var spot = '<div class="mdk-spot"><span class="saldo-deco" aria-hidden="true">' + bMark() + '</span>' +
      (m.sidste
        ? '<span class="mdk-eyebrow">Vinder i ' + MAANEDER[Number(m.sidste.maaned.slice(5)) - 1] + '</span>' +
          '<div class="mdk-winner"><span class="mdk-crown">🏆</span>' + pAvatar(m.sidste.initialer, m.sidste.initialer || forkort(m.sidste.navn), 'mdk-avatar') + '</div>' +
          '<b class="mdk-name">' + esc(m.sidste.navn) + '</b>'
        : m.afventer
        ? '<span class="mdk-eyebrow">Vinder i ' + forrigeNavn + '</span>' +
          '<div class="mdk-winner"><span class="mdk-crown">🥁</span><span class="mdk-avatar empty">?</span></div>' +
          '<b class="mdk-name">Afsløres snart</b><span class="mdk-tease">Vinderen afsløres til briefingen</span>'
        : '<span class="mdk-eyebrow">Vinderen i ' + mNavn + '</span>' +
          '<div class="mdk-winner"><span class="mdk-crown faded">🏆</span><span class="mdk-avatar empty">?</span></div>' +
          '<b class="mdk-name">Det kunne være dig!</b><span class="mdk-tease">Den første vinder kåres 1. ' + naesteNavn + '</span>') +
      '</div>';

    // Højre: denne måneds afstemning med præmie og deadline øverst
    var fakta = '<div class="mdk-meta"><span class="mdk-pill">' + praemieIkon(m.praemieIkon, m.praemie) + '<small>Præmie</small><b>' + (m.praemie ? esc(m.praemie) : 'Coming soon') + '</b></span>' +
      '<span class="mdk-pill">⏳<small>Slutter om</small><b>' + (dageTilbage === 0 ? 'i dag' : dageTilbage + (dageTilbage === 1 ? ' dag' : ' dage')) + '</b></span></div>';
    var hoejre;
    if (m.minStemme) {
      hoejre = '<h3 class="mdk-q">Tak for din stemme</h3>' + fakta +
        '<div class="mdk-voted">' + pAvatar(m.minStemme.initialer, m.minStemme.initialer || forkort(m.minStemme.navn), 'mdk-avatar sm') + '<div><b>' + esc(m.minStemme.navn) + '</b>' +
        (m.minStemme.begrundelse ? '<q>' + esc(m.minStemme.begrundelse) + '</q>' : '') + '</div></div>' +
        '<p class="mdk-fine">Vinderen findes, når ' + mNavn + ' er slut. Kun admin kan se stemmerne.</p>';
    } else if (kanKoebe) {
      hoejre = '<h3 class="mdk-q">Hvem gør en forskel i ' + mNavn + '?</h3>' + fakta +
        '<p class="mdk-why">Stem på en i web der har hjulpet dig, gjort noget ekstra eller bare løftet stemningen. Giv din bedste begrundelse og stem én gang hver måned.</p>' +
        '<div class="mdk-select"><select class="input" id="mdk-til"><option value="">Vælg en kollega</option>' +
          kandidater.map(function (u) { return '<option value="' + esc(u.initialer) + '">' + esc(u.navn) + ' · ' + esc(u.gruppe) + '</option>'; }).join('') +
        '</select></div>' +
        '<textarea class="input vote-why" id="mdk-hvorfor" rows="2" maxlength="500" placeholder="Hvorfor?"></textarea>' +
        '<div class="mdk-send"><button class="btn primary" data-act="stem">Stem</button><span class="mdk-fine">Én stemme i ' + mNavn + '</span></div>';
    } else {
      hoejre = '<h3 class="mdk-q">Hvem gør en forskel i ' + mNavn + '?</h3>' + fakta + '<p class="mdk-why">Medarbejderne stemmer her. Du kan se stillingen under Admin → Konkurrencer.</p>';
    }

    return '<section class="block" id="mdk"><h2 class="block-title">Månedens Webber</h2><div class="card mdk2">' + spot + '<div class="mdk-vote">' + hoejre + '</div></div></section>';
  }


  // ---------- Feelin' Lucky? – tombola ----------
  // En vandret rulle med præmiekort kører forbi markøren, sætter farten ned og stopper på gevinsten.
  // Gevinsten afgøres i backend (spin); rullen bygges bare, så vinderkortet lander under markøren.

  var KORT_B = 128; // kortets bredde + mellemrum (px) – skal matche CSS (.reel-card 120px + 8px gap)

  // Sjældenhed som i CS-kasser: farvet stribe i bunden af kortet (grå → blå nuancer → guld)
  function reelSjaelden(f) {
    if (f.hoved) return 'r-guld';
    if (f.type === 'intet') return 'r0';
    var vaerdi = f.type === 'webcoins' ? f.beloeb : ({ 'Hvid Monster': 15, 'Sodavand': 10, 'Mini Candybar': 5, 'Mini Chipspose': 5, 'Mini Slikpose': 5 }[f.navn] || 10);
    return vaerdi >= 30 ? 'r3' : vaerdi >= 15 ? 'r2' : 'r1';
  }

  function reelKort(f) {
    var cls = (f.hoved ? 'hoved' : f.type === 'intet' ? 'nitte' : f.type === 'vare' ? 'vare' : 'coins') + ' ' + reelSjaelden(f);
    var ikon = f.type === 'webcoins' ? coin('coin-reel') : (f.ikon ? esc(f.ikon) : '');
    var indhold = (ikon ? '<span class="rico">' + ikon + '</span>' : '') + (f.type === 'webcoins'
      ? '<b class="num">' + fmt(f.beloeb) + '</b><small>' + enhed(f.beloeb) + '</small>'
      : '<b class="txt">' + esc(f.navn) + '</b>');
    return '<div class="reel-card ' + cls + '">' + indhold + '</div>';
  }

  // Kort til rullen – kun visuelt, afgør ikke gevinsten. Fordelingen er balanceret, så man ser
  // varer lige så tit som Webcoins: kategori først (vare 45 %, Webcoins 40 %, Nitte 15 %), så en præmie
  // i kategorien. To Webcoins-kort står aldrig lige efter hinanden, og samme præmie ikke inden for 2 kort.
  function reelKat(f) { return f.type === 'webcoins' ? 'coins' : f.type === 'intet' ? 'nitte' : 'vare'; }
  function reelTraek(felter, forrige) {
    forrige = (forrige || []).filter(Boolean);
    var undgaa = forrige.map(function (f) { return f.navn; });
    var sidsteKat = forrige.length ? reelKat(forrige[forrige.length - 1]) : '';
    var kat = { vare: [], coins: [], nitte: [] };
    felter.forEach(function (f) { kat[reelKat(f)].push(f); });
    var vaegt = { vare: kat.vare.length ? 45 : 0, coins: kat.coins.length ? (kat.vare.length ? 40 : 85) : 0, nitte: kat.nitte.length ? 15 : 0 };
    // Med varer på hjulet står to Webcoins-kort aldrig i træk; er det kun Webcoins (+ Nitte), må de gerne
    if (sidsteKat === 'coins' && kat.vare.length) vaegt.coins = 0;
    if (sidsteKat === 'nitte') vaegt.nitte = 0;
    for (var forsoeg = 0; forsoeg < 20; forsoeg++) {
      var sum = vaegt.vare + vaegt.coins + vaegt.nitte, x = Math.random() * sum;
      var k = x < vaegt.vare ? 'vare' : x < vaegt.vare + vaegt.coins ? 'coins' : 'nitte';
      var liste = kat[k].filter(function (f) { return undgaa.indexOf(f.navn) < 0; });
      if (!liste.length) continue;
      // Hovedpræmien vises sjældnere end de andre
      var vl = liste.map(function (f) { return f.hoved ? 0.35 : 1; });
      var y = Math.random() * vl.reduce(function (a, b) { return a + b; }, 0);
      for (var i = 0; i < liste.length; i++) { y -= vl[i]; if (y <= 0) return liste[i]; }
      return liste[liste.length - 1];
    }
    return felter.filter(function (f) { return undgaa.indexOf(f.navn) < 0; })[0] || felter[0];
  }

  function reelStart(felter) {
    var kort = [];
    for (var i = 0; i < 24; i++) kort.push(reelTraek(felter, kort.slice(-2)));
    // Sømløst loop: sidste og første kort må heller ikke være to Webcoins / samme præmie
    if (felter.some(function (f) { return f.type === 'vare'; }) && reelKat(kort[0]) === 'coins' && reelKat(kort[23]) === 'coins' || kort[0].navn === kort[23].navn) kort[23] = reelTraek(felter, [kort[22], kort[0]]);
    return kort;
  }

  // Tomgang: JS flytter rullen langsomt og husker positionen (ui.idle), så den aldrig springer tilbage ved
  // opdateringer. Den kører også, når musen er over den, og er slået fra ved "Reducer bevægelse".
  // Ved "Drej hjulet" (spinStart) tager rullen fart med det samme, mens backend afgør gevinsten (ca. 2–5 sek. hos
  // Google). Imens kører den på en lang række nye kort (ui.spin), så man aldrig ser de samme kort komme igen.
  // Når svaret kommer, tager reelKoer over med samme fart og bremser ned på vinderen.
  var IDLE_FART = 75; // px pr. sekund
  var SPIN_FART = 1400, SPIN_ACC = 2800; // px/sek. og px/sek² mens vi venter på backend
  var STOP_TID = 5; // sek. fra svaret kommer, til rullen står stille
  function spinStart() {
    var spor = document.getElementById('reel');
    if (!spor || !ui.reelStartKort || ui.reel || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    // Samme kort som nu (tomgangens dobbelte række) + nye bagved – det synlige skifter ikke
    var kort = ui.reelStartKort.concat(ui.reelStartKort);
    spinFlere(kort, 120);
    ui.spin = { kort: kort, x: ui.idleOffset || 0, fart: IDLE_FART };
    spor.classList.remove('tomgang');
    spor.innerHTML = kort.map(reelKort).join('');
  }
  function spinFlere(kort, n) {
    var felter = S.hjul.felter;
    for (var i = 0; i < n; i++) kort.push(reelTraek(felter, kort.slice(-2)));
  }
  function spinStop() {
    ui.spin = null;
    ui.reel = null;
  }
  function idleLoop(ts) {
    var spor = document.getElementById('reel');
    var sidst = ui.idleTs || ts;
    ui.idleTs = ts;
    var dt = Math.min(100, ts - sidst) / 1000;
    if (spor && ui.spin && !ui.spin.stopper) {
      var sp = ui.spin;
      sp.fart = Math.min(SPIN_FART, sp.fart + SPIN_ACC * dt);
      sp.x += dt * sp.fart;
      // Venter vi længe, fyldes der flere kort på
      if ((sp.x + 2000) / KORT_B > sp.kort.length) {
        var fra = sp.kort.length;
        spinFlere(sp.kort, 60);
        spor.insertAdjacentHTML('beforeend', sp.kort.slice(fra).map(reelKort).join(''));
      }
      spor.style.transform = 'translateX(' + (-sp.x).toFixed(1) + 'px)';
    } else if (spor && spor.classList.contains('tomgang') && ui.reelStartKort) {
      var periode = ui.reelStartKort.length * KORT_B;
      ui.idleOffset = ((ui.idleOffset || 0) + dt * IDLE_FART) % periode;
      spor.style.transform = 'translateX(' + (-ui.idleOffset).toFixed(1) + 'px)';
    }
    requestAnimationFrame(idleLoop);
  }
  if (!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) requestAnimationFrame(idleLoop);

  // Lille i-ikon med chancerne (vises ved hover), samlet pr. præmie og sorteret efter præmiens størrelse (største først, Nitte sidst)
  function chancePop(felter) {
    var samlet = {};
    felter.forEach(function (f) { var k = f.navn; samlet[k] = samlet[k] || { navn: k, ikon: f.type === 'webcoins' ? coin() : esc(f.ikon || ''), andel: 0, vaerdi: f.type === 'webcoins' ? Number(f.beloeb) || 0 : f.type === 'intet' ? -1 : 0 }; samlet[k].andel += f.andel || 0; });
    var rk = Object.keys(samlet).map(function (k) { return samlet[k]; }).sort(function (a, b) { return b.vaerdi - a.vaerdi || b.andel - a.andel; });
    return '<span class="info chance-info" tabindex="0"><span class="info-mini" aria-label="Se chancerne">' + ico('info') + '</span>' +
      '<span class="pop" role="tooltip"><b class="pop-title">Chancer pr. drej</b>' + rk.map(function (x) {
        return '<div class="rule"><span class="chance-navn">' + x.ikon + ' ' + esc(x.navn) + '</span><b class="num">' + (x.andel * 100).toFixed(1).replace('.', ',').replace(',0', '') + ' %</b></div>';
      }).join('') + '</span></span>';
  }

  // Nedtælling (t:mm:ss, over et døgn "2 dage 14:22:05"). Opdateres hvert sekund af timeren nedenfor.
  function nedtaelling(tid) {
    var ms = Math.max(0, new Date(tid) - Date.now()), sek = Math.floor(ms / 1000);
    var dg = Math.floor(sek / 86400), t = Math.floor(sek % 86400 / 3600), m = Math.floor(sek % 3600 / 60), x = sek % 60;
    return (dg ? dg + (dg === 1 ? ' dag ' : ' dage ') + ('0' + t).slice(-2) : t) + ':' + ('0' + m).slice(-2) + ':' + ('0' + x).slice(-2);
  }
  function plusUge(iso) { var d = new Date(iso); d.setDate(d.getDate() + 7); return d.toISOString(); }
  setInterval(function () {
    var el = document.getElementById('fredag-ur');
    if (!el) return;
    el.textContent = nedtaelling(el.dataset.slut || el.dataset.start);
    // Når et tidspunkt passeres (fredag 8 og 16, midnat for dagens drej), skiftes hjulets state lokalt, og kun hjulet
    // tegnes igen – resten af siden (fx en halvskrevet begrundelse) røres ikke. Backend afgør stadig ved klik.
    // Ingen engangs-spærre: kommer der et gammelt svar fra backend bagefter, skiftes der bare igen (ingen løkke –
    // efter et skift ligger næste tidspunkt i fremtiden).
    var h = S && S.hjul, fr = h && h.fredag, nu = Date.now(), skift = false;
    if (!fr || ui.spinning || ui.koeb) return;
    if (fr.aktiv && fr.slut && new Date(fr.slut) <= nu) {
      // Kl. 16: drejet forsvinder
      if (fr.klar) h.klar = Math.max(0, h.klar - 1);
      h.fredag = { aktiv: false, brugt: false, klar: false, slut: '', tekst: fr.tekst, naeste: fr.naeste, naesteSlut: fr.naesteSlut };
      skift = true;
    } else if (!fr.aktiv && fr.naeste && new Date(fr.naeste) <= nu) {
      // Fredag kl. 8: nyt drej klar til at låse op (til kl. 16 samme dag – tidspunktet kommer fra backend)
      var slut = fr.naesteSlut;
      if (!slut) { var d = new Date(fr.naeste); d.setHours(16, 0, 0, 0); slut = d.toISOString(); }
      h.fredag = { aktiv: true, brugt: false, klar: false, slut: slut, tekst: fr.tekst, naeste: plusUge(fr.naeste), naesteSlut: plusUge(slut) };
      skift = true;
    }
    if (h.dagensBrugt && h.dagNaeste && new Date(h.dagNaeste) <= nu) { h.dagensBrugt = false; skift = true; } // midnat: nyt drej
    if (!skift) return;
    var sek = el.closest('section');
    if (sek) sek.outerHTML = lucky(ui.luckyKan);
  }, 1000);

  // Drej-knappen låses op med det samme; købet/oplåsningen gemmes i baggrunden (ui.koeb). Trykker man Drej, før det er
  // bekræftet, kører rullen allerede, og drejet sendes først, når det er gået igennem. Saldoen trækkes kun i backend.
  // ekstra(true/false) sætter/fjerner ekstra felter i state (fx fredagsdrejet), så knapperne passer med det samme.
  function laasOpDrej(action, ekstra) {
    ui.reel = null;
    var laasOp = function () { S.hjul.klar = 1; if (ekstra) ekstra(true); };
    laasOp();
    render();
    var faerdig = venter(laasOp);
    ui.koeb = api(action).then(function () {
      faerdig();
      ui.koeb = null;
      if (!ui.spinning) refresh().catch(function () {});
      return true;
    }, function (e) {
      faerdig();
      ui.koeb = null;
      S.hjul.klar = 0;
      if (ekstra) ekstra(false);
      if (!ui.spinning) render();
      if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') toast('Det gik ikke', e.message, true);
      // Svaret kan være gået tabt, selvom backend gemte det – hent den rigtige status, så knapperne passer
      if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED' && !ui.spinning) refresh().catch(function () {});
      return false;
    });
  }

  function lucky(kanKoebe) {
    ui.luckyKan = kanKoebe;
    if (ui.fraCache) kanKoebe = false; // den gemte side kan være gammel – knapperne åbner, når de friske tal er hentet
    var h = S.hjul;
    if (!h || !h.felter.length) return '';
    var klar = h.klar > 0;
    var kanKoebeDrej = kanKoebe && !klar && !h.dagensBrugt && S.stats.saldo >= h.pris;
    // Gratis fredagsdrej: aktiv fredag 08–16 (backend afgør). Låst op = drejet står klar (klar) til kl. 16.
    var fr = h.fredag || { aktiv: false, tekst: 'Klar fredag: kl. 08:00', naeste: '' };
    var frKan = fr.aktiv && !fr.brugt && !klar && kanKoebe;
    var fredag = '<div class="fredag-drej"><button class="btn lg fredag-knap' + (frKan ? ' klar' : '') + '" data-act="fredag-drej"' + (frKan ? '' : ' disabled') + '>' +
      (fr.aktiv && fr.brugt ? ico('unlock') + (fr.klar ? 'Free Spin låst op' : 'Free Spin brugt') : frKan ? '<span class="btn-emoji">🎁</span>Unlock Free Friday Spin!' : ico('lock') + 'Unlock Free Friday Spin!') + '</button>' +
      '<small class="fredag-tid">' + (fr.aktiv && !(fr.brugt && !fr.klar) ? 'Udløber om <b class="num" id="fredag-ur" data-slut="' + esc(fr.slut) + '">' + nedtaelling(fr.slut) + '</b>'
        : fr.naeste ? 'Klar om <b class="num" id="fredag-ur" data-start="' + esc(fr.naeste) + '">' + nedtaelling(fr.naeste) + '</b>' : esc(fr.tekst)) + '</small></div>';
    var knapper = '<div class="lucky-acts">' + fredag +
      (klar
        ? '<span class="tag ny">' + ico('unlock') + 'Dit drej er klar</span>'
        : '<button class="btn lg" data-act="koeb-drej"' + (kanKoebeDrej ? '' : ' disabled') + '>' + (h.dagensBrugt ? 'Næste drej i morgen' : 'Køb et drej') + '</button>') +
      '<button class="btn primary lg' + (klar ? '' : ' locked') + '" data-act="spin"' + (klar && kanKoebe ? '' : ' disabled') + '>' + (klar ? '<span class="btn-emoji">🎰</span>' : ico('lock')) + 'Drej hjulet</button></div>';
    // Uden et nyligt resultat ruller tombolaen langsomt i ring for at friste (rækken er dubleret, så loopet er sømløst)
    if (!ui.reelStartKort) ui.reelStartKort = reelStart(h.felter);
    var start = ui.reelStartKort.map(reelKort).join('');
    // Tegnes siden om midt i et drej, tegnes rullen præcis som den står (alle kortene og positionen), så den ikke
    // løber tom for kort eller hopper tilbage til tomgangen
    var spor = ui.spin ? ui.spin.kort.map(reelKort).join('') : ui.reel ? ui.reel.html : start + start;
    var x = ui.spin ? -ui.spin.x : ui.reel ? ui.reel.x : -(ui.idleOffset || 0);
    var tomgang = !ui.reel && !ui.spin;
    return '<section class="block"><h2 class="block-title">Feelin\' Lucky?</h2><div class="card lucky2">' +
      '<div class="reel" id="reel-box"><span class="reel-marker"></span><div class="reel-track' + (tomgang ? ' tomgang' : '') + '" id="reel" style="transform:translateX(' + x + 'px)">' + spor + '</div></div>' +
      '<div class="lucky-bund"><div class="lucky-price"><span class="lp-label">Drej hjulet</span>' + chancePop(h.felter) +
      '<span class="row-price num"><span class="amt">' + fmt(h.pris) + '</span><span class="unit">' + enhed(h.pris) + '</span>' + coin() + '</span></div>' +
      knapper + '</div></div></section>';
  }

  // Bygger en ny rulle med vinderen på plads nr. VINDER og animerer den ind under markøren
  // Rullen kører allerede (spinStart): kortene, man kan se, bliver stående, og vinderen lægges ind længere fremme.
  // Bremsningen starter med præcis den fart, rullen har, så der ikke er noget hop, og varer STOP_TID sek.
  function reelBrems(res, vinder, faerdig) {
    var box = document.getElementById('reel-box'), spor = document.getElementById('reel');
    var sp = ui.spin, felter = S.hjul.felter;
    sp.stopper = true;
    var bredde = box.clientWidth;
    var v = Math.max(sp.fart, 600);
    // En bremsekurve, der starter med ca. 2,8 gange gennemsnitsfarten, ser naturlig ud
    var D = v * STOP_TID / 2.8;
    var foersteFri = Math.ceil((sp.x + bredde) / KORT_B) + 1; // første kort, man ikke kan se endnu
    var VINDER = Math.max(foersteFri + 3, Math.round((sp.x + D + bredde / 2 - 60) / KORT_B));
    var kort = sp.kort.slice(0, foersteFri);
    for (var i = kort.length; i < VINDER + 6; i++) {
      var naer = i >= VINDER - 2 && i <= VINDER + 2 && i !== VINDER;
      kort.push(i === VINDER ? vinder : reelTraek(felter, kort.slice(-2).concat(naer ? [vinder] : [])));
    }
    var html = kort.map(reelKort).join('');
    var st = stopPos(VINDER, bredde), slut = st.slut, forbi = st.forbi;
    var x0 = -sp.x, laengde = x0 - forbi;
    // Kurvens start-hældning = fart × tid ÷ strækning → samme fart som lige før
    var y1 = Math.min(1, 0.2 * v * STOP_TID / laengde);
    ui.reel = { html: html, x: slut };
    ui.spin = null;
    spor.classList.remove('tomgang'); // ellers overtager tomgangen rullen og trækker den tilbage
    spor.style.transition = 'none';
    spor.innerHTML = html;
    spor.style.transform = 'translateX(' + x0.toFixed(1) + 'px)';
    void spor.offsetWidth;
    box.classList.remove('stoppet');
    spor.style.transition = 'transform ' + STOP_TID + 's cubic-bezier(.2,' + y1.toFixed(3) + ',.25,1)';
    spor.style.transform = 'translateX(' + forbi + 'px)';
    setTimeout(function () {
      spor.style.transition = 'transform .5s ease-in-out';
      spor.style.transform = 'translateX(' + slut + 'px)';
    }, STOP_TID * 1000 + 50);
    setTimeout(function () {
      var nu = document.getElementById('reel'), nb = document.getElementById('reel-box');
      var k = nu && nu.children[VINDER];
      if (k) k.classList.add('vinder');
      if (nb) nb.classList.add('stoppet');
      setTimeout(faerdig, 900);
    }, STOP_TID * 1000 + 600);
  }

  // Hvor rullen stopper: markøren står et tilfældigt sted på vinderkortet og glider lidt forbi, før den retter sig ind.
  // Både stoppet og det yderste punkt af glidet holdes mindst 25 px inde på vinderkortet (kortet er 120 px), så det
  // aldrig ligner, at markøren står på nabokortet. Sporet har 8 px luft til venstre (padding-left i CSS).
  function stopPos(vinder, bredde) {
    var forskyd = -35 + Math.random() * 45;  // markørens afstand fra kortets midte ved stop (−35 … +10)
    var glid = 8 + Math.random() * 15;       // ekstra glid forbi (8–23 px) → yderste punkt højst +33
    var slut = -(8 + vinder * KORT_B + 60 - bredde / 2 + forskyd);
    return { slut: slut, forbi: slut - glid };
  }

  function reelKoer(res, faerdig) {
    var box = document.getElementById('reel-box'), spor = document.getElementById('reel');
    var felter = S.hjul.felter;
    var vinder = felter.filter(function (f) { return f.id === res.id; })[0] || res;
    if (ui.spin && spor && box) return reelBrems(res, vinder, faerdig);
    // Start med præcis de kort, der står nu (tomgang), så rullen fortsætter flydende fra hvor den er
    var startKort = ui.reel ? [] : (ui.reelStartKort || []).concat(ui.reelStartKort || []);
    var x0 = ui.reel ? 0 : -(ui.idleOffset || 0);
    var VINDER = startKort.length + 62, ANTAL = VINDER + 6;
    var kort = startKort.slice();
    for (var i = kort.length; i < ANTAL; i++) {
      // Kortene lige omkring vinderen må ikke være samme præmie som vinderen
      var naer = i >= VINDER - 2 && i <= VINDER + 2 && i !== VINDER;
      kort.push(i === VINDER ? vinder : reelTraek(felter, kort.slice(-2).concat(naer ? [vinder] : [])));
    }
    var html = kort.map(reelKort).join('');
    var bredde = box ? box.clientWidth : 600;
    var st = stopPos(VINDER, bredde), slut = st.slut, forbi = st.forbi; // stopper ikke altid midt på kortet, glider lidt forbi
    ui.reel = { html: html, x: slut };
    if (!spor || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) { faerdig(); return; }
    spor.classList.remove('tomgang');
    spor.style.transition = 'none';
    spor.innerHTML = html;
    spor.style.transform = 'translateX(' + x0.toFixed(1) + 'px)';
    void spor.offsetWidth; // tving browseren til at tegne startpositionen
    box.classList.remove('stoppet');
    // 8,5 sek. med en lang, langsom afslutning
    spor.style.transition = 'transform 8.5s cubic-bezier(.06,.62,.04,1)';
    spor.style.transform = 'translateX(' + forbi + 'px)';
    setTimeout(function () {
      spor.style.transition = 'transform .5s ease-in-out';
      spor.style.transform = 'translateX(' + slut + 'px)';
    }, 8550);
    setTimeout(function () {
      var nu = document.getElementById('reel'), nb = document.getElementById('reel-box');
      var k = nu && nu.children[VINDER];
      if (k) k.classList.add('vinder');
      if (nb) nb.classList.add('stoppet');
      setTimeout(faerdig, 900);
    }, 9100);
  }

  function visGevinst(res) {
    var tekst = res.type === 'webcoins' ? '+' + wc(res.beloeb) + ' er lagt på din saldo.'
      : res.type === 'vare' ? 'Den bliver leveret til dig. Der kan være lidt ventetid.'
      : 'Bedre held næste gang.';
    var besked = res.type === 'vare' ? 'Admin har fået besked, hold øje med din chat.'
      : res.type === 'webcoins' ? 'Admin har fået besked om din gevinst.' : '';
    var ikon = res.type === 'webcoins' ? coin('coin-xl') : '<div class="win-ico">' + esc(res.ikon || '🎁') + '</div>';
    openModal('<div class="closed">' + ikon +
      '<h2>' + (res.type === 'intet' ? 'Ingen gevinst denne gang' : 'Du vandt ' + esc(res.navn) + '!') + '</h2>' +
      '<p>' + esc(tekst) + '</p>' + (besked ? '<p class="win-besked">📣 ' + esc(besked) + '</p>' : '') + '<button class="btn primary grow" data-act="close">' + (res.type === 'intet' ? 'Øv' : 'Fedt!') + '</button></div>');
  }

  // Ikon og farve pr. posteringstype i aktivitetslisten
  var AKT = {
    optjent: ['in', 'down'], gevinst: ['in', 'star'], refusion: ['in', 'sync'],
    koeb: ['out', 'cart'], hjul: ['out', 'coin'], projekt: ['out', 'heart'],
    gave: ['gift', 'gift'], gave_modtaget: ['gift', 'gift'], justering: ['neutral', 'list'],
    donation: ['gift', 'gift'], donation_modtaget: ['in', 'gift']
  };

  // Små gave-ikoner som visuel tæller (max 8, derefter +n)
  function giftDots(n, cls) {
    if (!n) return '';
    var vis = Math.min(n, 8), out = '';
    for (var i = 0; i < vis; i++) out += '<span class="gdot ' + cls + '">' + ico('gift') + '</span>';
    return out + (n > vis ? '<span class="faint" style="font-size:12px">+' + (n - vis) + '</span>' : '');
  }

  function pageProfil() {
    var me = S.me, st = S.stats, nu = new Date(S.nu);
    var mNavn = MAANEDER[nu.getMonth()];
    var fane = ui.profilFane || 'bestillinger';

    var head = '<section class="profile-card"><span class="saldo-deco" aria-hidden="true">' + bMark() + '</span>' + avatar(me, true) +
      '<div class="pc-who">' + (me.gruppe ? '<span>' + esc(me.gruppe) + '</span>' : '') + '<h1>' + esc(me.navn) + '</h1></div>' +
      '<div class="pc-saldo"><b class="num">' + wc(st.saldo) + coin() + '</b></div></section>';

    var del = function (v) { return st.brugt > 0 ? Math.max(0, v / st.brugt * 100) : 0; };
    var stats = '<div class="pstats">' +
      '<div class="pstat"><div class="pstat-top"><span class="pico in">' + ico('down') + '</span><span>Optjent i ' + mNavn + '</span></div>' +
      '<b class="num">' + wc(st.optjentMaaned) + '</b>' + spark(st.forloeb.map(function (f) { return f.beloeb; })) +
      '<small class="pstat-ialt num">I alt ' + wc(st.optjentTotal) + '</small></div>' +
      '<div class="pstat"><div class="pstat-top"><span class="pico out">' + ico('cart') + '</span><span>Brugt i alt</span></div>' +
      '<b class="num">' + wc(st.brugt) + '</b>' +
      '<div class="split"><i class="s1" style="width:' + del(st.brugtSelv).toFixed(1) + '%"></i><i class="s2" style="width:' + del(st.givet).toFixed(1) + '%"></i><i class="s4" style="width:' + del(st.spins).toFixed(1) + '%"></i></div>' +
      '<div class="legend num"><span><i class="s1"></i>Selv ' + fmt(st.brugtSelv) + '</span><span><i class="s2"></i>Donationer ' + fmt(st.givet) + '</span><span><i class="s4"></i>Spins ' + fmt(st.spins) + '</span></div></div>' +
      '<div class="pstat"><div class="pstat-top"><span class="pico gift">' + ico('gift') + '</span><span>Donationer</span></div>' +
      '<b class="num">' + st.givetAntal + ' givet</b>' +
      '<div class="gift-row">' + giftDots(st.givetAntal, 'giv') + '</div>' +
      '<small class="num">' + st.gaverModtaget + ' modtaget</small></div>' +
      '</div>';

    // Aktivitet = optjening og forbrug samlet: hver anmeldelse, sag, bestilling … på sin egen dato
    var faner = { bestillinger: 'Bestillinger', aktivitet: 'Aktivitet' };
    if (!faner[fane]) fane = 'aktivitet';
    var tabs = '<nav class="ptabs">' + Object.keys(faner).map(function (k) {
      return '<button class="' + (fane === k ? 'on' : '') + '" data-act="pfane" data-f="' + k + '">' + faner[k] + '</button>';
    }).join('') + '</nav>';

    var indhold;
    if (fane === 'bestillinger') {
      indhold = S.bestillinger.length ? S.bestillinger.map(function (b) {
        var tekst = b.fra === me.initialer
          ? (b.til !== b.fra ? b.vare + ' til ' + b.tilNavn : b.vare)
          : b.vare + ' fra ' + b.fraNavn;
        var b2 = b.fra === me.initialer ? -b.pris : 0;
        var type = b.fra !== me.initialer || b.til !== b.fra ? 'gift' : 'out';
        return '<div class="prow"><span class="pico ' + type + '">' + ico(type === 'gift' ? 'gift' : 'cart') + '</span>' +
          '<div class="row-main"><b>' + esc(tekst) + '</b><small>' + dato(b.tid) + '</small></div>' + statusTag(b) +
          '<span class="pamt num">' + (b2 ? beloebCell(b2) : '<span class="zero">Gave</span>') + '</span></div>';
      }).join('') : '<div class="empty">Intet bestilt endnu.</div>';
    } else {
      var grupper = [], sidst = null;
      // Grupperet efter den måned posteringen hører til (optjening tæller i den måned, den er tjent)
      S.historik.slice().sort(function (x, y) { return String(y.maaned).localeCompare(String(x.maaned)) || String(y.tid).localeCompare(String(x.tid)); }).forEach(function (p) {
        var k = String(p.maaned || String(p.tid).slice(0, 7));
        if (k !== sidst) { grupper.push({ maaned: k, rows: [] }); sidst = k; }
        grupper[grupper.length - 1].rows.push(p);
      });
      indhold = grupper.length ? grupper.map(function (g) {
        var ind = 0, ud = 0;
        g.rows.forEach(function (p) { if (p.beloeb > 0) ind += p.beloeb; else ud -= p.beloeb; });
        return '<div class="pmonth"><span>' + esc(cap(MAANEDER[Number(g.maaned.slice(5)) - 1] || '')) + ' ' + esc(g.maaned.slice(0, 4)) + '</span>' +
          '<span class="pmonth-sum num">' + (ind ? '<span class="plus">+' + fmt(ind) + '</span>' : '') + (ud ? '<span class="minus">−' + fmt(ud) + '</span>' : '') + '</span></div>' +
          g.rows.map(function (p) {
            var a = AKT[p.type] || ['neutral', 'list'];
            return '<div class="prow"><span class="pico ' + a[0] + '">' + ico(a[1]) + '</span>' +
              '<div class="row-main"><b>' + esc(p.tekst) + '</b><small>' + esc(TYPER[p.type] || p.type) + ' · ' + postDato(p) + '</small></div>' +
              '<span class="pamt num">' + (p.beloeb ? beloebCell(p.beloeb) : '<span class="zero">' + (p.type === 'gave_modtaget' ? 'Gave' : '–') + '</span>') + '</span></div>';
          }).join('');
      }).join('') : '<div class="empty">Ingen bevægelser endnu.</div>';
    }

    return head + stats + tabs + '<section class="card plist">' + indhold +
      '<p class="disclaimer">Tallene kan ændre sig, hvis der bliver rettet fejl.</p></section>' +
      '<section class="card fb-card"><b>Har du feedback til Webshoppen?</b><button class="btn" data-act="forslag" data-type="feedback">💬 Giv feedback</button></section>';
  }

  function statBox(label, val, sub) {
    return '<div class="card stat"><div class="eyebrow">' + label + '</div><div class="val num">' + val + '</div>' + (sub ? '<div class="sub">' + esc(sub) + '</div>' : '') + '</div>';
  }

  // ---------- Admin-sider ----------

  function adminHead(titel, knapper) {
    return '<div class="page-head"><div><div class="eyebrow">Admin</div><h1>' + titel + '</h1></div><div class="chips">' + (knapper || '') + '</div></div>';
  }

  // Regler: simpel liste – overskrift pr. gruppe og hvad hver ting er værd
  function pageRegler() {
    return adminHead('Regler') +
      '<section class="card regel-liste">' + S.grupper.concat('Alle').map(function (g) {
        var r = S.regler.filter(function (x) { return x.gruppe === g; });
        return '<h2 class="card-title">' + esc(g === 'Alle' ? 'Alle grupper' : g) + '</h2>' +
          (g === 'Alle' ? '<ul><li><span>Månedens Webber</span><b>' + mdkVaerdi() + '</b></li></ul>' : '') +
          (r.length ? '<ul>' + r.map(function (x) { return '<li><span>' + esc(x.navn) + '</span><b>' + regelVaerdi(x) + '</b></li>'; }).join('') + '</ul>' : '<p class="faint">Kommer senere.</p>');
      }).join('') + '</section>';
  }


  function pageAdminBestillinger() {
    var filtre = { ny: 'Nye', udleveret: 'Udleveret', annulleret: 'Annulleret', alle: 'Alle' };
    var rows = A.bestillinger.filter(function (b) { return ui.bestFilter === 'alle' || b.status === ui.bestFilter; });
    // Lager: én vare pr. linje (navn | pris | knapper). Admin tilføjer, retter og skjuler varer selv (fanen Menu);
    // skjulte varer ligger under "Tidligere varer" og kan hentes frem igen. Varianter kan være udsolgt hver for sig.
    var alleVarer = A.menuAlle || S.menu.filter(function (v) { return !v.snart; });
    var aktive = alleVarer.filter(function (v) { return v.aktiv; }), tidligere = alleVarer.filter(function (v) { return !v.aktiv; });
    var lager = '<section class="card lager"><div class="card-head"><h2 class="card-title">Lager</h2><button class="btn sm" data-act="vare-ny">+ Tilføj vare</button></div><div class="lager-liste">' +
      aktive.map(function (v) {
        var varianter = v.varianter.length > 1 ? '<div class="lager-var">' + v.varianter.map(function (x) {
          var ud = (v.udsolgteVarianter || []).indexOf(x) >= 0;
          return '<button class="chip' + (ud ? ' ud' : '') + '" data-act="variant-udsolgt" data-id="' + esc(v.id) + '" data-v="' + esc(x) + '" data-u="' + (ud ? '0' : '1') + '" title="' + (ud ? 'Klik: på lager igen' : 'Klik: udsolgt') + '">' + esc(x) + (ud ? ' · udsolgt' : '') + '</button>';
        }).join('') + '</div>' : '';
        return '<div class="lager-item' + (v.udsolgt ? ' ud' : '') + '"><span class="lager-navn">' + esc(v.ikon) + ' <b>' + esc(v.navn) + '</b>' + (v.besked ? ' <small class="faint">' + esc(v.besked) + '</small>' : '') + '</span>' +
          '<span class="num faint lager-pris">' + (v.foerPris ? '<s>' + fmt(v.foerPris) + '</s> <b class="tilbud">' + wc(v.pris) + '</b>' : wc(v.pris)) + '</span>' +
          '<span class="row-acts"><button class="btn sm" data-act="vare-ret" data-id="' + esc(v.id) + '">Ret</button>' + (v.foerPris
            ? '<button class="btn sm" data-act="tilbud-fjern" data-id="' + esc(v.id) + '">Fjern tilbud</button>'
            : '<button class="btn sm" data-act="tilbud" data-id="' + esc(v.id) + '">Tilbud</button>') +
          '<button class="btn sm' + (v.udsolgt ? ' primary' : '') + '" data-act="udsolgt" data-id="' + esc(v.id) + '" data-u="' + (v.udsolgt ? '0' : '1') + '">' + (v.udsolgt ? 'På lager igen' : 'Udsolgt') + '</button>' +
          '<button class="btn sm" data-act="vare-skjul" data-id="' + esc(v.id) + '" title="Fjern fra menuen (kan hentes frem igen under Tidligere varer)">Fjern</button></span>' + varianter + '</div>';
      }).join('') + '</div>' +
      (tidligere.length ? '<details class="lager-tidl"><summary>Tidligere varer (' + tidligere.length + ')</summary><div class="lager-liste">' + tidligere.map(function (v) {
        return '<div class="lager-item tidl"><span class="lager-navn">' + esc(v.ikon) + ' <b>' + esc(v.navn) + '</b></span><span class="num faint lager-pris">' + wc(v.normalPris) + '</span>' +
          '<span class="row-acts"><button class="btn sm" data-act="vare-vis" data-id="' + esc(v.id) + '">Hent frem igen</button></span></div>';
      }).join('') + '</div></details>' : '') + '</section>';
    return adminHead('Bestillinger') + lager +
      '<section class="card"><div class="card-head"><div class="chips">' +
      Object.keys(filtre).map(function (k) {
        var n = k === 'alle' ? A.bestillinger.length : A.bestillinger.filter(function (b) { return b.status === k; }).length;
        return '<button class="chip' + (ui.bestFilter === k ? ' on' : '') + '" data-act="bfilter" data-f="' + k + '">' + filtre[k] + ' · ' + n + '</button>';
      }).join('') + '</div></div>' +
      (rows.length ? '<div class="table-wrap"><table><thead><tr><th>Tid</th><th>Fra</th><th>Til</th><th>Vare</th><th class="r">Pris</th><th>Status</th><th></th></tr></thead><tbody>' +
        rows.map(function (b) {
          var acts = '';
          if (b.status === 'ny') acts = '<button class="btn primary sm" data-act="bstatus" data-id="' + esc(b.id) + '" data-s="udleveret">Udleveret</button><button class="btn danger sm" data-act="bstatus" data-id="' + esc(b.id) + '" data-s="annulleret">Annullér</button>';
          else if (b.status === 'udleveret') acts = '<button class="btn sm" data-act="bstatus" data-id="' + esc(b.id) + '" data-s="ny">Fortryd</button><button class="btn danger sm" data-act="bstatus" data-id="' + esc(b.id) + '" data-s="annulleret">Annullér</button>';
          return '<tr><td class="faint">' + dato(b.tid) + '</td><td class="nowrap">' + pAvatar(b.fra, b.fra, 'mini-av') + esc(b.fraNavn) + '</td><td class="nowrap">' + (b.til !== b.fra ? '🎁 ' + pAvatar(b.til, b.til, 'mini-av') + esc(b.tilNavn) : '<span class="faint">—</span>') + '</td><td><b>' + esc(b.vare) + '</b>' + (b.oenske ? '<small class="variants">Ønske: ' + esc(b.oenske) + '</small>' : '') + (b.besked ? '<small class="variants">💬 ' + esc(b.besked) + '</small>' : '') + '</td><td class="r num">' + wc(b.pris) + '</td><td>' + statusTag(b) + '</td><td><div class="row-acts">' + acts + '</div></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty">Ingen bestillinger.</div>') +
      '</section>';
  }

  // Den timelige hentning af tal: rødt banner ved fejl, eller hvis den ikke har kørt i over 3 timer; "Hentet kl." i toppen
  function synkTag() {
    var st = A && A.synk;
    if (!st || !st.tid) return '';
    // Klik = hent optjening og tal nu (samme som "Hent optjening nu" under Posteringer)
    return '<button class="tag tag-btn" data-act="sync" title="Hentes automatisk hver time – klik for at hente nu">↻ Hentet ' + esc(dato(st.tid)) + '</button>';
  }
  function synkBanner() {
    var st = A && A.synk;
    if (!st || !st.tid || ui.fraCache) return '';
    var gammel = Date.now() - new Date(st.tid).getTime() > 3 * 36e5;
    if (!(st.fejl || []).length && !gammel) return '';
    return '<div class="synk-fejl" role="alert"><b>⚠️ ' + ((st.fejl || []).length ? 'Hentning af tal fejlede ' + esc(dato(st.tid)) : 'Tallene er ikke hentet siden ' + esc(dato(st.tid))) + '</b>' +
      ((st.fejl || []).length ? '<ul>' + st.fejl.map(function (f) { return '<li>' + esc(f) + '</li>'; }).join('') + '</ul>' : '<span>Tjek at den automatiske hentning er slået til i arket.</span>') +
      '<small>Optjening og fælles mål opdateres ikke, før det er rettet. Du har også fået en mail.</small></div>';
  }

  // Admin-overblik: det vigtigste samlet ét sted (bestillinger, økonomi, events, månedens kollega, aktivitet)
  function pageAdminOverblik() {
    var nuKey = Core.maanedKey(new Date(S.nu)); // lokal tid, ikke UTC
    var mNavn = MAANEDER[Number(nuKey.slice(5)) - 1];
    var rows = A.opgoerelse;
    var denne = rows.filter(function (o) { return o.maaned === nuKey; })[0];
    var nye = A.bestillinger.filter(function (b) { return b.status === 'ny'; });
    var tb = S.teambudget;
    var m = A.mdk;


    // Webcoins i omløb = alle saldi tilsammen – penge, der er lovet holdet, men ikke brugt endnu (1 kr = 2 Webcoins)
    var omloeb = iOmloeb();
    // Brugt siden start: alle ikke-annullerede bestillinger (Webcoins), omregnet til kr (1 kr = 2 Webcoins)
    var start = A.top ? A.top.brugtAlle : rows.reduce(function (sum, o) { return sum + o.wc; }, 0);
    var stats = '<div class="stat-grid tre">' +
      statBox('Brugt i ' + mNavn, wcSmall(A.top ? A.top.brugtMaaned : denne ? denne.wc : 0) + coin(), A.top ? 'Alle Webcoins brugt' : denne ? denne.antal + ' bestillinger' : 'Ingen bestillinger') +
      (tb ? statBox('Teambudget tilbage', kr(tb.rest), 'Brugt i sæsonen: ' + kr(tb.brugt)) : '') +
      statBox('Webcoins i omløb', wcSmall(omloeb) + coin(), '≈ ' + kr(omloeb / 2) + ' på saldierne') +
      '</div>';

    var best = '<section class="card"><div class="card-head"><h2 class="card-title">Nye bestillinger' + (nye.length ? ' <span class="badge">' + nye.length + '</span>' : '') + '</h2><a class="link" href="#/admin/bestillinger">Se alle</a></div>' +
      (nye.length ? '<div class="adm-list">' + nye.slice(0, 10).map(function (b) {
        var modt = b.til !== b.fra ? b.til : b.fra;
        return '<div class="adm-row"><div class="adm-who">' + pAvatar(modt, modt, 'mini-av md') + '<div class="adm-main"><b>' + esc(b.vare) + '</b>' + (b.oenske ? ' <span class="faint">· ' + esc(b.oenske) + '</span>' : '') + (b.besked ? ' <span class="faint">· 💬 ' + esc(b.besked) + '</span>' : '') +
          '<small class="faint">Til ' + esc(b.til !== b.fra ? b.tilNavn : b.fraNavn) + (b.til !== b.fra ? ' · 🎁 gave fra ' + esc(b.fraNavn) : '') + ' · ' + dato(b.tid) + (b.forud ? ' · forudbestilt' : '') + '</small></div></div>' +
          '<div class="row-acts"><button class="btn primary sm" data-act="bstatus" data-id="' + esc(b.id) + '" data-s="udleveret">Udleveret</button><button class="btn danger sm" data-act="bstatus" data-id="' + esc(b.id) + '" data-s="annulleret">Annullér</button></div></div>';
      }).join('') + '</div>' + (nye.length > 10 ? '<small class="faint">+ ' + (nye.length - 10) + ' flere</small>' : '') : '<div class="empty">Ingen nye bestillinger.</div>') +
      '</section>';

    var top = m.stilling.slice(0, 3);
    var kollega = '<section class="card"><div class="card-head"><h2 class="card-title">Månedens Webber</h2><a class="link" href="#/admin/konkurrencer">Åbn</a></div>' + afsloerKnap(m) +
      '<div class="rule"><span>Præmie i ' + mNavn + '</span>' + (m.praemie ? '<b>' + esc(m.praemie) + '</b>' : '<a class="link" href="#/admin/konkurrencer">Coming soon – vælg præmie</a>') + '</div>' +
      '<div class="rule"><span>Stemmer</span><b class="num">' + m.afgivet + '</b></div>' +
      (top.length ? top.map(function (x, i) { return '<div class="rule"><span>' + ['🥇', '🥈', '🥉'][i] + ' ' + pAvatar(x.initialer, x.initialer, 'mini-av') + esc(x.navn) + '</span><b class="num">' + x.stemmer + '</b></div>'; }).join('') : '') +
      (m.historik.length ? '<small class="faint">Sidste vinder: ' + esc(m.historik[0].vinder.navn) + ' (' + esc(maanedLabel(m.historik[0].maaned)) + ')</small>' : '') +
      '</section>';

    // Fælles mål: belønning + status pr. mål (erstatter Events)
    var fm = S.faellesMaal || { maal: [] };
    var fp = fm.praemie || { praemie: '', antal: Math.max(1, fm.maal.length - 1), ialt: fm.maal.length, naaet: 0 }; // ældre backend uden belønning
    var ev = '<section class="card"><div class="card-head"><h2 class="card-title">Fælles mål</h2><a class="link" href="#/admin/konkurrencer">Åbn</a></div>' +
      (fm.maal.length ? '<div class="rule"><span>Belønning i ' + mNavn + '</span>' + (fp.praemie ? '<b>' + esc(fp.praemie) + '</b>' : '<a class="link" href="#/admin/konkurrencer">Coming soon – vælg belønning</a>') + '</div>' +
        '<div class="rule"><span>På mål lige nu</span><b class="num">' + fp.naaet + ' af ' + fp.ialt + ' <span class="faint">(krav ' + fp.antal + ')</span></b></div>' +
        fm.maal.map(function (m) {
          return '<div class="adm-ev"><div class="adm-ev-top"><span><b>' + esc(m.navn) + '</b></span><span class="num faint">' + (m.nu === null ? 'Ingen status' : decimal(m.nu) + (m.enhed ? ' ' + esc(m.enhed) : '')) + ' · <b>' + (m.naaet ? 'På mål ✓' : m.pct + ' %') + '</b></span></div>' +
            '<div class="bar' + (m.naaet ? ' fuld' : '') + '"><i style="width:' + m.pct + '%;--p:' + maalFarve(m.pct) + '"></i></div></div>';
        }).join('') : '<div class="empty">Ingen fælles mål for ' + mNavn + ' endnu.</div>') +
      '</section>';

    // Stats: største forbruger, største donor og højeste beholdning
    var tp = A.top;
    var topRaekke = function (label, x) {
      return '<div class="stat-r"><small class="faint">' + label + '</small>' + (x
        ? '<div class="top-linje"><span class="top-hvem">' + pAvatar(x.initialer, x.initialer, 'mini-av') + '<b>' + esc(x.navn) + '</b></span><b class="num">' + wc(x.beloeb) + coin() + '</b></div>'
        : '<div class="top-linje"><span class="faint">Ingen endnu</span></div>') + '</div>';
    };
    var topKort = function (titel, ikon, a, b) {
      return '<section class="card top-kort"><div class="card-head"><h2 class="card-title">' + ikon + ' ' + titel + '</h2></div>' + a + b + '</section>';
    };
    var topStats = tp ? '<div class="stat-grid tre top-stats">' +
      topKort('Største forbruger', '🛒', topRaekke('I ' + mNavn, tp.forbruger.maaned), topRaekke('All time', tp.forbruger.alle)) +
      topKort('Største donor', '🎁', topRaekke('I ' + mNavn, tp.donor.maaned), topRaekke('All time', tp.donor.alle)) +
      topKort('Højeste beholdning', '💰', topRaekke('Lige nu', tp.beholdning.nu), topRaekke('All time', tp.beholdning.alle)) +
      '</div>' : '';

    var akt = '<section class="card"><div class="card-head"><h2 class="card-title">Seneste aktivitet</h2><a class="link" href="#/admin/posteringer">Se alle</a></div>' +
      (A.posteringer.length ? '<div class="adm-list">' + A.posteringer.filter(function (p) { return p.type !== 'gave_modtaget' && p.type !== 'donation_modtaget'; }).slice(0, 6).map(function (p) {
        return '<div class="adm-row"><div class="adm-who">' + pAvatar(p.initialer, p.initialer, 'mini-av md') + '<div class="adm-main"><b>' + esc(p.navn) + '</b><small class="faint">' + esc(TYPER[p.type] || p.type) + ' · ' + esc(p.tekst) + ' · ' + postDato(p) + '</small></div></div>' +
          '<span class="num ' + (p.beloeb < 0 ? 'minus' : 'plus') + '">' + (p.beloeb > 0 ? '+' : '') + fmt(p.beloeb) + '</span></div>';
      }).join('') + '</div>' : '<div class="empty">Ingen aktivitet endnu.</div>') +
      '</section>';

    var opg = '<section class="card"><div class="card-head"><h2 class="card-title">Opgørelse pr. måned</h2><span class="faint">Sendes til RAB ved månedens udgang · i alt ' + kr(rows.reduce(function (sum, o) { return sum + o.kr; }, 0)) + '</span></div>' +
      (rows.length ? '<div class="table-wrap"><table><thead><tr><th>Måned</th><th class="r">Bestillinger</th><th class="r">Webcoins brugt</th><th class="r">Kr i alt</th><th class="r">Sendt til RAB</th></tr></thead><tbody>' +
        rows.map(function (o) {
          var rab = o.sendt
            ? '<span class="tag ok">✓ Sendt' + (o.sendtTid ? ' ' + esc(dato(o.sendtTid).split(' · ')[0]) : '') + '</span> <button class="btn sm" data-act="afregnet" data-m="' + esc(o.maaned) + '" data-s="0">Fortryd</button>'
            : '<button class="btn primary sm" data-act="afregnet" data-m="' + esc(o.maaned) + '" data-s="1">Markér som sendt</button>';
          return '<tr' + (o.sendt ? ' class="afregnet"' : '') + '><td><b>' + esc(maanedLabel(o.maaned)) + '</b></td><td class="r num">' + o.antal + '</td><td class="r num">' + wc(o.wc) + '</td><td class="r num"><b>' + kr(o.kr) + '</b></td><td class="r"><div class="row-acts rab">' + rab + '</div></td></tr>';
        }).join('') + '</tbody></table></div>' : '<div class="empty">Ingen bestillinger endnu.</div>') +
      '</section>';

    // Rækkefølge: det der skal klares (nye bestillinger) øverst, så økonomi, derefter resten
    var startTag = '<span class="tag start-tag" title="Alle Webcoins brugt siden start (køb, gaver, drej – minus refusioner) · 1 kr = 2 Webcoins">Brugt siden start: <b>' + wc(start) + '</b> ≈ ' + kr(start / 2) + '</span>';
    return adminHead('Overblik', startTag + synkTag() + (S.vedligehold ? '' : '<button class="tag tag-btn" data-act="vedl-spoerg">❌ Luk shoppen</button>')) + synkBanner() + '<div class="adm-first">' + best + '</div>' + stats +
      '<div class="grid-2 top0 lige">' + ev + kollega + '</div>' + topStats +
      '<div class="adm-stak">' + opg + akt + '</div>';
  }

  // Brugere: klik på en kolonneoverskrift sorterer; klik igen vender rækkefølgen
  function sortTh(k, tekst, cls) {
    var b = ui.brugerSort || { k: 'navn', op: true };
    var pil = b.k === k ? (b.op ? ' ▲' : ' ▼') : '';
    return '<th' + (cls ? ' class="' + cls + '"' : '') + '><button class="th-sort' + (b.k === k ? ' on' : '') + '" data-act="bsort" data-k="' + k + '">' + tekst + pil + '</button></th>';
  }
  function sorterBrugere(liste) {
    var b = ui.brugerSort || { k: 'navn', op: true };
    return liste.slice().sort(function (x, y) {
      var r = b.k === 'saldo' ? x.saldo - y.saldo : String(x[b.k] || '').localeCompare(String(y[b.k] || ''), 'da');
      return (b.op ? r : -r) || x.navn.localeCompare(y.navn, 'da');
    });
  }

  function iOmloeb() { return A.brugere.reduce(function (sum, u) { return sum + Math.max(0, u.saldo); }, 0); }

  function pageAdminBrugere() {
    var omloeb = iOmloeb();
    return adminHead('Brugere', '<button class="btn primary" data-act="ny-bruger">Tilføj bruger</button>') +
      '<section class="card"><div class="card-head"><input class="input search" placeholder="Søg navn, initialer, gruppe" data-search="brugere"></div>' +
      '<div class="table-wrap"><table><thead><tr>' + sortTh('navn', 'Navn') + sortTh('initialer', 'Initialer') + sortTh('gruppe', 'Gruppe') + sortTh('saldo', 'Saldo', 'r') + '<th></th></tr></thead><tbody>' +
      sorterBrugere(A.brugere).map(function (u) {
        var q = (u.navn + ' ' + u.initialer + ' ' + u.email + ' ' + u.gruppe).toLowerCase();
        return '<tr data-q="' + esc(q) + '"' + (u.aktiv ? '' : ' style="opacity:.5"') + '><td>' + pAvatar(u.initialer, u.initialer, 'mini-av') + '<b>' + esc(u.navn) + '</b>' + (u.aktiv ? '' : ' <span class="tag">Inaktiv</span>') + '</td><td>' + esc(u.initialer) + '</td><td>' + (u.gruppe ? esc(u.gruppe) : '<span class="tag ny">Ingen gruppe</span>') + '</td><td class="r num"><label class="saldo-ret" title="Skriv ny saldo og tryk Enter"><input class="input num" type="number" min="0" inputmode="numeric" data-saldo="' + esc(u.initialer) + '" data-org="' + u.saldo + '" value="' + u.saldo + '"><span>' + enhed(u.saldo) + '</span></label></td>' +
          '<td><div class="row-acts"><button class="btn sm" data-act="ret-bruger" data-email="' + esc(u.email) + '">Rediger</button><button class="btn sm" data-act="gave" data-ini="' + esc(u.initialer) + '">🎁 Gave</button></div></td></tr>';
      }).join('') + '</tbody><tfoot><tr><td colspan="3"><b>Samlet</b> <span class="faint">· ' + A.brugere.length + ' brugere</span></td><td class="r num"><b>' + wc(omloeb) + '</b><small class="faint" style="display:block">≈ ' + kr(omloeb / 2) + '</small></td><td></td></tr></tfoot></table></div></section>';
  }

  // "Afslør"-knap til briefingen: vises, når sidste måned har en vinder, der ikke er afsløret endnu. Navnet vises først efter klik.
  function afsloerKnap(m) {
    var a = m.afsloer;
    if (!a || !a.vinder || a.afsloeret) return '';
    var mNavn = MAANEDER[Number(a.maaned.slice(5)) - 1];
    return '<div class="afsloer"><div><b>Vinderen for ' + mNavn + ' er klar 🥁</b><small class="faint">Præmie: ' + (a.praemie ? esc(a.praemie) : 'ingen valgt') + '</small></div>' +
      '<button class="btn primary" data-act="afsloer">🏆 Afslør vinder</button></div>';
  }

  // Konkurrencer: én blok pr. konkurrence – Månedens Webber og belønningen for fælles mål.
  // ---------- Fælles mål i admin (fanen Maal) ----------
  // Kilde = hvor tallet hentes fra ved synk. Faste valg + ClickUp (liste-id og status) + Andet (fri tekst, fx celle:…).
  function maalKilder() {
    return [{ v: '', t: 'Ingen – jeg skriver tallet selv' }, { v: 'tid:Web:Hjemmeside+Redesign', t: 'Produktionstid pr. sag (Hjemmeside + Redesign)' },
      { v: 'tid:Tekst:Tekster', t: 'Produktionstid pr. tekst' },
      { v: 'antal:sager', t: 'Antal sager (alle)' }, { v: 'antal:tekster', t: 'Antal tekster (alle)' }, { v: 'antal:sessioner', t: 'Antal sessioner (alle)' },
      { v: 'antal:anmeldelser', t: 'Antal anmeldelser (alle)' }]
      .concat((S.grupper || A.grupper || []).map(function (g) { return { v: 'anmeldelser:' + g, t: 'Anmeldelser fra ' + g }; }))
      .concat([{ v: 'clickup', t: 'ClickUp: opgaver med en status' }, { v: 'andet', t: 'Andet (skriv selv)' }]);
  }
  function kildeType(k) {
    if (/^clickup:/.test(k)) return 'clickup';
    return maalKilder().some(function (x) { return x.v === k && x.v !== 'clickup' && x.v !== 'andet'; }) ? k : 'andet';
  }
  function kildeTekst(k) {
    if (!k) return 'Tallet skrives i hånden';
    if (/^clickup:/.test(k)) return 'ClickUp · ' + k.split(':').slice(2).join(':');
    var f = maalKilder().filter(function (x) { return x.v === k; })[0];
    return f ? f.t : k;
  }
  function maalAdminKort() {
    var ma = A.maalAdmin;
    if (!ma) return '';
    var mk = ui.maalMdr === 'naeste' ? ma.naeste : ma.denne;
    var liste = ma.maal.filter(function (x) { return x.maaned === mk; });
    var navn = function (k) { return MAANEDER[Number(k.slice(5)) - 1]; };
    return '<section class="card" style="margin-bottom:28px"><div class="card-head"><h2 class="card-title">Målene</h2>' +
      '<div class="seg maal-seg"><button class="' + (ui.maalMdr === 'naeste' ? '' : 'on') + '" data-act="maal-mdr" data-v="denne">' + cap(navn(ma.denne)) + '</button>' +
      '<button class="' + (ui.maalMdr === 'naeste' ? 'on' : '') + '" data-act="maal-mdr" data-v="naeste">' + cap(navn(ma.naeste)) + '</button></div></div>' +
      (liste.length ? '<div class="adm-list">' + liste.map(function (x) {
        var e = x.enhed ? ' ' + esc(x.enhed) : '';
        return '<div class="adm-row"><div class="adm-main"><b>' + esc(x.navn) + '</b> <span class="faint">· ' + esc(x.tekst) + '</span>' +
          '<small class="faint">' + (x.retning === 'under' ? 'Under ' : 'Mindst ') + decimal(x.graense) + e + ' · Nu: ' + (x.nu === null ? '–' : decimal(x.nu) + e) + ' · ' + esc(kildeTekst(x.kilde)) + '</small></div>' +
          '<div class="row-acts"><button class="btn sm" data-act="maal-ret" data-n="' + esc(x.navn) + '">Ret</button><button class="btn danger sm" data-act="maal-fjern" data-n="' + esc(x.navn) + '">Fjern</button></div></div>';
      }).join('') + '</div>' : '<div class="empty">Ingen mål for ' + navn(mk) + ' endnu.' + (ui.maalMdr === 'naeste' && !(ma.harRaekker || {})[mk] ? ' Ellers kopieres ' + navn(ma.denne) + 's mål over, når måneden starter.' : '') + '</div>') +
      '<div class="row-acts" style="margin-top:12px"><button class="btn primary sm" data-act="maal-ny">+ Tilføj mål</button></div>' +
      '<small class="faint">Tal med en kilde hentes ved hver synk (↻ Hentet øverst henter med det samme).</small></section>';
  }
  function cap(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function openMaal(navn) {
    var ma = A.maalAdmin, mk = ui.maalMdr === 'naeste' ? ma.naeste : ma.denne;
    var x = navn ? ma.maal.filter(function (m) { return m.maaned === mk && m.navn === navn; })[0] : null;
    var k = x ? x.kilde : '', kt = x ? kildeType(k) : '';
    var cu = /^clickup:/.test(k) ? k.split(':') : [];
    ui.maalOrig = x ? x.navn : '';
    var kildeVaelg = '<div class="field"><label for="m-kilde">1. Hvad skal måles?</label><select class="input" id="m-kilde">' + maalKilder().map(function (o) {
        return '<option value="' + esc(o.v) + '"' + (o.v === kt ? ' selected' : '') + '>' + esc(o.t) + '</option>';
      }).join('') + '</select><small class="faint m-hint" id="m-hint"></small></div>' +
      '<div class="row-2 m-vis" data-k="clickup"><div class="field"><label for="m-cu-liste">ClickUp liste-id</label><input class="input" id="m-cu-liste" value="' + esc(cu[1] || '') + '" placeholder="Fx 900800029466"></div>' +
      '<div class="field"><label for="m-cu-status">Status</label><input class="input" id="m-cu-status" value="' + esc(cu.slice(2).join(':')) + '" placeholder="Fx afventer online"></div></div>' +
      '<div class="field m-vis" data-k="andet"><label for="m-andet">Kilde</label><input class="input" id="m-andet" maxlength="120" value="' + esc(kt === 'andet' ? k : '') + '" placeholder="Fx antal:sager:Hjemmeside eller celle:Fane!B4"></div>';
    openModal('<h2>' + (x ? 'Ret ' + esc(x.navn) : 'Tilføj mål') + ' <span class="faint" style="font-weight:500">· ' + MAANEDER[Number(mk.slice(5)) - 1] + '</span></h2>' +
      kildeVaelg +
      '<div class="field"><label>2. Hvornår er målet nået?</label><div class="m-graense-raekke"><select class="input" id="m-retning"><option value="over"' + (x && x.retning === 'under' ? '' : ' selected') + '>Mindst</option><option value="under"' + (x && x.retning === 'under' ? ' selected' : '') + '>Under</option></select>' +
      '<input class="input" id="m-graense" type="number" step="any" value="' + (x ? x.graense : '') + '" placeholder="Tal" aria-label="Grænse">' +
      '<input class="input" id="m-enhed" maxlength="20" value="' + esc(x ? x.enhed : '') + '" placeholder="Enhed, fx sager" aria-label="Enhed"></div></div>' +
      '<div class="field m-vis" data-k=""><label for="m-nu">Tallet lige nu (valgfrit)</label><input class="input" id="m-nu" type="number" step="any" value="' + (x && x.nu !== null ? x.nu : '') + '"></div>' +
      '<div class="row-2"><div class="field"><label for="m-navn">3. Overskrift på forsiden</label><input class="input" id="m-navn" maxlength="40" value="' + esc(x ? x.navn : '') + '" placeholder="Fx Hjemmeside"></div>' +
      '<div class="field"><label for="m-tekst">Tekst under overskriften</label><input class="input" id="m-tekst" maxlength="80" value="' + esc(x ? x.tekst : '') + '" placeholder="Fx 50 sager eller flere"></div></div>' +
      '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="maal-gem">' + (x ? 'Gem' : 'Tilføj') + '</button></div>');
    ui.maalTekstAuto = !x;
    visKildeFelter(!x);
  }
  // Standard for hver kilde: retning, enhed og en kort forklaring af, hvad der måles
  function kildeStd(k) {
    if (k === '') return { hint: 'Du skriver selv tallet – nu eller senere.' };
    if (k === 'tid:Web:Hjemmeside+Redesign') return { retning: 'under', enhed: 't', hint: 'Gennemsnitlig produktionstid pr. sag i måneden (timer).' };
    if (k === 'tid:Tekst:Tekster') return { retning: 'under', enhed: 't', hint: 'Gennemsnitlig produktionstid pr. tekst i måneden (timer).' };
    var a = /^antal:(\w+)$/.exec(k);
    if (a) return { retning: 'over', enhed: a[1], hint: 'Alle ' + a[1] + ' i måneden tilsammen.' };
    var g = /^anmeldelser:(.+)$/.exec(k);
    if (g) return { retning: 'over', enhed: 'anmeldelser', hint: 'Anmeldelser fra ' + g[1] + ' i måneden.' };
    if (k === 'clickup') return { retning: 'under', enhed: 'kunder', hint: 'Antal opgaver med statussen på listen lige nu.' };
    return { hint: 'Til særlige kilder – fx antal:sager:Hjemmeside (kun én gruppe).' };
  }
  // saet = kilden er lige valgt: retning og enhed sættes efter kilden
  function visKildeFelter(saet) {
    var k = val('m-kilde'), std = kildeStd(k);
    document.querySelectorAll('.m-vis').forEach(function (el) { el.hidden = el.dataset.k !== k; });
    var h = document.getElementById('m-hint');
    if (h) h.textContent = std.hint || '';
    if (saet) {
      ui.maalTekstAuto = true;
      if (std.retning) document.getElementById('m-retning').value = std.retning;
      if (std.enhed !== undefined) document.getElementById('m-enhed').value = std.enhed;
      autoTekst();
    }
  }
  // Teksten under overskriften følger grænsen ("50 sager eller flere" / "Under 6,5 t"), indtil admin selv skriver i den
  function autoTekst() {
    if (!ui.maalTekstAuto) return;
    var g = val('m-graense').trim(), e = val('m-enhed').trim(), t = document.getElementById('m-tekst');
    if (!t || !g) return;
    var tal = decimal(Number(g)) + (e ? ' ' + e : '');
    t.value = val('m-retning') === 'under' ? 'Under ' + tal : tal + ' eller flere';
  }
  function gemMaal(btn) {
    var ma = A.maalAdmin, kt = val('m-kilde'), kilde = kt;
    if (kt === 'clickup') {
      var l = val('m-cu-liste').trim(), st = val('m-cu-status').trim();
      if (!/^\d+$/.test(l) || !st) return toast('Udfyld ClickUp', 'Liste-id (tal) og status.', true);
      kilde = 'clickup:' + l + ':' + st;
    } else if (kt === 'andet') kilde = val('m-andet').trim();
    var data = { handling: 'gem', maaned: ui.maalMdr === 'naeste' ? ma.naeste : ma.denne, orig: ui.maalOrig, navn: val('m-navn').trim(), tekst: val('m-tekst').trim(),
      retning: val('m-retning'), graense: val('m-graense').trim() === '' ? '' : String(Number(val('m-graense'))), enhed: val('m-enhed').trim(), kilde: kilde, nu: kilde ? '' : val('m-nu') };
    if (!data.navn || !data.tekst) return toast('Skriv navn og mål', '', true);
    if (data.graense === '') return toast('Skriv en grænse', '', true);
    // Ny/ændret kilde i denne måned: tallet står tomt, til synken har kørt – hent det med det samme i baggrunden.
    // Næste måneds tal hentes først, når måneden starter (synken tager kun denne og sidste måned).
    var foer = null;
    ma.maal.forEach(function (x) { if (x.maaned === data.maaned && ui.maalOrig && x.navn.toLowerCase() === String(ui.maalOrig).toLowerCase()) foer = x; });
    var hent = !!kilde && data.maaned === ma.denne && (!foer || foer.kilde !== kilde);
    var naeste = !!kilde && data.maaned !== ma.denne && (!foer || foer.kilde !== kilde);
    submit(btn, 'admin_maal', data, ui.maalOrig ? 'Målet er gemt' : data.navn + ' er tilføjet', hent ? 'Henter tallet …' : naeste ? 'Tallet hentes, når måneden starter.' : '').then(function (res) {
      if (!res || !hent) return;
      // Også når optjeningen blev sprunget over (optaget), har synken opdateret målene
      api('admin_sync').then(function () {
        return refresh().then(function () {
          var ny = null;
          (A.maalAdmin.maal || []).forEach(function (x) { if (x.maaned === data.maaned && x.navn === data.navn) ny = x; });
          if (ny && ny.nu !== null) toast('Tallet er hentet', data.navn);
          else toast('Tallet kunne ikke hentes', 'Tjek kilden – se Synk-status øverst.', true);
        });
      }).catch(function () { /* næste timesynk henter det */ });
    });
  }

  function stemmerTxt(n) { return n + (n === 1 ? ' stemme' : ' stemmer'); }
  function pageAdminKonkurrencer() {
    var m = A.mdk;
    var mNavn = MAANEDER[Number(m.maaned.slice(5)) - 1];
    // Indtil sidste måned er afsløret, vises dens stilling og begrundelser i stedet for den nuværende måneds
    var v = m.venter || null, stilling = v ? v.stilling : m.stilling;
    var sNavn = v ? MAANEDER[Number(v.maaned.slice(5)) - 1] : mNavn;
    var sAfgivet = stilling.reduce(function (sum, x) { return sum + x.stemmer; }, 0);
    var fm = S.faellesMaal || { maal: [] };
    var fp = fm.praemie || { praemie: '', antal: Math.max(1, fm.maal.length - 1), ialt: fm.maal.length, naaet: 0 };
    var maalKort = '<h2 class="block-title">Fælles mål</h2>' +
      '<section class="card" style="margin-bottom:20px"><div class="card-head"><h2 class="card-title">Belønning i ' + mNavn + '</h2><span class="tag' + (fp.opnaaet ? ' ok' : '') + '">' + (fp.naaet || 0) + ' af ' + (fp.ialt || 0) + ' på mål lige nu</span></div>' +
      (fm.maal.length
        ? '<div class="vote-form maal-form">' + ikonFelt('maal-ikon', fp.ikon) + '<input class="input" id="maal-praemie" value="' + esc(fp.praemie) + '" placeholder="fx Teamfrokost">' +
          '<label class="maal-antal">Hvis vi når <input class="input num" type="number" id="maal-antal" min="1" max="' + fp.ialt + '" value="' + fp.antal + '"> ud af ' + fp.ialt + ' mål i ' + mNavn + '</label>' +
          '<button class="btn primary" data-act="maal-praemie-ok">Gem</button></div>' +
          '<small class="faint">' + (fp.praemie ? 'Gælder ' + mNavn + '.' : 'Ingen belønning for ' + mNavn + ' endnu – medarbejderne ser "Coming soon".') + '</small>'
        : '<div class="empty">Tilføj månedens mål herunder først.</div>') + '</section>' + maalAdminKort();
    return adminHead('Konkurrencer') + maalKort +
      '<h2 class="block-title">Månedens Webber</h2>' + (afsloerKnap(m) ? '<section class="card" style="margin-bottom:20px">' + afsloerKnap(m) + '</section>' : '') +
      '<section class="card" style="margin-bottom:20px"><div class="card-head"><h2 class="card-title">Præmie</h2></div>' +
      '<div class="vote-form">' + ikonFelt('mdk-ikon', m.praemieIkon) + '<input class="input" id="mdk-praemie" value="' + esc(m.praemie) + '" placeholder="fx 50 Webcoins"><button class="btn primary" data-act="mdk-praemie-ok">Gem</button></div>' +
      '<small class="faint">' + (m.praemie ? 'Gælder ' + mNavn + '.' : 'Ingen præmie for ' + mNavn + ' endnu – medarbejderne ser "Coming soon".') + ' Præmien nulstilles hver måned. Webcoins udbetales, når du trykker Afslør.</small></section>' +
      '<div class="adm-stak" style="margin-top:0"><section class="card"><div class="card-head"><h2 class="card-title">Stilling i ' + sNavn + '</h2><span class="tag">' + (v ? stemmerTxt(sAfgivet) + ' · ikke afsløret' : stemmerTxt(m.afgivet)) + '</span></div>' +
      (stilling.length ? mdkTabel(stilling) : '<div class="empty">Ingen stemmer endnu.</div>') +
      '<small class="faint">Kun synlig for admin. Ved lighed vinder den, der fik sin første stemme først.' + (v ? ' Stillingen i ' + mNavn + ' (' + m.afgivet + (m.afgivet === 1 ? ' stemme' : ' stemmer') + ') vises, når ' + sNavn + ' er afsløret.' : '') + '</small></section>' +
      '<section class="card"><div class="card-head"><h2 class="card-title">Tidligere vindere</h2></div>' +
      (m.historik.length ? '<div class="mini-list">' + m.historik.map(function (h) {
        // Fold ud: hele stillingen med begrundelser for den afsluttede måned
        return '<details class="mdk-hist"' + (ui.mdkAaben[h.maaned] ? ' open' : '') + '><summary class="mini" data-act="mdk-hist" data-m="' + esc(h.maaned) + '">' +
          pAvatar(h.vinder.initialer, h.vinder.initialer, 'mini-av md') + '<div class="t"><b>' + esc(h.vinder.navn) + '</b><small>' + esc(maanedLabel(h.maaned)) + '</small></div>' +
          '<span class="muted num">' + h.vinder.stemmer + ' af ' + h.stemmer + ' stemmer</span><span class="mp-pil"></span></summary>' +
          (h.stilling ? mdkTabel(h.stilling) : '') + '</details>';
      }).join('') + '</div>' : '<div class="empty">Ingen vindere endnu.</div>') + '</section></div>';
  }
  // Stillingen med hvem der stemte og deres begrundelser (kun admin)
  function mdkTabel(stilling) {
    return '<div class="table-wrap"><table><thead><tr><th>#</th><th>Kollega</th><th class="r">Stemmer</th><th class="r">Første stemme</th></tr></thead><tbody>' +
      stilling.map(function (x, i) {
        return '<tr><td>' + (i === 0 ? '🏆' : i + 1) + '</td><td>' + pAvatar(x.initialer, x.initialer, 'mini-av') + '<b>' + esc(x.navn) + '</b>' +
          '<ul class="why-list">' + x.fra.map(function (f) { return '<li><b>' + esc(f.navn) + '</b>' + (f.begrundelse ? ': ' + esc(f.begrundelse) : '') + '</li>'; }).join('') + '</ul>' +
          '</td><td class="r num" style="vertical-align:top">' + x.stemmer + '</td><td class="r faint" style="vertical-align:top">' + dato(x.foerste) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }

  // Feedback: alt hvad medarbejderne har sendt via "Giv feedback" og "Send forslag" (fanen Forslag), nyeste først
  var FORSLAG_TYPE = { feedback: '💬 Feedback', vare: '💡 Forslag til menuen', praemie: '🎁 Idé til belønning' };
  function fbBoks(f) {
    return '<article class="fb-boks' + (f.laest ? ' laest' : '') + '"><div class="fb-top">' + pAvatar(f.initialer, f.initialer, 'avatar sm') +
      '<b class="fb-navn">' + esc(f.navn) + '</b><small class="faint">' + dato(f.tid) + '</small>' +
      '<span class="fb-type" title="' + esc((FORSLAG_TYPE[f.type] || f.type).replace(/^\S+ /, '')) + '">' + (FORSLAG_TYPE[f.type] || esc(f.type)) + '</span>' +
      (f.laest ? '<button class="btn sm" data-act="fb-laest" data-id="' + esc(f.id) + '" data-l="0">Gendan</button>'
        : '<button class="btn sm" data-act="fb-laest" data-id="' + esc(f.id) + '" data-l="1">✓ Læst</button>') +
      '</div><p class="fb-tekst">' + esc(f.tekst) + '</p></article>';
  }
  function pageAdminFeedback() {
    var liste = A.forslag || [];
    var nye = liste.filter(function (f) { return !f.laest; }), arkiv = liste.filter(function (f) { return f.laest; });
    return adminHead('Feedback', '<span class="tag">' + nye.length + ' ulæste</span>') +
      (nye.length ? '<section class="card fb-liste">' + nye.map(fbBoks).join('') + '</section>'
        : '<section class="card"><div class="empty">Ingen ulæste beskeder. Det, kollegerne sender via "Giv feedback" og "Send forslag", vises her.</div></section>') +
      (arkiv.length ? '<details class="fb-arkiv"' + (ui.fbArkiv ? ' open' : '') + '><summary data-act="fb-arkiv">Arkiv (' + arkiv.length + ')</summary>' +
        '<section class="card fb-liste">' + arkiv.map(fbBoks).join('') + '</section></details>' : '');
  }


  function pageAdminPosteringer() {
    // Event (projekt) er fjernet fra shoppen – filteret vises kun, hvis der findes gamle event-posteringer
    var harEvent = A.posteringer.some(function (p) { return p.type === 'projekt'; });
    var typer = ['alle'].concat(Object.keys(TYPER).filter(function (t) { return t !== 'projekt' || harEvent; }));
    var rows = A.posteringer.filter(function (p) {
      return (ui.postType === 'alle' || p.type === ui.postType) && (!ui.postPerson || p.initialer === ui.postPerson);
    });
    var vist = rows.slice(0, ui.postVis || 25);
    var sum = rows.reduce(function (s, p) { return s + p.beloeb; }, 0);
    return adminHead('Posteringer', '<button class="btn" data-act="sync">' + ico('sync') + 'Hent optjening nu</button>') +
      '<section class="card"><div class="card-head"><div class="chips">' +
      typer.map(function (t) { return '<button class="chip' + (ui.postType === t ? ' on' : '') + '" data-act="ptype" data-f="' + t + '">' + (t === 'alle' ? 'Alle' : TYPER[t]) + '</button>'; }).join('') +
      '</div><select class="input search" data-act="pperson"><option value="">Alle personer</option>' +
      A.brugere.map(function (u) { return '<option value="' + esc(u.initialer) + '"' + (ui.postPerson === u.initialer ? ' selected' : '') + '>' + esc(u.navn) + ' (' + esc(u.initialer) + ')</option>'; }).join('') +
      '</select></div>' +
      '<div class="muted num" style="font-size:13px;margin-bottom:8px">' + rows.length + ' posteringer · sum ' + wc(sum) + (rows.length > vist.length ? ' · viser de nyeste ' + vist.length : '') + '</div>' +
      (vist.length ? '<div class="table-wrap"><table><thead><tr><th>Tid</th><th>Person</th><th>Type</th><th>Tekst</th><th class="r">Beløb</th></tr></thead><tbody>' +
        vist.map(function (p) {
          return '<tr><td class="faint">' + postDato(p) + '</td><td class="nowrap">' + pAvatar(p.initialer, p.initialer, 'mini-av') + esc(p.navn) + '</td><td><span class="tag">' + esc(TYPER[p.type] || p.type) + '</span></td><td>' + esc(p.tekst) + '</td><td class="r">' + beloebCell(p.beloeb) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        (rows.length > vist.length ? '<div class="vis-flere"><button class="btn" data-act="post-flere">Vis flere</button></div>' : '') : '<div class="empty">Ingen posteringer.</div>') +
      '</section>';
  }

  // ---------- Modaler ----------

  // Skifter kun indholdet i en allerede åben boks (ingen fade/blink), ellers åbnes en ny
  function modalIndhold(html) {
    var m = modalRoot.querySelector('.modal');
    if (m) { m.innerHTML = html; return; }
    openModal(html);
  }

  function openModal(html) {
    modalRoot.innerHTML = '<div class="modal-bg" data-act="modal-bg"><div class="modal" role="dialog" aria-modal="true">' + html + '</div></div>';
    var f = modalRoot.querySelector('input:not([type=checkbox]):not([type=hidden]), select');
    if (f) f.focus();
  }
  function closeModal() { modalRoot.innerHTML = ''; }

  function busy(btn, on) {
    if (!btn) return;
    btn.disabled = on;
    if (on) { btn.dataset.txt = btn.innerHTML; btn.innerHTML = '<span class="spinner sm"></span>'; }
    else if (btn.dataset.txt) btn.innerHTML = btn.dataset.txt;
  }

  // Tilføj / ret en vare i menuen. Ved en ny vare står tidligere (skjulte) varer øverst, så de kan hentes frem
  // med ét klik, og et navn, der ligner en tidligere vare, giver "Mente du …?" før en ny oprettes.
  var VARE_IKONER = ['🥤', '⚡', '🍫', '🥔', '🍬', '🍭', '🍪', '🧃', '☕', '🍵', '🧋', '🍎', '🍌', '🥜', '🍿', '🥨', '🧁', '🍩', '🍦', '🛍️'];
  function openVare(id) {
    var v = id ? (A.menuAlle || S.menu).filter(function (x) { return x.id === id; })[0] : null;
    var tidligere = (A.menuAlle || []).filter(function (x) { return !x.aktiv; });
    var ikon = v ? v.ikon : '🛍️';
    ui.vareId = v ? v.id : '';
    openModal('<h2>' + (v ? 'Ret ' + esc(v.navn) : 'Tilføj vare') + '</h2>' +
      (!v && tidligere.length ? '<div class="field"><label>Tidligere varer – klik for at hente frem igen</label><div class="choices">' + tidligere.map(function (x) {
        return '<button class="choice" data-act="vare-vis" data-id="' + esc(x.id) + '">' + esc(x.ikon) + ' ' + esc(x.navn) + '</button>';
      }).join('') + '</div></div>' : '') +
      '<div class="field"><label>Ikon</label><input type="hidden" id="vare-ikon" value="' + esc(ikon) + '"><div class="vare-ikoner">' + VARE_IKONER.concat(VARE_IKONER.indexOf(ikon) < 0 ? [ikon] : []).map(function (k) {
        return '<button type="button" class="ikon-valg' + (k === ikon ? ' on' : '') + '" data-act="vare-ikon" data-v="' + esc(k) + '">' + esc(k) + '</button>';
      }).join('') + '</div><input class="input vare-ikon-egen" id="vare-ikon-egen" maxlength="16" placeholder="Eller indsæt din egen emoji (fx 🥨)"></div>' +
      '<div class="field"><label for="vare-navn">Navn</label><input class="input" id="vare-navn" maxlength="40" value="' + esc(v ? v.navn : '') + '"></div>' +
      '<div class="row-2"><div class="field"><label for="vare-pris">Pris i Webcoins</label><input class="input" id="vare-pris" type="number" min="1" step="1" value="' + (v ? v.normalPris : '') + '"></div>' +
      '<div class="field"><label for="vare-kost">Kostpris til RAB (kr) – 0 = teamkassen</label><input class="input" id="vare-kost" type="number" min="0" step="0.01" value="' + (v ? v.kostpris : 0) + '"></div></div>' +
      '<div class="field"><label for="vare-besked">Besked under navnet (valgfri)</label><input class="input" id="vare-besked" maxlength="60" value="' + esc(v ? v.besked : '') + '" placeholder="Fx Kun fredage"></div>' +
      '<div class="field"><label for="vare-var">Varianter (valgfri, adskil med komma – intet komma i selve navnet)</label><input class="input" id="vare-var" maxlength="300" value="' + esc(v ? v.varianter.join(', ') : '') + '" placeholder="Fx Mars, Snickers, Twix"></div>' +
      '<label class="check"><input type="checkbox" id="vare-oenske"' + (v && v.oenskeFelt ? ' checked' : '') + '> "Dit ønske"-felt ved bestilling</label>' +
      '<div id="vare-ligner"></div>' +
      '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="vare-gem">' + (v ? 'Gem' : 'Tilføj') + '</button></div>');
  }
  // Ligner to navne hinanden? (samme ord uden store/små bogstaver, det ene indeholder det andet, eller 1–2 tegn til forskel)
  function ligner(a, b) {
    a = String(a).trim().toLowerCase(); b = String(b).trim().toLowerCase();
    if (!a || !b) return false;
    if (a === b || (a.length >= 4 && b.indexOf(a) >= 0) || (b.length >= 4 && a.indexOf(b) >= 0)) return true;
    if (Math.abs(a.length - b.length) > 2) return false;
    var d = [];
    for (var i = 0; i <= a.length; i++) { d[i] = [i]; for (var j = 1; j <= b.length; j++) d[i][j] = i === 0 ? j : Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); }
    return d[a.length][b.length] <= 2;
  }
  function gemVare(btn, trodsLigner) {
    // Egen emoji i feltet vinder over valget i rækken
    var egen = val('vare-ikon-egen').trim();
    if (egen && (/[<>&"'\\a-z0-9]/i.test(egen) || egen.length > 16)) return toast('Kun emoji', 'Indsæt en emoji uden bogstaver og tal.', true);
    var data = { handling: 'gem', id: ui.vareId, ikon: egen || val('vare-ikon'), navn: val('vare-navn').trim(), pris: val('vare-pris'), kostpris: val('vare-kost'),
      besked: val('vare-besked'), varianter: val('vare-var'), oenske: !!(document.getElementById('vare-oenske') || {}).checked };
    if (!data.navn) return toast('Skriv et navn', '', true);
    if (!ui.vareId && !trodsLigner) {
      var match = (A.menuAlle || []).filter(function (x) { return !x.aktiv && ligner(x.navn, data.navn); })[0];
      if (match) {
        document.getElementById('vare-ligner').innerHTML = '<div class="vare-ligner"><b>Mente du ' + esc(match.navn) + '?</b> Den findes under Tidligere varer.' +
          '<div class="row-acts"><button class="btn primary sm" data-act="vare-vis" data-id="' + esc(match.id) + '">Hent ' + esc(match.navn) + ' frem</button>' +
          '<button class="btn sm" data-act="vare-gem-ny">Nej, opret ny</button></div></div>';
        return;
      }
    }
    submit(btn, 'admin_vare', data, ui.vareId ? 'Varen er gemt' : data.navn + ' er tilføjet');
  }

  function submit(btn, action, data, ok, okTekst) {
    busy(btn, true);
    return api(action, data).then(function (res) {
      closeModal();
      if (ok) toast(ok, okTekst);
      return refresh().then(function () { return res; });
    }).catch(function (e) {
      busy(btn, false);
      if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') toast('Det gik ikke', e.message, true);
    });
  }

  // Hvert kald til Apps Script tager ca. 2 sek. (Googles opstart), så vinduer lukker med det samme, og handlingen
  // gemmes i baggrunden med "Sender …". ret() kan vise resultatet med det samme (fx din stemme). Afviser backend
  // handlingen, vises fejlen, og de rigtige tal hentes igen. Saldo, lager og stemmer afgøres stadig kun i backend.
  // Visninger fra handlinger, der endnu ikke er bekræftet af backend (refresh lægger dem oven på nye tal)
  var afventer = [];
  function venter(ret) { if (ret) afventer.push(ret); return function () { var i = afventer.indexOf(ret); if (i >= 0) afventer.splice(i, 1); }; }
  function iBaggrunden(action, data, ok, okTekst, ret) {
    var fejl = function (e) {
      if (e.code === 'TOKEN_EXPIRED' || e.code === 'NOT_REGISTERED') return;
      toast('Det gik ikke', e.message, true);
      if (e.code !== 'VIS_SOM') refresh().catch(function () {});
    };
    if (ui.visSom) return fejl({ code: 'VIS_SOM', message: 'Kun visning – intet bliver gemt.' });
    closeModal();
    if (ret) { ret(); render(); }
    var faerdig = venter(ret);
    var sender = toast('Sender …', '', false, true);
    return api(action, data).then(function (res) {
      faerdig(); sender.remove();
      if (ok) toast(ok, okTekst);
      return refresh();
    }).catch(function (e) { faerdig(); sender.remove(); fejl(e); });
  }
  // Admin-knapper (Udleveret, Udsolgt, Sendt til RAB): skifter med det samme, gemmes i baggrunden, rulles tilbage ved fejl
  function skiftStraks(action, data, ret, ok) {
    if (ui.visSom) return toast('Det gik ikke', 'Kun visning – intet bliver gemt.', true);
    ret();
    render();
    var faerdig = venter(ret);
    api(action, data).then(function () {
      faerdig();
      if (ok) toast(ok);
      return refresh();
    }).catch(function (e) {
      faerdig();
      if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') toast('Det gik ikke', e.message, true);
      refresh().catch(function () {});
    });
  }

  var koebState = null;
  // Felter i købsvinduet, der skal overleve en gentegning (antal, modtager, variant …)
  function gemKoebFelter() {
    if (!koebState) return;
    if (document.getElementById('koeb-oenske')) koebState.oenske = val('koeb-oenske');
    if (document.getElementById('koeb-besked')) koebState.besked = val('koeb-besked');
  }
  function openKoeb(vareId, gave) {
    var v = S.menu.filter(function (x) { return x.id === vareId; })[0];
    if (!v) return;
    if (v.snart) return;
    // Kun én variant på lager → den vælges automatisk
    var paaLager = v.varianter.filter(function (x) { return (v.udsolgteVarianter || []).indexOf(x) < 0; });
    koebState = { vare: v, gave: gave, hvem: 'kollega', til: '', antal: 1, variant: paaLager.length === 1 ? paaLager[0] : '' };
    renderKoeb();
  }
  // Modtagere ved donation til team / afdelingen (inkl. en selv) – backend regner det samme ud
  function donerTil(hvem) {
    var me = S.me || {};
    var andre = S.kolleger.filter(function (u) { return u.gruppe && (hvem === 'afdeling' || (me.team && (u.team || '').toLowerCase() === me.team.toLowerCase())); });
    return andre.concat([{ initialer: me.initialer, navn: me.navn }]).sort(function (a, b) { return a.navn.localeCompare(b.navn, 'da'); });
  }
  function renderKoeb() {
    var k = koebState, v = k.vare;
    var flere = k.gave && k.hvem !== 'kollega';
    var me0 = S.me || {};
    var valgbare = [{ initialer: me0.initialer, navn: 'Dig selv' }].concat(S.kolleger.filter(function (u) { return u.gruppe; }), S.eksterne || []);
    var modt = !flere ? [] : k.hvem === 'valgt' ? valgbare.filter(function (u) { return (k.valgt || {})[u.initialer]; }) : donerTil(k.hvem);
    var antal = flere ? modt.length : k.gave ? 1 : (k.antal || 1);
    var total = v.pris * antal;
    var efter = S.stats.saldo - total;
    var forud = S.shop && !S.shop.aaben;
    var team = (S.me || {}).team;
    var kollegaer = S.kolleger.map(function (u) {
      return '<option value="' + esc(u.initialer) + '"' + (k.til === u.initialer ? ' selected' : '') + '>' + esc(u.navn) + ' · ' + esc(u.gruppe) + '</option>';
    }).join('') + (S.eksterne || []).map(function (u) {
      return '<option value="' + esc(u.initialer) + '"' + (k.til === u.initialer ? ' selected' : '') + '>' + esc(u.navn) + '</option>';
    }).join('');
    var mangler = v.varianter.length > 1 && !k.variant;
    var klar = !k.gave || (k.hvem === 'kollega' ? !!k.til : k.hvem === 'valgt' ? modt.some(function (u) { return u.initialer !== me0.initialer; }) : antal > 1);
    modalIndhold('<h2><span class="ico">' + esc(v.ikon || '🛍️') + '</span>' + esc(v.navn) + '</h2>' +
      (v.varianter.length > 1 ? '<div class="field"><label>Vælg</label><div class="choices">' + v.varianter.map(function (x) {
        var udV = (v.udsolgteVarianter || []).indexOf(x) >= 0;
        return '<button class="choice' + (k.variant === x ? ' on' : '') + (udV ? ' ud' : '') + '" data-act="koeb-variant" data-v="' + esc(x) + '"' + (udV ? ' disabled title="Udsolgt"' : '') + '>' + esc(x) + (udV ? ' · udsolgt' : '') + '</button>';
      }).join('') + '</div></div>' : !v.oenskeFelt || flere ? '' : '<div class="field"><label for="koeb-oenske">Dit ønske</label><input class="input" id="koeb-oenske" maxlength="200" value="' + esc(k.oenske || '') + '" placeholder="Skriv dit ønske, ' + esc(v.oenskeTekst || 'fx Pepsi Max') + '"></div>') +
      (k.gave ? '<div class="seg seg-3">' +
        '<button class="' + (k.hvem === 'kollega' ? 'on' : '') + '" data-act="koeb-hvem" data-h="kollega">En kollega</button>' +
        '<button class="' + (k.hvem === 'team' ? 'on' : '') + '" data-act="koeb-hvem" data-h="team"' + (team ? '' : ' disabled title="Du er ikke tilknyttet et team"') + '>' + (team ? 'Team ' + esc(team) : 'Team') + '</button>' +
        '<button class="' + (k.hvem === 'afdeling' ? 'on' : '') + '" data-act="koeb-hvem" data-h="afdeling">Afdelingen</button>' +
        '<button class="' + (k.hvem === 'valgt' ? 'on' : '') + '" data-act="koeb-hvem" data-h="valgt">Vælg selv</button></div>' : '') +
      (k.gave && k.hvem === 'kollega' ? '<div class="field"><label for="koeb-til">Kollega</label><select class="input" id="koeb-til" data-act="koeb-til"><option value="">Vælg …</option>' + kollegaer + '</select></div>' : '') +
      (flere && k.hvem === 'valgt' ? '<div class="field"><label>' + (antal ? antal + ' valgt' : 'Vælg hvem') + '</label><div class="modt">' + valgbare.map(function (u) {
        return '<button class="tag vaelg' + ((k.valgt || {})[u.initialer] ? ' on' : '') + '" data-act="koeb-vaelg" data-i="' + esc(u.initialer) + '">' + esc(u.navn) + '</button>';
      }).join('') + '</div></div>' : '') +
      (flere && k.hvem !== 'valgt' ? '<div class="field"><label>' + antal + ' personer inkl. dig</label><div class="modt">' + modt.map(function (u) { return '<span class="tag">' + esc(u.navn) + '</span>'; }).join('') + '</div></div>' : '') +
      '<div class="field"><label for="koeb-besked">Besked <span class="faint">(valgfri)</span></label><input class="input" id="koeb-besked" maxlength="300" value="' + esc(k.besked || '') + '" placeholder="' + (k.gave ? 'Fx Tak for hjælpen!' : 'Fx Stil den på mit bord') + '"></div>' +
      (!k.gave ? '<div class="sum antal-r"><span class="muted">Antal</span><span class="antal-vaelg"><button class="btn sm" data-act="koeb-antal" data-d="-1"' + (antal <= 1 ? ' disabled' : '') + ' aria-label="Færre">−</button><b class="num">' + antal + '</b><button class="btn sm" data-act="koeb-antal" data-d="1"' + (antal >= 10 || S.stats.saldo < v.pris * (antal + 1) ? ' disabled' : '') + ' aria-label="Flere">+</button></span></div>' : '') +
      '<div class="sum"><span class="muted">Pris</span><b class="num">' + (antal > 1 ? '<span class="muted gange">' + antal + ' × ' + fmt(v.pris) + ' =</span> ' : '') + wc(total) + '</b></div>' +
      '<div class="sum"><span class="muted">Saldo efter</span><b class="num ' + (efter < 0 ? 'minus' : '') + '">' + wc(efter) + '</b></div>' +
      '<p class="note" style="margin:6px 0 0">' + (forud ? 'Shoppen har lukket. Leveres når shoppen åbner igen.' : 'Personlig levering, forvent lidt ventetid.') + '</p>' +
      '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="koeb-ok"' + (efter < 0 || mangler || !klar ? ' disabled' : '') + '>' + (forud ? (k.gave ? 'Forudbestil donation' : 'Forudbestil') : (k.gave ? 'Donér' : 'Bestil')) + '</button></div>');
  }

  function openBruger(email) {
    var u = email ? A.brugere.filter(function (x) { return x.email === email; })[0] : { email: '', initialer: '', navn: '', gruppe: '', team: '', aktiv: true };
    openModal('<h2>' + (email ? 'Rediger bruger' : 'Ny bruger') + '</h2>' +
      '<input type="hidden" id="b-orig" value="' + esc(email || '') + '">' +
      '<div class="field"><label for="b-navn">Navn</label><input class="input" id="b-navn" value="' + esc(u.navn) + '"></div>' +
      '<div class="row-2"><div class="field"><label for="b-ini">Initialer</label><input class="input" id="b-ini" maxlength="5" value="' + esc(u.initialer) + '" style="text-transform:uppercase"' + (email ? ' disabled title="Initialer kan ikke ændres"' : '') + '></div>' +
      '<div class="field"><label for="b-gruppe">Gruppe</label><select class="input" id="b-gruppe"><option value="">Ingen</option>' + A.grupper.map(function (g) { return '<option' + (u.gruppe === g ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select></div></div>' +
      '<div class="field"><label for="b-team">Team</label><select class="input" id="b-team"><option value="">Intet</option>' + (A.teams || []).map(function (g) { return '<option' + (u.team === g ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="b-email">Google-mail</label><input class="input" id="b-email" type="email" value="' + esc(u.email) + '" placeholder="navn@best-one.dk"></div>' +
      '<label class="check"><input type="checkbox" id="b-aktiv"' + (u.aktiv ? ' checked' : '') + '> Aktiv</label>' +
      '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="bruger-ok">Gem</button></div>');
  }

  // Gave fra admin: Webcoins eller en vare fra menuen
  var gaveState = null;
  function openGave(ini) {
    var u = A.brugere.filter(function (x) { return x.initialer === ini; })[0];
    if (!u) return;
    gaveState = { u: u, vare: false };
    closeModal();
    renderGave();
  }
  function renderGave() {
    var g = gaveState, besked = val('g-besked');
    var varer = S.menu.filter(function (v) { return !v.snart; });
    // modalIndhold: kun indholdet skiftes, så vinduet ikke blinker, når man skifter fane
    modalIndhold('<h2><span class="ico">🎁</span>Gave til ' + esc(fornavn(g.u.navn)) + '</h2>' +
      '<div class="seg"><button class="' + (g.vare ? '' : 'on') + '" data-act="gave-mode" data-v="0">Webcoins</button><button class="' + (g.vare ? 'on' : '') + '" data-act="gave-mode" data-v="1">Vare fra menuen</button></div>' +
      (g.vare
        ? '<div class="field"><label for="g-vare">Vare</label><select class="input" id="g-vare">' + varer.map(function (v) { return '<option value="' + esc(v.id) + '">' + esc(v.ikon) + ' ' + esc(v.navn) + '</option>'; }).join('') + '</select></div>'
        : '<div class="field"><label for="g-beloeb">Antal Webcoins</label><input class="input num" id="g-beloeb" type="number" min="1" inputmode="numeric" placeholder="0"></div>' +
          '<div class="chips beloeb-chips">' + [5, 10, 20, 30, 50, 100].map(function (n) { return '<button class="chip" data-act="gave-forslag" data-n="' + n + '">' + n + '</button>'; }).join('') + '</div>') +
      '<div class="field"><label for="g-besked">Besked (valgfri)</label><input class="input" id="g-besked" maxlength="200" placeholder="fx Tak for hjælpen" value="' + esc(besked) + '"></div>' +
      '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="gave-ok">Giv gave</button></div>');
  }

  // Donér Webcoins til en kollega i web (ikke ekstra modtagere)
  function openDonerCoins() {
    var kolleger = S.kolleger.filter(function (u) { return u.gruppe; });
    openModal('<h2><span class="ico">🎁</span>Donér Webcoins</h2>' +
      '<div class="field"><label for="dc-til">Kollega</label><select class="input" id="dc-til"><option value="">Vælg …</option>' +
        kolleger.map(function (u) { return '<option value="' + esc(u.initialer) + '">' + esc(u.navn) + ' · ' + esc(u.gruppe) + '</option>'; }).join('') + '</select></div>' +
      '<div class="field"><label for="dc-beloeb">Antal Webcoins <span class="faint">(du har ' + wc(S.stats.saldo) + ')</span></label><input class="input num" id="dc-beloeb" type="number" min="1" max="' + S.stats.saldo + '" inputmode="numeric" placeholder="0"></div>' +
      '<div class="field"><label for="dc-besked">Besked <span class="faint">(valgfri)</span></label><input class="input" id="dc-besked" maxlength="300" placeholder="Fx Tak for hjælpen!"></div>' +
      '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="dc-ok">Donér</button></div>');
  }

  function val(id) { var el = document.getElementById(id); return el ? el.value : ''; }
  function checked(id) { var el = document.getElementById(id); return !!(el && el.checked); }

  // ---------- Events ----------

  document.addEventListener('click', function (ev) {
    // Luk regel-popover ved klik udenfor
    document.querySelectorAll('.info.open, .me-menu.open').forEach(function (el) { if (!el.contains(ev.target)) el.classList.remove('open'); });

    var t = ev.target.closest('[data-act]');
    if (!t) return;
    var act = t.dataset.act;
    if (act === 'modal-bg' && ev.target !== t) return;
    if (t.tagName === 'SELECT') return;

    switch (act) {
      case 'forslag': {
        var ftype = t.dataset.type || 'vare', fb = ftype === 'feedback', bel = ftype === 'praemie';
        openModal('<h2><span class="ico">' + (fb ? '💬' : bel ? '🎁' : '💡') + '</span>' + (fb ? 'Giv feedback' : 'Send forslag') + '</h2>' +
          '<p class="muted" style="margin:-8px 0 14px">' + (fb ? 'Hvad kan gøres bedre i Webshoppen?' : bel ? 'Hvad skal vi belønne os selv med, når vi når vores mål?' : 'Hvad mangler der i menuen?') + '</p>' +
          '<input type="hidden" id="f-type" value="' + ftype + '">' +
          '<textarea class="input" id="f-tekst" rows="4" maxlength="1000"></textarea>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="forslag-ok">Send</button></div>');
        break;
      }
      case 'forslag-ok': {
        var ft = val('f-tekst').trim();
        if (ft.length < 5) { toast('Skriv dit forslag', '', true); break; }
        iBaggrunden('forslag', { type: val('f-type'), tekst: ft }, val('f-type') === 'feedback' ? 'Tak for din feedback!' : 'Tak! Dit forslag er sendt');
        break;
      }
      case 'regler-boks':
        openModal('<h2><span class="info-btn dark">' + ico('info') + '</span>Sådan optjener du Webcoins</h2>' +
          '<p class="muted" style="margin:-8px 0 14px">Gælder for din gruppe: <b>' + esc(S.me.gruppe) + '</b></p>' +
          '<div class="rules-box">' + mineRegler() + '</div>' +
          '<p class="note" style="margin:14px 0 0">Webcoins hentes automatisk og lægges på din saldo hver måned.</p>' +
          '<div class="modal-acts"><button class="btn primary grow" data-act="close">Forstået</button></div>');
        break;
      case 'til-mdk': {
        var md = document.getElementById('mdk');
        if (md) md.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
      case 'faelles-maal': {
        closeModal();
        var fm = document.getElementById('faelles-maal');
        if (fm) fm.scrollIntoView({ behavior: 'smooth', block: 'start' });
        break;
      }
      case 'me-menu': t.parentNode.classList.toggle('open'); break;
      case 'vis-som':
        openModal('<h2>Vis som medarbejder</h2>' +
          '<div class="field"><label for="vis-ini">Kollega</label><select class="input" id="vis-ini">' +
          A.brugere.filter(function (u) { return u.aktiv; }).map(function (u) { return '<option value="' + esc(u.initialer) + '">' + esc(u.navn) + ' · ' + esc(u.gruppe || '—') + '</option>'; }).join('') +
          '</select></div>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="vis-som-ok">Vis siden</button></div>');
        break;
      case 'vis-som-ok': {
        var visIni = document.getElementById('vis-ini').value;
        t.disabled = true;
        api('admin_vis_som', { initialer: visIni }).then(function (st) {
          ui.visSom = { adminS: S };
          S = st;
          closeModal();
          location.hash = '#/';
          render();
          window.scrollTo(0, 0);
        }).catch(function (e) { t.disabled = false; toast('Fejl', e.message, true); });
        break;
      }
      case 'vis-som-slut':
        S = ui.visSom.adminS;
        ui.visSom = null;
        ui.lukketSet = false;
        closeModal();
        location.hash = '#/';
        render();
        break;
      case 'demo-login':
        session = { email: t.dataset.email };
        store('webshoppen-session', JSON.stringify(session));
        location.hash = '#/';
        start();
        break;
      case 'demo-reset': window.Mock.nulstil(); break;
      case 'logout': logout(); break;
      case 'reload': location.reload(); break;
      case 'theme': {
        var cur = document.documentElement.getAttribute('data-theme') === 'dark';
        if (cur) document.documentElement.removeAttribute('data-theme'); else document.documentElement.setAttribute('data-theme', 'dark');
        store('webshoppen-tema', cur ? null : 'dark');
        break;
      }
      case 'afregnet':
        var amk = t.dataset.m, as = t.dataset.s === '1', atid = as ? new Date().toISOString() : '';
        skiftStraks('admin_afregnet', { maaned: amk, sendt: as }, function () {
          (A.opgoerelse || []).forEach(function (o) { if (o.maaned === amk) { o.sendt = as; o.sendtTid = atid; } });
        }, as ? 'Markeret som sendt til RAB' : 'Markering fjernet');
        break;
      case 'post-flere': ui.postVis = (ui.postVis || 25) + 25; render(); break;
      case 'bsort': {
        var nb = ui.brugerSort || { k: 'navn', op: true };
        // Saldo sorteres højeste først ved første klik, tekst A–Å
        ui.brugerSort = nb.k === t.dataset.k ? { k: nb.k, op: !nb.op } : { k: t.dataset.k, op: t.dataset.k !== 'saldo' };
        render();
        break;
      }
      case 'fold-side': {
        var fold = !sideFoldet();
        try { localStorage.setItem('ws-side-foldet', fold ? '1' : '0'); } catch (e) {}
        document.getElementById('shell').classList.toggle('foldet', fold);
        t.title = fold ? 'Fold ud' : 'Fold sammen';
        break;
      }
      case 'open-nav': document.getElementById('shell').classList.add('open'); break;
      case 'close-nav': document.getElementById('shell').classList.remove('open'); break;
      case 'close': case 'modal-bg': closeModal(); break;
      case 'tv-fuld':
        if (document.fullscreenElement) document.exitFullscreen().catch(function () {});
        else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(function () { toast('Fuld skærm virker ikke her', 'Brug browserens egen fuld skærm (Ctrl+Cmd+F).', true); });
        break;

      case 'koeb': openKoeb(t.dataset.id, false); break;
      case 'giv': openKoeb(t.dataset.id, true); break;
      case 'koeb-vaelg': koebState.valgt = koebState.valgt || {}; if (koebState.valgt[t.dataset.i]) delete koebState.valgt[t.dataset.i]; else koebState.valgt[t.dataset.i] = 1; renderKoeb(); break;
      case 'doner-coins': openDonerCoins(); break;
      case 'dc-ok': {
        var dcTil = val('dc-til'), dcN = Math.floor(Number(val('dc-beloeb')));
        if (!dcTil) { toast('Vælg en kollega', '', true); break; }
        if (!(dcN >= 1)) { toast('Skriv et antal Webcoins', '', true); break; }
        if (dcN > S.stats.saldo) { toast('Du har ikke nok Webcoins', '', true); break; }
        // Bekræft først – en donation af Webcoins kan ikke fortrydes
        var dcNavn = (S.kolleger.filter(function (u) { return u.initialer === dcTil; })[0] || {}).navn || dcTil;
        ui.donerCoins = { til: dcTil, beloeb: dcN, besked: val('dc-besked'), navn: dcNavn };
        modalIndhold('<h2><span class="ico">🎁</span>Bekræft donation</h2>' +
          '<p class="bekraeft-tekst">Du donerer <b class="num">' + wc(dcN) + '</b> ' + coin() + ' til <b>' + esc(dcNavn) + '</b>.</p>' +
          (ui.donerCoins.besked ? '<p class="muted">Besked: “' + esc(ui.donerCoins.besked) + '”</p>' : '') +
          '<div class="sum"><span class="muted">Saldo efter</span><b class="num">' + wc(S.stats.saldo - dcN) + '</b></div>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="dc-bekraeft">Bekræft</button></div>');
        break;
      }
      case 'dc-bekraeft': {
        var dc = ui.donerCoins;
        if (!dc) break;
        ui.donerCoins = null;
        iBaggrunden('doner_coins', { til: dc.til, beloeb: dc.beloeb, besked: dc.besked }, 'Din donation er sendt 🎁', wc(dc.beloeb) + ' til ' + fornavn(dc.navn));
        break;
      }
      case 'koeb-antal': gemKoebFelter(); koebState.antal = Math.min(10, Math.max(1, (koebState.antal || 1) + Number(t.dataset.d))); renderKoeb(); break;
      case 'koeb-hvem': gemKoebFelter(); koebState.hvem = t.dataset.h; renderKoeb(); break;
      case 'koeb-variant': gemKoebFelter(); koebState.variant = t.dataset.v; renderKoeb(); break;
      case 'koeb-drej': {
        // Bekræft købet, så man altid ser prisen
        var hp = S.hjul.pris;
        openModal('<h2><span class="ico">🎰</span>Køb et drej</h2>' +
          '<div class="sum"><span class="muted">Pris</span><b class="num">' + wc(hp) + '</b></div>' +
          '<div class="sum"><span class="muted">Saldo efter</span><b class="num">' + wc(S.stats.saldo - hp) + '</b></div>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="koeb-drej-ok">Køb for ' + wc(hp) + '</button></div>');
        break;
      }
      case 'fredag-drej':
        if (ui.visSom) { toast('Det gik ikke', 'Kun visning – intet bliver gemt.', true); break; }
        laasOpDrej('gratis_drej', function (paa) { S.hjul.fredag.brugt = paa; S.hjul.fredag.klar = paa; });
        break;
      case 'koeb-drej-ok':
        // Drej-knappen låses op med det samme; købet gemmes i baggrunden (ui.koeb). Trykker man Drej, før købet er
        // bekræftet, kører rullen allerede, og drejet sendes først, når købet er gået igennem. Saldoen trækkes kun i backend.
        if (ui.visSom) { toast('Det gik ikke', 'Kun visning – intet bliver gemt.', true); break; }
        closeModal();
        laasOpDrej('koeb_drej');
        break;
      case 'spin': {
        if (ui.spinning) break;
        if (ui.reel) {
          ui.reel = null;
          var lsek = document.getElementById('reel') && document.getElementById('reel').closest('section');
          if (lsek) { lsek.outerHTML = lucky(ui.luckyKan); t = document.querySelector('[data-act=spin]') || t; }
        }
        ui.spinning = true;
        busy(t, true);
        // Rullen tager fart med det samme (tomgangen speedes op), så ventetiden på backend ikke ses.
        // Gevinsten afgøres stadig kun i backend – reelKoer lægger den ind, når svaret kommer.
        // Ved "Reducer bevægelse" kører tomgangen ikke, og resultatet vises som før, når svaret kommer.
        spinStart();
        // Er købet stadig undervejs, venter drejet på det (fejler købet, stopper rullen – fejlen er allerede vist)
        (ui.koeb || Promise.resolve(true)).then(function (koebt) {
          if (!koebt) { spinStop(); ui.spinning = false; render(); refresh().catch(function () {}); return; }
          return api('spin').then(function (res) {
            reelKoer(res, function () { ui.spinning = false; visGevinst(res); refresh(); });
          });
        }).catch(function (e) {
          spinStop(); ui.spinning = false; busy(t, false); render();
          if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') {
            toast('Det gik ikke', e.message, true);
            refresh().catch(function () {}); // svaret kan være gået tabt, selvom drejet blev registreret
          }
        });
        break;
      }
      case 'koeb-ok': {
        var k = koebState;
        var forud = S.shop && !S.shop.aaben;
        var flere = k.gave && k.hvem !== 'kollega';
        iBaggrunden('bestil', { vareId: k.vare.id, variant: k.variant, oenske: flere ? '' : val('koeb-oenske'), til: k.gave && !flere ? k.til : '', hvem: flere ? k.hvem : '', liste: flere && k.hvem === 'valgt' ? Object.keys(k.valgt || {}) : [], antal: k.gave ? 1 : (k.antal || 1), besked: val('koeb-besked') },
          forud ? (k.gave ? 'Din donation er forudbestilt 🎁' : k.vare.navn + ' er forudbestilt') : (k.gave ? 'Din donation er sendt 🎁' : ((k.antal || 1) > 1 ? k.antal + ' × ' : '') + k.vare.navn + ' er bestilt'),
          forud ? 'Leveres når shoppen åbner igen.' : 'Personlig levering, forvent lidt ventetid.');
        break;
      }

      case 'pfane': ui.profilFane = t.dataset.f; render(); break;
      case 'bfilter': ui.bestFilter = t.dataset.f; render(); break;
      case 'ptype': ui.postType = t.dataset.f; ui.postVis = 25; render(); break;
      case 'bstatus': {
        // Annullering i en måned, der allerede er sendt til RAB, skal bekræftes
        if (t.dataset.s === 'annulleret' && !t.dataset.ok) {
          var bb = A.bestillinger.filter(function (x) { return x.id === t.dataset.id; })[0];
          var bd = bb ? new Date(bb.tid) : null;
          var bmk = bd ? bd.getFullYear() + '-' + ('0' + (bd.getMonth() + 1)).slice(-2) : '';
          var sendt = (A.opgoerelse || []).filter(function (o) { return o.maaned === bmk && o.sendt; })[0];
          if (sendt) {
            openModal('<h2>' + cap(MAANEDER[bd.getMonth()]) + ' er allerede sendt til RAB</h2>' +
              '<p class="muted" style="margin:-8px 0 14px">Annullér alligevel? Beløbet for ' + MAANEDER[bd.getMonth()] + ' ændres.</p>' +
              '<div class="modal-acts"><button class="btn grow" data-act="close">Fortryd</button><button class="btn primary grow" data-act="bstatus" data-ok="1" data-id="' + esc(t.dataset.id) + '" data-s="annulleret">Annullér alligevel</button></div>');
            break;
          }
        }
        if (t.dataset.ok) closeModal();
        var bid = t.dataset.id, nyStatus = t.dataset.s;
        skiftStraks('admin_bestilling', { id: bid, status: nyStatus }, function () {
          A.bestillinger.forEach(function (x) { if (x.id === bid) x.status = nyStatus; });
        });
        break;
      }
      case 'ny-bruger': openBruger(''); break;
      case 'ret-bruger': openBruger(t.dataset.email); break;
      case 'bruger-ok':
        submit(t, 'admin_bruger', { origEmail: val('b-orig'), navn: val('b-navn'), initialer: val('b-ini'), gruppe: val('b-gruppe'), team: val('b-team'), email: val('b-email'), aktiv: checked('b-aktiv') }, 'Bruger gemt');
        break;
      case 'gaver-ok': {
        closeModal();
        // Gem tidspunktet for det nyeste, der blev vist (gave eller annullering)
        var sete = (S.gaver || []).concat(S.annulleret || []).map(function (x) { return x.tid; }).sort();
        api('gaver_set', { seneste: sete[sete.length - 1] }).then(function () { S.gaver = []; S.annulleret = []; }).catch(function () {});
        break;
      }
      case 'vedl-spoerg':
        openModal('<h2><span class="ico">🛠️</span>Luk shoppen?</h2>' +
          '<p class="muted" style="margin:-8px 0 16px">Medarbejderne ser "Shoppen opdateres" og kan ikke bestille, før du åbner igen.</p>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="vedl" data-l="1">Luk shoppen</button></div>');
        break;
      case 'vedl':
        submit(t, 'admin_vedligehold', { lukket: t.dataset.l === '1' }, t.dataset.l === '1' ? 'Shoppen er lukket' : 'Shoppen er åben igen');
        break;
      case 'tilbud': {
        var tv = S.menu.filter(function (x) { return x.id === t.dataset.id; })[0];
        if (!tv) break;
        openModal('<h2><span class="ico">' + esc(tv.ikon) + '</span>Tilbud på ' + esc(tv.navn) + '</h2>' +
          '<div class="field"><label for="tilbud-pris">Ny pris (normalt ' + wc(tv.pris) + ')</label><input class="input" id="tilbud-pris" type="number" min="0" max="' + (tv.pris - 1) + '" step="1" value="' + Math.max(0, tv.pris - 1) + '"></div>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="tilbud-ok" data-id="' + esc(tv.id) + '">Sæt tilbud</button></div>');
        break;
      }
      case 'vare-ny': openVare(null); break;
      case 'vare-ret': openVare(t.dataset.id); break;
      case 'vare-ikon':
        document.getElementById('vare-ikon').value = t.dataset.v;
        document.querySelectorAll('.vare-ikoner .ikon-valg').forEach(function (b) { b.classList.toggle('on', b === t); });
        break;
      case 'vare-gem': gemVare(t, false); break;
      case 'vare-gem-ny': gemVare(t, true); break;
      case 'vare-skjul': {
        var sv = (A.menuAlle || []).filter(function (x) { return x.id === t.dataset.id; })[0];
        openModal('<h2>Fjern ' + esc(sv ? sv.navn : 'varen') + ' fra menuen?</h2>' +
          '<p class="muted" style="margin:-8px 0 14px">Den kan hentes frem igen under Tidligere varer.</p>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="vare-skjul-ok" data-id="' + esc(t.dataset.id) + '">Fjern</button></div>');
        break;
      }
      case 'vare-skjul-ok': submit(t, 'admin_vare', { handling: 'skjul', id: t.dataset.id }, 'Fjernet fra menuen'); break;
      case 'vare-vis': submit(t, 'admin_vare', { handling: 'vis', id: t.dataset.id }, 'Hentet frem igen'); break;
      case 'variant-udsolgt': {
        var vid = t.dataset.id, vv = t.dataset.v, vu = t.dataset.u === '1';
        skiftStraks('admin_vare', { handling: 'variant', id: vid, variant: vv, udsolgt: vu }, function () {
          (A.menuAlle || []).forEach(function (x) {
            if (x.id !== vid) return;
            x.udsolgteVarianter = (x.udsolgteVarianter || []).filter(function (y) { return y !== vv; });
            if (vu) x.udsolgteVarianter.push(vv);
            x.udsolgt = !!x.udsolgtVare || (x.varianter.length > 0 && x.udsolgteVarianter.length === x.varianter.length);
          });
        }, vu ? vv + ' er udsolgt' : vv + ' er på lager igen');
        break;
      }
      case 'tilbud-ok':
        submit(t, 'admin_tilbud', { vareId: t.dataset.id, pris: val('tilbud-pris') }, 'Tilbud sat');
        break;
      case 'tilbud-fjern':
        submit(t, 'admin_tilbud', { vareId: t.dataset.id, pris: null }, 'Tilbud fjernet');
        break;
      case 'udsolgt': {
        // Slås op ved hvert kald – refresh lægger ændringen oven på nye tal (nye objekter)
        var uid = t.dataset.id, ud = t.dataset.u === '1';
        skiftStraks('admin_udsolgt', { vareId: uid, udsolgt: ud }, function () {
          S.menu.concat(A ? A.menuAlle || [] : []).forEach(function (x) {
            if (x.id !== uid) return;
            x.udsolgt = ud; x.udsolgtVare = ud;
            if (!ud) x.udsolgteVarianter = []; // "På lager igen" gælder også varianterne
          });
        }, ud ? 'Markeret som udsolgt' : 'På lager igen');
        break;
      }
      case 'gave': openGave(t.dataset.ini); break;
      case 'gave-mode': gaveState.vare = t.dataset.v === '1'; renderGave(); break;
      case 'gave-forslag':
        document.getElementById('g-beloeb').value = t.dataset.n;
        document.querySelectorAll('.beloeb-chips .chip').forEach(function (c) { c.classList.toggle('on', c === t); });
        break;
      case 'gave-ok': {
        var gd = { initialer: gaveState.u.initialer, besked: val('g-besked') };
        if (gaveState.vare) gd.vareId = val('g-vare'); else gd.beloeb = val('g-beloeb');
        iBaggrunden('admin_gave', gd, 'Gave givet 🎁', gaveState.vare ? 'Den står under Bestillinger.' : fornavn(gaveState.u.navn) + ' har fået ' + wc(gd.beloeb) + '.');
        break;
      }
      case 'stem': {
        var til = val('mdk-til');
        var hvorfor = val('mdk-hvorfor').trim();
        if (!til) { toast('Vælg en kollega', '', true); break; }
        var navn = (S.kolleger.filter(function (u) { return u.initialer === til; })[0] || {}).navn || til;
        // Bekræftelse i en boks på siden (browserens confirm() vises ikke alle steder)
        ui.stemKlar = { til: til, begrundelse: hvorfor };
        openModal('<h2><span class="ico">🏆</span>Stem på ' + esc(navn) + '?</h2>' +
          '<p class="muted" style="margin:-8px 0 14px">Du kan kun stemme én gang i denne måned.</p>' +
          (hvorfor ? '<div class="mdk-voted" style="margin:0"><div><q>' + esc(hvorfor) + '</q></div></div>' : '') +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn primary grow" data-act="stem-ok">Stem</button></div>');
        break;
      }
      case 'stem-ok':
        if (!ui.stemKlar) break;
        var sk = ui.stemKlar;
        ui.stemKlar = null;
        iBaggrunden('stem', sk, 'Tak for din stemme', '', function () {
          var u = S.kolleger.filter(function (x) { return x.initialer === sk.til; })[0] || {};
          S.mdk.minStemme = { initialer: sk.til, navn: u.navn || sk.til, begrundelse: sk.begrundelse };
        });
        break;
      case 'afsloer': {
        var af = A.mdk.afsloer, afM = MAANEDER[Number(af.maaned.slice(5)) - 1];
        openModal('<h2>Afslør vinderen for ' + afM + '?</h2>' +
          '<p class="muted">Vinderen vises for alle' + (/webcoin/i.test(af.praemie) ? ', og ' + esc(af.praemie) + ' lægges på saldoen' : '') + '. Det kan ikke fortrydes.</p>' +
          '<div class="modal-acts"><button class="btn" data-act="close">Annullér</button><button class="btn primary grow" data-act="afsloer-ok">🏆 Afslør</button></div>');
        break;
      }
      case 'afsloer-ok':
        busy(t, true);
        api('admin_mdk_afsloer', {}).then(function (r) {
          openModal('<div class="afsloer-res"><span class="mdk-eyebrow">Månedens Webber · ' + MAANEDER[Number(r.maaned.slice(5)) - 1] + '</span>' +
            '<div class="afsloer-crown">🏆</div><h2>' + esc(r.navn) + '</h2>' +
            '<p class="muted">' + r.stemmer + (r.stemmer === 1 ? ' stemme' : ' stemmer') + '</p>' +
            (r.udbetalt ? '<div class="afsloer-praemie">' + coin() + '<span><b>' + wc(r.udbetalt) + '</b> er lagt på saldoen</span></div>'
              : r.praemie ? '<div class="afsloer-praemie">🎁<span>Husk at give præmien: <b>' + esc(r.praemie) + '</b></span></div>' : '') +
            '<div class="modal-acts"><button class="btn primary grow" data-act="close">Tillykke! 🎉</button></div></div>');
          konfetti();
          return refresh();
        }).catch(function (e) {
          busy(t, false);
          if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') toast('Det gik ikke', e.message, true);
        });
        break;
      case 'fb-laest': {
        // Med det samme i listen; gemmes i baggrunden (rulles tilbage, hvis det fejler)
        var fb = (A.forslag || []).filter(function (x) { return x.id === t.dataset.id; })[0];
        if (!fb) break;
        var foer = fb.laest;
        fb.laest = t.dataset.l === '1' ? new Date().toISOString() : '';
        render();
        api('admin_forslag_laest', { id: fb.id, laest: t.dataset.l === '1' }).then(gemCache).catch(function (e) { fb.laest = foer; render(); toast('Det gik ikke', e.message, true); });
        break;
      }
      case 'fb-arkiv': ui.fbArkiv = !ui.fbArkiv; break;
      case 'mdk-hist': ui.mdkAaben[t.dataset.m] = !ui.mdkAaben[t.dataset.m]; break;
      case 'ikon-vaelg':
        ui.ikonFelt = t.dataset.felt;
        openModal('<h2>Vælg ikon</h2><div class="ikon-grid">' + IKON_VALG.map(function (k) {
          return '<button type="button" class="ikon-valg" data-act="ikon-sat" data-v="' + esc(k) + '" title="' + (k === 'coin' ? 'Webcoin' : esc(k)) + '">' + praemieIkon(k) + '</button>';
        }).join('') + '</div>' +
          '<div class="vote-form" style="margin-top:14px"><input class="input" id="ikon-egen" maxlength="16" placeholder="Eller indsæt en emoji"><button class="btn" data-act="ikon-sat" data-egen="1">Brug</button></div>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button></div>');
        break;
      case 'ikon-sat': {
        var v = t.dataset.egen ? val('ikon-egen').trim() : t.dataset.v;
        var felt = document.getElementById(ui.ikonFelt);
        if (felt && v) {
          felt.value = v;
          var knap = document.querySelector('[data-act="ikon-vaelg"][data-felt="' + ui.ikonFelt + '"]');
          if (knap) knap.innerHTML = praemieIkon(v);
        }
        closeModal();
        break;
      }
      case 'maal-mdr': ui.maalMdr = t.dataset.v; render(); break;
      case 'maal-ny': openMaal(''); break;
      case 'maal-ret': openMaal(t.dataset.n); break;
      case 'maal-gem': gemMaal(t); break;
      case 'maal-fjern':
        openModal('<h2>Fjern ' + esc(t.dataset.n) + '?</h2><p class="muted">Målet forsvinder fra Fælles mål.</p>' +
          '<div class="modal-acts"><button class="btn grow" data-act="close">Annullér</button><button class="btn danger grow" data-act="maal-fjern-ok" data-n="' + esc(t.dataset.n) + '">Fjern</button></div>');
        break;
      case 'maal-fjern-ok':
        submit(t, 'admin_maal', { handling: 'fjern', maaned: ui.maalMdr === 'naeste' ? A.maalAdmin.naeste : A.maalAdmin.denne, orig: t.dataset.n }, 'Målet er fjernet');
        break;
      case 'maal-praemie-ok':
        iBaggrunden('admin_maal_praemie', { praemie: val('maal-praemie'), antal: val('maal-antal'), ikon: val('maal-ikon') }, 'Belønning gemt');
        break;
      case 'mdk-praemie-ok':
        iBaggrunden('admin_mdk_praemie', { praemie: val('mdk-praemie'), ikon: val('mdk-ikon') }, 'Præmie gemt');
        break;
      case 'sync':
        busy(t, true);
        api('admin_sync').then(function (r) {
          if (r && r.optaget) toast('Prøv igen om lidt', 'En anden hentning eller bestilling er i gang.', true);
          else toast('Optjening hentet', (r ? r.nye + ' nye · ' + r.rettede + ' rettede' : ''));
          return refresh();
        }).catch(function (e) { busy(t, false); toast('Det gik ikke', e.message, true); });
        break;
    }
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (t.dataset.act === 'koeb-til') { gemKoebFelter(); koebState.til = t.value; renderKoeb(); }
    if (t.dataset.act === 'pperson') { ui.postPerson = t.value; ui.postVis = 25; render(); }
    if (t.id === 'm-kilde') visKildeFelter(true);
    if (t.id === 'm-retning') autoTekst();
  });

  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (t.id === 'm-graense' || t.id === 'm-enhed') autoTekst();
    if (t.id === 'm-tekst') ui.maalTekstAuto = false;
    if (t.dataset.search) {
      var q = t.value.trim().toLowerCase();
      document.querySelectorAll('tr[data-q]').forEach(function (tr) {
        tr.style.display = !q || tr.dataset.q.indexOf(q) >= 0 ? '' : 'none';
      });
    }
  });

  // Ret saldo direkte i Brugere-tabellen: Enter (eller forlad feltet) gemmer, Escape fortryder
  function gemSaldo(t) {
    if (t.dataset.gemmer || t.value === t.dataset.org) return;
    if (t.value === '' || Number(t.value) < 0) { t.value = t.dataset.org; return toast('Det gik ikke', 'Saldoen skal være 0 eller mere.', true); }
    t.dataset.gemmer = '1';
    var ini = t.dataset.saldo, fra = Number(t.dataset.org), til = Number(t.value);
    api('admin_saldo', { initialer: ini, saldo: til }).then(function () {
      toast('Saldo rettet', ini + ': ' + wc(fra) + ' → ' + wc(til));
      return refresh();
    }).catch(function (e) {
      t.value = t.dataset.org; delete t.dataset.gemmer;
      if (e.code !== 'TOKEN_EXPIRED' && e.code !== 'NOT_REGISTERED') toast('Det gik ikke', e.message, true);
    });
  }
  document.addEventListener('focusout', function (ev) { if (ev.target.dataset && ev.target.dataset.saldo) gemSaldo(ev.target); });

  document.addEventListener('keydown', function (ev) {
    if (ev.target.dataset && ev.target.dataset.saldo) {
      if (ev.key === 'Enter') { ev.preventDefault(); ev.target.blur(); }
      if (ev.key === 'Escape') { ev.target.value = ev.target.dataset.org; ev.target.blur(); }
      return;
    }
    if (ev.key === 'Escape') {
      if (modalRoot.innerHTML) closeModal();
      document.querySelectorAll('.info.open, .me-menu.open').forEach(function (el) { el.classList.remove('open'); });
    }
    if (ev.key === 'Enter' && ev.target.closest && ev.target.closest('.modal') && ev.target.tagName === 'INPUT') {
      var ok = modalRoot.querySelector('.btn.primary:not([disabled])');
      if (ok) ok.click();
    }
  });

  window.addEventListener('hashchange', function () { window.scrollTo(0, 0); render(); });

  window.addEventListener('demo-notify', function (e) {
    if (ui.spinning || /^Hjul/.test(e.detail.emne)) return; // gevinsten må ikke afsløres før rullen stopper
    toast('📣 Admin får besked', (e.detail.ikon ? e.detail.ikon + ' ' : '') + e.detail.emne);
  });

  // ---------- Start ----------

  try { session = JSON.parse(store('webshoppen-session') || 'null'); } catch (e) { session = null; }
  if (session && (DEMO ? session.email : session.token)) start(); else renderLogin();
})();
