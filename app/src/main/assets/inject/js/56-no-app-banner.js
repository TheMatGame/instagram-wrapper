/*
 * Mejoras 2d: no mostrar nunca los avisos de "instala / abre la app" de Instagram web (aparecían al
 * entrar en Buscar, pero se aplica en todas las pantallas).
 *
 * Detección (sin clases, en cualquier idioma previsto):
 *  - Enlaces a las tiendas o a la app: play.google.com, apps.apple.com, itunes.apple.com, intent:,
 *    instagram:// (la app nunca los abre: UrlPolicy los bloquea o los manda fuera).
 *  - Botones o enlaces cortos con textos tipo "Abrir app", "Usar la app", "Obtener la app",
 *    "Open app", "Get the app"...
 * Qué se hace con cada uno:
 *  - Dentro de un panel (role="dialog"): se pulsa su botón de descartar ("Ahora no", "Not now",
 *    "Cerrar", "Seguir en el navegador"...). Si no tiene, se oculta el panel entero.
 *  - Fuera de un panel (banner): se oculta la franja que lo contiene (fija arriba/abajo, o de ancho
 *    completo y poco alta) y sus huecos. Nunca una que contenga un buscador, publicaciones o la barra
 *    de navegación: en ese caso se oculta solo el botón.
 */
(function () {
  var STORE = 'a[href*="play.google.com"], a[href*="apps.apple.com"], a[href*="itunes.apple.com"],' +
              'a[href^="intent:"], a[href^="instagram:"]';
  var CLICKABLE = 'a, button, [role="button"], [role="link"]';
  var APP_RE = /^(abrir|usar|obtener|descargar|instalar|ver en)( la)? app(licaci[oó]n)?\b|^(open|use|get|download|install|switch to)( the)?( instagram)? app\b|^(abrir|open) instagram$/i;
  var DISMISS_RE = /^(ahora no|no,? gracias|not now|no,? thanks|cerrar|close|descartar|dismiss|(seguir|continuar|quedarse) en (el )?(navegador|web)|(continue|stay) (in|on) (the )?(browser|web)|usar (la )?(versi[oó]n )?web|use (the )?web)$/i;
  var KEEP = 'input, textarea, [role="search"], form, article, video, a[href="/explore/"], a[href^="/direct/"]';

  function label(el) {
    return ((el.getAttribute && el.getAttribute('aria-label')) || el.textContent || '').trim();
  }

  function hits() {
    var out = Array.prototype.slice.call(document.querySelectorAll(STORE));
    var cs = document.querySelectorAll(CLICKABLE);
    for (var i = 0; i < cs.length; i++) {
      var t = label(cs[i]);
      if (t && t.length <= 40 && APP_RE.test(t)) out.push(cs[i]);
    }
    return out;
  }

  function hide(el, why) {
    if (el.hasAttribute('data-igw-hide')) return;
    el.setAttribute('data-igw-hide', 'app-banner');
    igw.log('app-banner: oculto (' + why + ')');
  }

  function dismissDialog(dialog) {
    if (dialog.hasAttribute('data-igw-app-dialog')) return;
    dialog.setAttribute('data-igw-app-dialog', '');
    var cs = dialog.querySelectorAll(CLICKABLE + ', [aria-label]');
    for (var i = 0; i < cs.length; i++) {
      if (DISMISS_RE.test(label(cs[i]))) {
        (cs[i].closest(CLICKABLE) || cs[i]).click();
        igw.log('app-banner: panel descartado');
        return;
      }
    }
    // Sin botón de descartar: fuera el panel. Si su raíz bajo <body> solo es el panel (con su fondo
    // oscuro), se oculta la raíz; si es el contenedor de toda la app (tiene <main>, la barra...), solo el panel.
    var top = dialog;
    while (top.parentElement && top.parentElement !== document.body) top = top.parentElement;
    var whole = top !== dialog && !top.querySelector('main, article, a[href="/explore/"]');
    hide(whole ? top : dialog, 'panel');
    if (document.body.style.overflow === 'hidden') document.body.style.overflow = ''; // devolver el scroll
  }

  function bannerFor(el) {
    var vw = window.innerWidth, best = null;
    for (var a = el.parentElement, d = 0; a && a !== document.body && d < 10; a = a.parentElement, d++) {
      if (a.querySelector(KEEP)) break;           // ya incluye contenido o controles que hay que conservar
      var r = a.getBoundingClientRect();
      if (r.height > 160) break;
      var pos = getComputedStyle(a).position;
      if (pos === 'fixed' || pos === 'sticky') return a;
      if (r.width >= vw * 0.9 && r.height > 0) best = a;
    }
    return best;
  }

  function scan() {
    var hs = hits();
    for (var i = 0; i < hs.length; i++) {
      var el = hs[i];
      if (el.closest('[data-igw-hide]')) continue;
      var dialog = el.closest('[role="dialog"]');
      if (dialog) { dismissDialog(dialog); continue; }
      var banner = bannerFor(el);
      if (banner) {
        igw.hideSpacers(banner, 'app-banner-spacer'); // medir antes de ocultar
        hide(banner, 'banner');
      } else {
        hide(el.closest(CLICKABLE) || el, 'botón');
      }
    }
  }

  igw.observe(scan);
  igw.onRoute(function () { setTimeout(scan, 0); });
})();
