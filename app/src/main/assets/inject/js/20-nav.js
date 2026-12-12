/*
 * Etapa 2: ocultar la barra inferior original de Instagram y navegar desde la barra nativa.
 *
 * Detección (heurística, no depende de clases): el contenedor que tiene a la vez enlaces a
 * /explore/ y a /reels/ o /direct/, subiendo hasta el ancestro con position:fixed.
 * Caché: guardamos sus clases como selector y lo aplicamos por CSS en la siguiente carga,
 * antes de que pinte (sin parpadeo). El selector va protegido con :has(a[href="/explore/"]),
 * así que si Instagram reutiliza esas clases en otra cosa no la ocultamos por error.
 * Fallback: la heurística se vuelve a ejecutar siempre y actualiza la caché si cambia.
 */
(function () {
  var RESERVED = /^\/(explore|reels|direct|accounts|create|notifications|stories|p|reel|tv|about|legal|web|challenge)\//;
  var NAV_KEY = 'navSelector';
  var PROFILE_KEY = 'profilePath';
  var lastReported = null;

  function post(obj) {
    try { if (window.igwNative) window.igwNative.postMessage(JSON.stringify(obj)); } catch (e) {}
  }

  // 1) Regla cacheada, aplicada de inmediato
  function applyCachedRule(sel) {
    if (!sel) return;
    igw.addCss('nav-cache', sel + ':has(a[href="/explore/"]){display:none!important}');
  }
  applyCachedRule(igw.cache.get(NAV_KEY));

  function selectorFor(el) {
    var cls = Array.prototype.filter.call(el.classList, function (c) { return /^[A-Za-z_][\w-]*$/.test(c); });
    if (!cls.length) return null;
    return el.tagName.toLowerCase() + '.' + cls.join('.');
  }

  function findNav() {
    var links = document.querySelectorAll('a[href="/explore/"]');
    for (var i = 0; i < links.length; i++) {
      var el = links[i].parentElement, box = null;
      for (var depth = 0; el && el !== document.body && depth < 12; depth++, el = el.parentElement) {
        if (!box && el.querySelector('a[href="/reels/"], a[href^="/direct/"]')) box = el;
        if (box && getComputedStyle(el).position === 'fixed') return el;
      }
      if (box) return box;
    }
    return null;
  }

  function findProfileLink(nav) {
    var scope = nav || document;
    var as = scope.querySelectorAll('a[href^="/"]');
    for (var i = 0; i < as.length; i++) {
      var h = as[i].getAttribute('href');
      if (/^\/[A-Za-z0-9._]+\/$/.test(h) && !RESERVED.test(h) && as[i].querySelector('img')) return as[i];
    }
    return null;
  }
  function findProfile(nav) {
    var a = findProfileLink(nav);
    return a ? a.getAttribute('href') : null;
  }

  function scan() {
    var nav = findNav();
    if (!nav) return;
    if (!nav.hasAttribute('data-igw-hide')) {
      igw.hideSpacers(nav, 'nav-spacer'); // medir antes de ocultar
      nav.setAttribute('data-igw-hide', 'nav');
    }
    var sel = selectorFor(nav);
    if (sel && sel !== igw.cache.get(NAV_KEY)) {
      igw.cache.set(NAV_KEY, sel);
      applyCachedRule(sel);
      igw.log('nav: nuevo selector ' + sel);
    }
    var link = findProfileLink(nav);
    if (!link) return;
    var prof = link.getAttribute('href');
    var img = link.querySelector('img');
    var avatar = img ? (img.currentSrc || img.src) : '';
    if (prof !== igw.cache.get(PROFILE_KEY)) igw.cache.set(PROFILE_KEY, prof);
    var key = prof + '|' + avatar;
    if (key !== lastReported) { lastReported = key; post({ type: 'profile', path: prof, avatar: avatar }); }
  }
  igw.observe(scan);
  igw.onRoute(function () { setTimeout(scan, 0); });

  // 2) Navegación sin recargar: pulsamos el enlace real (aunque esté oculto) para que lo
  //    gestione el router de Instagram. Si no existe, carga normal.
  igw.go = function (target) {
    var path = target === 'profile' ? (findProfile(findNav()) || igw.cache.get(PROFILE_KEY)) : target;
    if (!path) { location.href = '/'; return; }
    if (location.pathname + location.search === path) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var a = document.querySelector('a[href="' + path + '"]');
    if (a) a.click(); else location.href = path;
  };
})();
