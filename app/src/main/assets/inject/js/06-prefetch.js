/*
 * Precarga del feed: Instagram pide más publicaciones cuando un elemento "centinela" al final
 * del feed entra en pantalla, detectado con IntersectionObserver. Como este script se ejecuta
 * antes que el de Instagram, sustituimos IntersectionObserver por una versión que, en el feed
 * de Inicio, amplía el margen inferior de detección a ~3 pantallas. Así la siguiente tanda se
 * pide mucho antes de llegar al final y no se ve la carga.
 *
 * Solo se toca a los observadores "de proximidad" (umbral 0, sin contenedor propio): los que
 * Instagram usa para reproducir vídeos o contar visualizaciones usan umbrales > 0 y no se
 * modifican, para que no se reproduzcan vídeos fuera de pantalla.
 */
(function () {
  var Native = window.IntersectionObserver;
  if (!Native) return;
  var EXTRA = Math.round(window.innerHeight * 3) || 2400; // px por debajo de la pantalla

  function isProximity(opts) {
    if (!opts) return true;
    if (opts.root) return false;
    var t = opts.threshold;
    if (t === undefined) return true;
    if (Array.isArray(t)) return t.length === 1 && t[0] === 0;
    return t === 0;
  }

  function widen(margin) {
    // rootMargin CSS: "top right bottom left" (1-4 valores). Solo se amplía el inferior.
    var parts = String(margin || '0px').trim().split(/\s+/);
    while (parts.length < 4) parts.push(parts.length === 3 ? parts[1] : parts[0]);
    var bottom = parseFloat(parts[2]) || 0;
    if (/px$/.test(parts[2]) || bottom === 0) parts[2] = Math.max(bottom, EXTRA) + 'px';
    return parts.join(' ');
  }

  function Patched(callback, opts) {
    if (location.pathname === '/' && isProximity(opts)) {
      var o = {};
      for (var k in opts) o[k] = opts[k];
      o.rootMargin = widen(opts && opts.rootMargin);
      return new Native(callback, o);
    }
    return new Native(callback, opts);
  }
  Patched.prototype = Native.prototype;
  window.IntersectionObserver = Patched;
})();
