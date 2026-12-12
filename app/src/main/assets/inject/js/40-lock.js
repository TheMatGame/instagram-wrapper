/*
 * Etapa 5: ver un reel o un post suelto (enviado por un amigo, abierto desde Buscar...)
 * sin poder encadenar el siguiente deslizando. Para ver otro hay que volver atrás y elegir.
 *
 * Rutas de contenido: /p/<id>/, /reel/<id>/, /reels/<id>/ (también con /<usuario>/ delante).
 * La pestaña Reels sin contenido concreto (/reels/) se redirige al feed de Inicio.
 *
 * En una ruta de contenido:
 *  1) Elemento principal: el contenido (article, o hijo del contenedor de reels) que ocupa el
 *     centro de la pantalla al abrir. Se fija una vez por ruta.
 *  2) Se ocultan todos los contenidos que vienen DESPUÉS de él (y los de antes que sean otros
 *     contenidos: article/video). Lo que no es contenido (cabecera, etc.) no se toca.
 *  3) Si está dentro de un contenedor de reels (scroll-snap vertical), ese contenedor se bloquea
 *     (overflow hidden) y se anula el gesto de deslizar en vertical, salvo dentro de paneles
 *     (comentarios, compartir: role="dialog").
 *  4) Red de seguridad: si la URL pasa de un contenido a otro sin que hayas tocado nada, se vuelve atrás.
 */
(function () {
  var CONTENT_RE = /^(\/[^\/]+)?\/(p|reel|reels)\/[^\/]+\/?$/;
  var ITEM_SEL = 'article, video';

  // Pestaña Reels: fuera
  if (location.pathname === '/reels/') { location.replace(igw.feedUrl || '/'); return; }

  var state = null; // { path, main, container }

  function isContent(path) { return CONTENT_RE.test(path); }
  function contentId(path) { var m = path.match(/\/(?:p|reel|reels)\/([^\/]+)/); return m ? m[1] : null; }

  function isSnapContainer(el) {
    var cs = getComputedStyle(el);
    return /y|block|both/.test(cs.scrollSnapType || '') &&
           /(auto|scroll)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 10;
  }

  function findMain() {
    // Contenido que está en el centro de la pantalla
    var x = window.innerWidth / 2, y = window.innerHeight / 2;
    var hit = document.elementFromPoint(x, y);
    var item = hit && hit.closest('article');
    if (item) return item;
    var items = document.querySelectorAll(ITEM_SEL);
    for (var i = 0; i < items.length; i++) {
      var r = items[i].getBoundingClientRect();
      if (r.height && r.top <= y && r.bottom >= y) return items[i].closest('article') || items[i];
    }
    return document.querySelector('article') || document.querySelector('video');
  }

  function hideOthers(main) {
    var main$ = document.querySelector('main') || document.body;
    // No se sube hasta los hijos directos de <body>: ahí Instagram monta los paneles
    // (comentarios, compartir) y no se deben tocar.
    for (var el = main; el && el !== main$ && el.parentElement && el.parentElement !== document.body;
         el = el.parentElement) {
      var sib = el.parentElement ? el.parentElement.children : [];
      var after = false;
      for (var i = 0; i < sib.length; i++) {
        var s = sib[i];
        if (s === el) { after = true; continue; }
        if (s.hasAttribute('data-igw-hide')) continue;
        if (s.matches('[role="dialog"]') || s.querySelector('[role="dialog"]')) continue;
        // Después del principal: todo fuera (más publicaciones, sugeridos...).
        // Antes: solo si es otro contenido (no tocar cabeceras).
        if (after || s.matches(ITEM_SEL) || s.querySelector(ITEM_SEL)) {
          s.setAttribute('data-igw-hide', 'lock-other');
        }
      }
    }
    // Dentro de <main>, lo que va después del bloque que contiene al principal
    if (main$ !== document.body) {
      var top = main;
      while (top && top.parentElement !== main$) top = top.parentElement;
      for (var n = top && top.nextElementSibling; n; n = n.nextElementSibling) {
        if (!n.hasAttribute('data-igw-hide')) n.setAttribute('data-igw-hide', 'lock-other');
      }
    }
  }

  function lockContainer(main) {
    for (var el = main.parentElement; el && el !== document.documentElement; el = el.parentElement) {
      if (isSnapContainer(el)) {
        el.setAttribute('data-igw-lock', '');
        el.scrollTop = el.scrollTop; // congela la posición actual
        return el;
      }
    }
    return null;
  }

  // Al salir del contenido se deshace todo: Instagram puede reutilizar esos nodos
  // (p. ej. la cuadrícula de Buscar sigue montada debajo del post).
  function release() {
    var els = document.querySelectorAll('[data-igw-hide="lock-other"], [data-igw-lock]');
    for (var i = 0; i < els.length; i++) {
      if (els[i].getAttribute('data-igw-hide') === 'lock-other') els[i].removeAttribute('data-igw-hide');
      els[i].removeAttribute('data-igw-lock');
    }
  }

  function apply() {
    var path = location.pathname;
    if (!isContent(path)) { if (state) release(); state = null; return; }
    if (!state || state.path !== path) { release(); state = { path: path, main: null, container: null }; }
    if (!state.main || !state.main.isConnected) {
      var m = findMain();
      if (!m) return;          // aún no ha cargado: el observer volverá a llamar
      state.container = lockContainer(m);
      // En el visor de reels, el "contenido" es el hijo del contenedor que incluye el vídeo
      // (vídeo + botones + texto). Si no, ocultaríamos los botones del propio reel.
      if (state.container) {
        while (m.parentElement && m.parentElement !== state.container) m = m.parentElement;
      }
      state.main = m;
      igw.log('lock: principal fijado en ' + path);
    }
    hideOthers(state.main);    // en cada mutación: Instagram va cargando más contenidos
  }

  // Gesto de deslizar en vertical dentro de un contenedor de reels bloqueado
  var startY = 0;
  document.addEventListener('touchstart', function (e) {
    startY = e.touches[0] ? e.touches[0].clientY : 0;
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', function (e) {
    if (!state || !state.container) return;
    var t = e.target;
    if (t.closest && t.closest('[role="dialog"]')) return; // comentarios, compartir...
    if (!state.container.contains(t)) return;
    var dy = e.touches[0] ? Math.abs(e.touches[0].clientY - startY) : 0;
    if (dy > 4) e.preventDefault();
  }, { capture: true, passive: false });
  document.addEventListener('wheel', function (e) {
    if (state && state.container && state.container.contains(e.target)) e.preventDefault();
  }, { capture: true, passive: false });

  // Red de seguridad: cambio de contenido sin un toque del usuario
  var lastTap = 0;
  document.addEventListener('click', function () { lastTap = Date.now(); }, true);
  window.addEventListener('popstate', function () { lastTap = Date.now(); }, true);
  var prevPath = location.pathname;
  igw.onRoute(function () {
    var p = location.pathname;
    // Solo cuenta si cambia el id del contenido (no /p/X/ -> /usuario/p/X/, que es la misma publicación)
    var jumped = isContent(prevPath) && isContent(p) && contentId(p) !== contentId(prevPath) &&
                 Date.now() - lastTap > 1500;
    prevPath = p;
    if (jumped) {
      igw.log('lock: salto automático de contenido, volviendo atrás');
      history.back();
      return;
    }
    if (p === '/reels/') { location.replace(igw.feedUrl || '/'); return; }
    setTimeout(apply, 0);
  });
  igw.observe(apply);

  // --- Bloqueo nativo del gesto vertical (MainActivity.installVerticalLock) ---
  // Hace falta porque el visor de reels que se abre desde un DM no siempre es un contenedor con
  // scroll nativo: Instagram puede pasar de reel con sus propios manejadores táctiles. Desde Android
  // se cancela cualquier gesto vertical antes de que llegue a la web.
  var REEL_RE = /\/(reel|reels)\/[^\/]+\/?$/;

  function bigVideo(scope) {
    var vs = (scope || document).querySelectorAll('video');
    var h = window.innerHeight;
    for (var i = 0; i < vs.length; i++) {
      var r = vs[i].getBoundingClientRect();
      if (r.height >= h * 0.6 && r.top < h / 2 && r.bottom > h / 2) return true;
    }
    return false;
  }

  // Zonas donde SÍ se permite deslizar aunque haya bloqueo: las listas con scroll propio dentro de
  // paneles abiertos encima (comentarios, compartir...). Un panel es un dialog visible SIN vídeo
  // grande (el visor de reels del DM también puede ser un dialog, pero ese contiene el vídeo).
  // Solo cuentan los elementos con scroll real: un menú corto (los 3 puntos) no abre ninguna zona,
  // y el fondo oscuro de pantalla completa que suelen llevar los paneles tampoco.
  function scrollAreas() {
    var out = [];
    var ds = document.querySelectorAll('[role="dialog"]');
    for (var i = 0; i < ds.length; i++) {
      var d = ds[i];
      if (!d.getBoundingClientRect().height || bigVideo(d)) continue;
      var els = d.querySelectorAll('*');
      for (var j = 0; j < els.length; j++) {
        var el = els[j];
        if (el.scrollHeight <= el.clientHeight + 4) continue;
        if (!/(auto|scroll)/.test(getComputedStyle(el).overflowY)) continue;
        var r = el.getBoundingClientRect();
        if (r.height > 0) out.push([Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]);
      }
    }
    return out;
  }

  function wantLock() {
    var p = location.pathname;
    if (isContent(p) && REEL_RE.test(p)) return true;
    if (state && state.container) return true;
    if (p.indexOf('/direct/') === 0 && bigVideo()) return true; // reel abierto desde un DM
    return false;
  }

  var lastSent = null;
  function updateLock() {
    var on = wantLock();
    var msg = JSON.stringify({ type: 'lock', on: on, areas: on ? scrollAreas() : [],
                               dpr: window.devicePixelRatio || 1 });
    if (msg === lastSent) return;
    lastSent = msg;
    try { if (window.igwNative) window.igwNative.postMessage(msg); } catch (e) {}
    igw.log('lock vertical: ' + msg + ' en ' + location.pathname);
  }
  igw.observe(updateLock);
  igw.onRoute(function () { setTimeout(updateLock, 0); });
  document.addEventListener('touchstart', updateLock, { capture: true, passive: true });
  setInterval(updateLock, 1000); // el tamaño de un vídeo puede cambiar sin mutaciones del DOM
})();
