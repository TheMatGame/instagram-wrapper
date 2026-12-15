/*
 * Mejoras 2a: Inicio sin la cabecera de Instagram (logo, "+" y corazón). El corazón pasa a la
 * barra nativa (pestaña Notificaciones) y el feed ocupa también el hueco de la cabecera.
 *
 * Detección de la cabecera (misma técnica que la Etapa 2.1, ya probada): se parte de los
 * elementos que solo están en ella (enlace o icono de Notificaciones, logo de Instagram) y se
 * sube hasta el ancestro pegado arriba (fixed/sticky) o, si no hay, hasta la franja que ocupa
 * todo el ancho y mide como una cabecera (40-90 px). Se marca con data-igw-hide-home y el CSS
 * (50-home-header.css) solo la oculta cuando la ruta es "/". También se ocultan los huecos que
 * Instagram reserva para ella (igw.hideSpacers), para que el feed suba hasta arriba.
 *
 * Caché: clases + guardia :has(), en la clave "homeHeaderSelector" (25-topbar.js borra en cada
 * carga la antigua "topSelector", por eso se usa otra).
 */
(function () {
  var KEY = 'homeHeaderSelector';
  var ACTIVITY_LINKS = ['a[href="/accounts/activity/"]', 'a[href^="/notifications"]'];
  var ANCHORS = ACTIVITY_LINKS.concat([
    'svg[aria-label="Notificaciones"]',
    'svg[aria-label="Notifications"]',
    'svg[aria-label="Instagram"]'
  ]);
  var GUARD = ':has(' + ANCHORS.join(',') + ')';

  function applyCachedRule(sel) {
    if (!sel) return;
    igw.addCss('home-header-cache', 'html[data-igw-path="/"] ' + sel + GUARD + '{display:none!important}');
  }
  applyCachedRule(igw.cache.get(KEY));

  function selectorFor(el) {
    var cls = Array.prototype.filter.call(el.classList, function (c) { return /^[A-Za-z_][\w-]*$/.test(c); });
    return cls.length ? el.tagName.toLowerCase() + '.' + cls.join('.') : null;
  }

  function findHeader() {
    var start = document.querySelector(ANCHORS.join(','));
    if (!start) return null;
    var best = null;
    for (var el = start.parentElement, d = 0; el && el !== document.body && d < 14; el = el.parentElement, d++) {
      var cs = getComputedStyle(el);
      var r = el.getBoundingClientRect();
      if ((cs.position === 'fixed' || cs.position === 'sticky') && r.top <= 1) return el;
      if (r.top <= 1 && r.width >= window.innerWidth * 0.9 && r.height >= 40 && r.height <= 90) best = el;
      if (r.height > 120) break; // ya estamos en el contenedor de la página (cabecera + historias...)
    }
    return best;
  }

  function scan() {
    if (location.pathname !== '/') return; // solo se detecta en Inicio
    var header = findHeader();
    if (!header || header.hasAttribute('data-igw-hide-home')) return;
    igw.hideSpacers(header, 'home-spacer', 'data-igw-hide-home'); // medir antes de ocultar
    header.setAttribute('data-igw-hide-home', 'header');
    var sel = selectorFor(header);
    if (sel && sel !== igw.cache.get(KEY)) {
      igw.cache.set(KEY, sel);
      applyCachedRule(sel);
      igw.log('home: nuevo selector de cabecera ' + sel);
    }
  }
  igw.observe(scan);
  igw.onRoute(function () { setTimeout(scan, 0); });

  // --- Pestaña Notificaciones (corazón) de la barra nativa ---
  // Se pulsa el enlace real de Instagram (en Inicio está en la cabecera oculta) para que lo
  // gestione su router sin recargar. Si no está en esta pantalla, se carga /accounts/activity/,
  // que es la ruta de actividad de Instagram web ("accounts" es una ruta reservada, no un perfil).
  var ACTIVITY_URL = '/accounts/activity/';
  var go = igw.go;
  igw.go = function (target) {
    if (target !== 'activity') return go(target);
    if (location.pathname === ACTIVITY_URL) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var a = document.querySelector(ACTIVITY_LINKS.join(','));
    if (a) a.click(); else location.href = ACTIVITY_URL;
  };
})();
