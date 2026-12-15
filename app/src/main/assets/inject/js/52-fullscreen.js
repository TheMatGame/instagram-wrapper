/*
 * Mejoras 2b: reels e historias a pantalla completa.
 *
 * La barra nativa se oculta desde Kotlin (MainActivity.isImmersiveContent) y 30-floating.js no
 * añade el hueco final en estas rutas. Aquí se cubre lo que queda en la web: Instagram puede
 * dimensionar el visor como "pantalla menos su barra inferior". Como esa barra está oculta
 * (Etapa 2), quedaría una franja vacía abajo.
 *
 * Detección (sin clases): el vídeo o la imagen grande que cruza el centro de la pantalla y, subiendo por sus
 * ancestros, los que son altos (>= 50 % de la pantalla) pero terminan entre 8 y 120 px antes del
 * borde inferior. A esos se les alarga la altura hasta el borde (estilo en línea, marcado con
 * data-igw-fill para deshacerlo). Al salir de la ruta se restaura todo.
 */
(function () {
  var REEL_RE = /^(\/[^\/]+)?\/(reel|reels)\/[^\/]+\/?$/;

  function immersive(p) { return p.indexOf('/stories/') === 0 || REEL_RE.test(p); }

  function bigMedia() {
    var vs = document.querySelectorAll('video, img'); // historias de foto: img
    var h = window.innerHeight;
    for (var i = 0; i < vs.length; i++) {
      var r = vs[i].getBoundingClientRect();
      if (r.height >= h * 0.5 && r.top < h / 2 && r.bottom > h / 2) return vs[i];
    }
    return null;
  }

  function restore() {
    var els = document.querySelectorAll('[data-igw-fill]');
    for (var i = 0; i < els.length; i++) {
      els[i].style.removeProperty('height');
      els[i].removeAttribute('data-igw-fill');
    }
  }

  function fill() {
    if (!immersive(location.pathname)) { restore(); return; }
    var v = bigMedia(); // el propio vídeo/imagen no se estira (se deformaría): solo sus contenedores
    if (!v) return;
    var h = window.innerHeight;
    for (var el = v.parentElement; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      var r = el.getBoundingClientRect();
      var gap = h - r.bottom;
      if (gap < 8) break;                       // este ya llega abajo: sus hijos también se ajustan
      if (gap <= 120 && r.height >= h * 0.5) {
        el.style.setProperty('height', Math.round(r.height + gap) + 'px', 'important');
        el.setAttribute('data-igw-fill', '');
      }
    }
  }

  igw.observe(fill);
  igw.onRoute(function () { setTimeout(fill, 0); });
  window.addEventListener('resize', function () { restore(); fill(); });
})();
