/*
 * Mejoras 3: pantalla de carga propia que tapa las transiciones.
 *
 * Problema: al cambiar de pantalla, Instagram pinta primero su interfaz original (cabecera,
 * barra, avisos...) y nuestros módulos la ajustan unos milisegundos después (el observer tiene
 * un debounce de 150 ms). Ese instante se ve como un parpadeo de "la web sin cambios".
 *
 * Solución: una capa a pantalla completa, por encima de toda la web (la barra nativa queda encima
 * de ella porque es una vista de Android), que:
 *  - Aparece al instante al empezar a cargar el documento (sustituye al logo de arranque de
 *    Instagram) y en cada cambio de ruta que cambia de "tipo de pantalla" (Inicio -> historia,
 *    Mensajes -> Buscar...). Se pone en el mismo pushState, antes de que Instagram pinte lo nuevo.
 *  - No aparece al pasar de una historia a otra, entre posts, entre pestañas de un perfil, etc.
 *  - Se va con un fundido suave cuando la página se ha calmado: 250 ms sin cambios en el DOM
 *    (para entonces todos nuestros módulos ya han actuado) y con contenido real en pantalla. En
 *    pantallas que no paran de cambiar (vídeo, historias), a los 450 ms si los módulos ya pasaron.
 *    Tiene un tope (1,5 s en transiciones, 8 s en carga completa) para no quedarse nunca puesta.
 *  - Color del fondo de la app (claro/oscuro) o negro en reels e historias. Tres puntos suaves
 *    que solo se ven si la espera pasa de ~300 ms: en transiciones rápidas es solo un fundido.
 *  - Mientras tapa, bloquea los toques (no se pulsa lo que no se ve); durante el fundido ya no.
 */
(function () {
  var QUIET_MS = 250, MIN_MS = 120, BUSY_MS = 450, MAX_NAV_MS = 1500, MAX_LOAD_MS = 8000;
  var CONTENT_RE = /^(\/[^\/]+)?\/(p|reel|reels)\/[^\/]+\/?/;
  var CONTENT_SEL = 'main, article, video, [role="dialog"], input, form';

  function kind(p) {
    if (p === '/') return 'home';
    if (p.indexOf('/explore') === 0) return 'explore';
    if (p.indexOf('/direct/t/') === 0) return 'thread';
    if (p.indexOf('/direct') === 0) return 'inbox';
    if (p.indexOf('/stories/') === 0) return 'stories';
    if (p.indexOf('/accounts/activity') === 0) return 'activity';
    var m = p.match(CONTENT_RE);
    if (m) return /\/comments\/?$/.test(p) ? 'comments' : (m[2] === 'p' ? 'post' : 'reel');
    var seg = p.split('/')[1] || '';
    return seg === 'accounts' ? 'accounts:' + (p.split('/')[2] || '') : 'profile:' + seg;
  }
  function dark(k) { return k === 'stories' || k === 'reel'; }

  var el = null, shownAt = 0, lastMut = 0, lastScan = 0, maxMs = 0, timer = null, fadeTimer = null;

  function ensure(root) {
    if (el && el.isConnected) return el;
    el = document.getElementById('igw-loader');
    if (!el) {
      el = document.createElement('div');
      el.id = 'igw-loader';
      el.innerHTML = '<div class="igw-dots"><i></i><i></i><i></i></div>';
      (root || document.documentElement).appendChild(el);
    }
    return el;
  }

  function show(full) {
    var root = document.documentElement;
    if (!root) return;
    ensure(root);
    clearTimeout(fadeTimer);
    el.className = 'igw-on' + (dark(kind(location.pathname)) ? ' igw-dark' : '');
    shownAt = lastMut = Date.now();
    maxMs = full ? MAX_LOAD_MS : MAX_NAV_MS;
    clearTimeout(timer);
    timer = setTimeout(check, 50);
  }

  function hide() {
    clearTimeout(timer);
    if (!el || el.className.indexOf('igw-on') < 0) return;
    el.className = el.className.replace('igw-on', 'igw-fade');
    fadeTimer = setTimeout(function () { if (el) el.className = ''; }, 260);
  }

  function check() {
    var now = Date.now(), t = now - shownAt;
    var content = document.body && document.body.querySelector(CONTENT_SEL);
    // Calma: 250 ms sin cambios. O, en pantallas que nunca se quedan quietas (vídeo, historias),
    // basta con que nuestros módulos hayan pasado al menos una vez desde que se tapó (lastScan).
    var ready = content && t >= MIN_MS &&
                (now - lastMut >= QUIET_MS || (t >= BUSY_MS && lastScan > shownAt));
    if (ready || t >= maxMs) { igw.log('loader: fuera tras ' + t + ' ms' + (ready ? '' : ' (tope)')); hide(); return; }
    timer = setTimeout(check, 50);
  }

  // Cualquier cambio en el DOM reinicia la cuenta de "calma"
  new MutationObserver(function () { lastMut = Date.now(); })
    .observe(document, { childList: true, subtree: true });
  // Pasada del observer común (00-core): en esa misma pasada actúan todos los módulos (nav, cabecera...)
  igw.observe(function () { lastScan = Date.now(); });

  // 1) Carga completa del documento: tapa desde el primer momento
  whenRoot(function () { show(true); });

  // 2) Cambios de ruta de la SPA (pushState/replaceState/popstate, vía 00-core)
  var prevKind = kind(location.pathname);
  igw.onRoute(function () {
    var k = kind(location.pathname);
    if (k === prevKind) return;
    prevKind = k;
    show(false);
  });

  // Vuelta desde la caché del navegador (atrás/adelante): la página ya está montada
  window.addEventListener('pageshow', function (e) { if (e.persisted) hide(); });
})();
