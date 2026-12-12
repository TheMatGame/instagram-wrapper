/*
 * Etapa 3 (Opción A): el feed de Inicio es siempre "Siguiendo" (/?variant=following).
 * Va antes que el resto de módulos (05-) para redirigir lo antes posible.
 *
 * 1) Al cargar el documento: si la ruta es "/" sin variant=following, se reemplaza la URL
 *    antes de que Instagram descargue el feed "Para ti" (location.replace, sin dejar historial).
 * 2) Navegación interna de la SPA (logo, botones de Instagram que lleven a "/"): se corrige igual.
 */
(function () {
  var FOLLOWING = '/?variant=following';

  function isForYouFeed() {
    return location.pathname === '/' && !/[?&]variant=following\b/.test(location.search);
  }

  igw.feedUrl = FOLLOWING;

  if (isForYouFeed()) {
    location.replace(FOLLOWING);
    return;
  }

  igw.onRoute(function () {
    if (!isForYouFeed()) return;
    var a = document.querySelector('a[href="' + FOLLOWING + '"]');
    if (a) a.click(); else location.replace(FOLLOWING);
  });
})();
