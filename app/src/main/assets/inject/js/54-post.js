/*
 * Mejoras 2c: en un post, reel o historia sueltos no hay nada más que ver (la Etapa 5 oculta lo que
 * venía después), pero al deslizar se veía la animación de estirar/rebotar al llegar al borde.
 *
 * El efecto lo pinta Android y se quita desde Kotlin (MainActivity.updateOverscroll). Aquí se marca
 * <html> con data-igw-noover en esas rutas y 54-post.css pone overscroll-behavior: none en la página
 * y en sus contenedores con scroll, para que el gesto tampoco se encadene ni rebote en la web.
 * No se bloquea el scroll en sí: si el post es más alto que la pantalla hay que poder bajar a ver
 * el texto, los botones o los comentarios, y los toques siguen funcionando igual.
 */
(function () {
  var CONTENT_RE = /^(\/[^\/]+)?\/(p|reel|reels)\/[^\/]+\/?$/; // como en 40-lock.js

  function update() {
    var root = document.documentElement;
    if (!root) return;
    var p = location.pathname;
    if (CONTENT_RE.test(p) || p.indexOf('/stories/') === 0) root.setAttribute('data-igw-noover', '');
    else root.removeAttribute('data-igw-noover');
  }
  igw.onRoute(update);
  update();
})();
