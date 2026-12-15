/*
 * Barra flotante: marca las rutas donde la app oculta la barra (misma regla que
 * MainActivity.updateNavVisibility) para no añadir el hueco final de 30-floating.css.
 */
(function () {
  function noBar(p) {
    return p.indexOf('/stories/') === 0 || /^(\/[^\/]+)?\/(reel|reels)\/[^\/]+\/?$/.test(p) || // 2b
           p.indexOf('/direct/t/') === 0 || /\/comments\/$/.test(p) ||
           p.indexOf('/create/') === 0 ||
           (p.indexOf('/accounts/') === 0 && p.indexOf('/accounts/activity') !== 0);
  }
  function update() {
    var root = document.documentElement;
    if (!root) return;
    if (noBar(location.pathname)) root.setAttribute('data-igw-nopad', '');
    else root.removeAttribute('data-igw-nopad');
  }
  igw.onRoute(update);
  update();
})();
