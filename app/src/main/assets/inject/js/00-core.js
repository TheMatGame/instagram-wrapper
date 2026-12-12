/*
 * Núcleo de inyección. Se ejecuta antes que los scripts de Instagram.
 * Expone window.__igw para los módulos de las etapas siguientes:
 *   __igw.onRoute(fn)          -> fn(path) en cada cambio de ruta de la SPA
 *   __igw.addCss(id, css)      -> añade/reemplaza un <style> propio
 *   __igw.cache.get/set(k, v)  -> caché local de reglas que ya funcionaron (localStorage)
 *   __igw.observe(fn)          -> MutationObserver único, con debounce
 */
var igw = window.__igw = window.__igw || {};
igw.loaded = true;
igw.config = IGW_CONFIG;

function log(msg) {
  if (!IGW_CONFIG.debug) return;
  try { console.log('[igw] ' + msg); } catch (e) {}
}
igw.log = log;

// --- CSS lo antes posible (puede que aún no exista <head>) ---
function whenRoot(cb) {
  if (document.documentElement) return cb(document.documentElement);
  var mo = new MutationObserver(function () {
    if (document.documentElement) { mo.disconnect(); cb(document.documentElement); }
  });
  mo.observe(document, { childList: true });
}

igw.addCss = function (id, css) {
  whenRoot(function (rootEl) {
    var el = document.getElementById('igw-css-' + id);
    if (!el) {
      el = document.createElement('style');
      el.id = 'igw-css-' + id;
      (document.head || rootEl).appendChild(el);
    }
    el.textContent = css;
  });
};
igw.addCss('base', IGW_CSS);

// --- Rutas de la SPA ---
var routeListeners = [];
var lastPath = null;
igw.path = function () { return location.pathname + location.search; };
igw.onRoute = function (fn) { routeListeners.push(fn); if (lastPath) fn(lastPath); };

function emitRoute() {
  var p = igw.path();
  if (p === lastPath) return;
  lastPath = p;
  if (document.documentElement) document.documentElement.setAttribute('data-igw-path', location.pathname);
  routeListeners.forEach(function (fn) { try { fn(p); } catch (e) { log(e); } });
  try {
    if (window.igwNative) window.igwNative.postMessage(JSON.stringify({ type: 'route', path: p }));
  } catch (e) {}
}
['pushState', 'replaceState'].forEach(function (name) {
  var orig = history[name];
  history[name] = function () {
    var r = orig.apply(this, arguments);
    emitRoute();
    return r;
  };
});
window.addEventListener('popstate', emitRoute);
whenRoot(emitRoute);

// --- Caché local de reglas con fallback ---
var CACHE_KEY = 'igw.rules.v1';
igw.cache = {
  _read: function () {
    try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch (e) { return {}; }
  },
  get: function (k) { return this._read()[k]; },
  set: function (k, v) {
    var all = this._read(); all[k] = v;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(all)); } catch (e) {}
  },
  clear: function () { try { localStorage.removeItem(CACHE_KEY); } catch (e) {} }
};

// --- Observador único con debounce (para lo que no resuelva el CSS) ---
var observers = [];
var pending = false;
var domObserver = null;
igw.observe = function (fn) {
  observers.push(fn);
  if (domObserver) return;
  domObserver = new MutationObserver(function () {
    if (pending) return;
    pending = true;
    setTimeout(function () {
      pending = false;
      observers.forEach(function (f) { try { f(); } catch (e) { log(e); } });
    }, 150);
  });
  whenRoot(function (rootEl) { domObserver.observe(rootEl, { childList: true, subtree: true }); });
};

// --- Huecos vacíos que Instagram reserva para sus barras fijas ---
igw.hideSpacers = function (bar, mark, attr) {
  attr = attr || 'data-igw-hide';
  // Instagram deja un hueco del alto de la barra para que el contenido no quede tapado.
  // Si la barra ya estaba oculta por la regla cacheada mide 0: usamos el rango típico.
  var h = bar.getBoundingClientRect().height;
  var sibs = bar.parentElement ? bar.parentElement.children : [];
  for (var i = 0; i < sibs.length; i++) {
    var s = sibs[i];
    if (s === bar || s.hasAttribute(attr)) continue;
    var r = s.getBoundingClientRect();
    var sameHeight = h ? Math.abs(r.height - h) < 2 : (r.height >= 40 && r.height <= 72);
    if (sameHeight && !s.textContent.trim() && !s.querySelector('img,video,a')) {
      s.setAttribute(attr, mark);
    }
  }
};

log('core listo v' + IGW_CONFIG.version);
