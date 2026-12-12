# Etapa 5: Ver reels y posts sueltos sin poder encadenar

**Objetivo:** poder abrir un reel o una publicación concreta (enviada por un amigo, o tocada en Buscar),
pero sin poder deslizar al siguiente. Para ver otro contenido hay que volver atrás y elegirlo.

## Decisiones (acordadas con Marc el 11/12/2026)

- **Sin indicador de "Fin"** al final del contenido: si te envían un reel, entras, lo ves y ya está.
- **Pestaña Reels (`/reels/` sin contenido concreto) redirigida al feed de Inicio.** No está en nuestra
  barra, pero se puede llegar desde algún enlace o botón de Instagram.
- **Desde Buscar** solo se ve la miniatura tocada. No se puede bajar a ver otros.
- Los **toques siguen funcionando** en el contenido: pausa, like, comentarios, compartir, perfil del autor.
  Solo se bloquea el desplazamiento al siguiente.

## Qué se creó

| Archivo | Para qué |
|---|---|
| `assets/inject/js/40-lock.js` | Toda la lógica de esta etapa |
| `assets/inject/css/40-lock.css` | Estilo del contenedor bloqueado (`[data-igw-lock]`) |
| `MainActivity.kt`, `NativeBridge.kt` (5.1) | Bloqueo nativo del gesto vertical, activado desde JS con el mensaje `lock` |

## Lógica

### 1. Qué rutas se consideran "contenido"

```js
var CONTENT_RE = /^(\/[^\/]+)?\/(p|reel|reels)\/[^\/]+\/?$/;
```

Cubre `/p/<id>/`, `/reel/<id>/`, `/reels/<id>/` y las variantes con el usuario delante
(`/<usuario>/p/<id>/`, que Instagram usa a veces). No coincide con `/reels/` (pestaña) ni con
`/reels/audio/…` (páginas de audio).

### 2. Cuál es el contenido principal

El que ocupa **el centro de la pantalla** al abrir la ruta: `document.elementFromPoint` en el centro y
`closest('article')`. Si no hay `article` (el visor de reels no siempre lo usa), el `video` cuyo rectángulo
cubre el centro. Se fija **una vez por ruta**, así aunque Instagram cargue más cosas, el principal no cambia.

**Por qué el del centro y no el primero:** al abrir desde Buscar, la web puede montar una lista de contenidos
y desplazarla hasta el que tocaste. El primero de la lista no sería el tuyo.

En el visor de reels, el "contenido" que se conserva es el **hijo del contenedor de reels** que incluye el
vídeo (vídeo + botones + texto). Si se usara solo el `<video>`, se ocultarían los botones del propio reel.

### 3. Ocultar todo lo demás

Desde el principal se sube por sus ancestros y, en cada nivel, se marcan con `data-igw-hide="lock-other"`:

- **Todos los hermanos que van después** ("Más publicaciones de…", sugeridos, siguientes reels).
- **Los hermanos de antes solo si son otro contenido** (`article` o `video`, o los contienen). Así no se
  tocan cabeceras ni barras.

Límites para no romper nada:
- No se sube hasta los hijos directos de `<body>`: ahí Instagram monta los paneles de comentarios y compartir.
- Nunca se ocultan elementos con `role="dialog"` ni los que los contienen.
- Dentro de `<main>`, también se oculta lo que va después del bloque que contiene al principal.

Se repite en cada mutación del DOM (observer con debounce) porque Instagram va cargando contenidos según los
pide, y cada nuevo también se oculta.

**Al salir de la ruta de contenido se deshace todo** (`release()`): Instagram puede mantener montada la
pantalla anterior (por ejemplo la cuadrícula de Buscar debajo del post) y no debe quedar nada oculto.

### 4. Bloquear el desplazamiento en el visor de reels

El visor de reels es un contenedor con **scroll vertical por pasos** (`scroll-snap-type: y`) y
`overflow-y: auto`. Se busca subiendo desde el principal y se marca con `data-igw-lock`:

```css
/* Etapa 5: contenedor de reels/posts bloqueado, sin scroll ni "salto" al siguiente. */
[data-igw-lock] {
  overflow-y: hidden !important;
  scroll-snap-type: none !important;
  overscroll-behavior: contain !important;
  touch-action: pan-x pinch-zoom !important;
}
```

`touch-action: pan-x pinch-zoom` le dice al navegador que en ese contenedor no hay desplazamiento vertical
táctil. Como refuerzo, un `touchmove` en fase de captura con `passive: false` anula los deslizamientos
verticales de más de 4 px dentro del contenedor. Los toques (sin movimiento) pasan, así que botones y pausa
funcionan. **Excepción:** dentro de un `[role="dialog"]` (comentarios, compartir) no se anula nada.

En los posts (`/p/`) no se bloquea el scroll de la página: como lo demás está oculto, la página termina en el
post y sus comentarios, y hace falta poder bajar para leerlos.

### 5. Red de seguridad

Si la ruta pasa de un contenido a **otro con distinto id** sin un toque del usuario en los últimos 1,5 s
(o un "atrás"), se hace `history.back()`. Cubre el caso de que Instagram avance solo o que algún gesto se cuele.
Se compara el **id** y no la ruta completa, porque Instagram a veces reescribe `/p/X/` como `/usuario/p/X/`
(es la misma publicación).

### 6. Pestaña Reels

`/reels/` hace `location.replace(igw.feedUrl)` (el feed de Siguiendo de la Etapa 3), tanto en carga directa
(al inicio del documento) como en navegación interna. Se usa `replace` para no dejar `/reels/` en el historial.

### Caché

Esta etapa no usa caché de selectores: todo se detecta por estructura (`article`, `video`, scroll-snap,
`role="dialog"`) en el momento, que es barato y no depende de las clases de Instagram.

## Iteración 5.1: bloqueo nativo del gesto (reels abiertos desde un DM)

**Problema detectado por Marc:** posts, Buscar y pestaña Reels funcionaban, pero al abrir un reel desde un DM
se podía seguir deslizando a más reels. Lo más probable es que ese visor no sea un contenedor con scroll
nativo (o que no cambie la URL a `/reel/…`): Instagram pasa de reel con **sus propios manejadores táctiles**,
así que ni `overflow: hidden` ni la red de seguridad por URL lo detienen.

**Solución: cortar el gesto antes de que llegue a la web, desde Android.**

1. `40-lock.js` decide si hay que bloquear (`wantLock()`) y se lo dice a Kotlin con
   `igwNative.postMessage({type:'lock', on:true|false})`. Se bloquea si:
   - la ruta es un reel (`/reel/<id>/`, `/reels/<id>/`), o
   - se detectó un contenedor de reels con scroll-snap, o
   - la ruta es `/direct/…` y hay un **vídeo grande** en pantalla (al menos el 60 % del alto y cruzando
     el centro). Así se detecta el visor de reels del DM aunque no cambie la URL.
   - **Excepción:** si hay un panel abierto encima (un `role="dialog"` visible **sin** vídeo grande, como
     comentarios o compartir), no se bloquea, para poder hacer scroll en él. El propio visor del DM puede ser
     un dialog, pero contiene el vídeo grande, así que no cuenta como panel.
   Se recalcula con cada mutación del DOM, cada cambio de ruta, cada `touchstart` y cada segundo.
2. `MainActivity.installVerticalLock` pone un `OnTouchListener` en la WebView. Con el bloqueo activo:
   - `ACTION_DOWN` pasa normal y se guarda el punto de inicio.
   - En el primer `ACTION_MOVE` en el que el dedo se ha movido más que el *touch slop* del sistema
     **y más en vertical que en horizontal**, se envía a la WebView un `ACTION_CANCEL` (la web recibe
     `touchcancel` y aborta su gesto) y se descarta el resto del gesto.
   - Los toques sin movimiento (pausa, like, botones) y los gestos horizontales pasan intactos.

```kotlin
if (dy > slop && dy > dx) {
    swallowingGesture = true
    val cancel = MotionEvent.obtain(e).apply { action = MotionEvent.ACTION_CANCEL }
    v.onTouchEvent(cancel)
    cancel.recycle()
}
```

**Por qué nativo:** da igual cómo implemente Instagram el paso de reel (scroll, transformaciones CSS, gestos
propios): si el gesto vertical nunca termina en la web, no puede avanzar. Y no depende de ningún selector.

**Diagnóstico:** en builds debug, Logcat (filtro `IgWrapper`) muestra `bloqueo vertical: true/false` y la consola
de `chrome://inspect` muestra `[igw] lock vertical: … en <ruta>`.

## Iteración 5.2: los paneles ya no desactivan el bloqueo

**Fallo detectado por Marc:** al tocar los **3 puntos** de un reel se abría un menú y, mientras estaba
abierto, se podía deslizar al siguiente reel.

**Causa:** en 5.1, cualquier panel abierto (un `role="dialog"` sin vídeo grande) **quitaba el bloqueo entero**
para poder hacer scroll en los comentarios. El menú de los 3 puntos también es un panel, así que el bloqueo
se apagaba y el gesto llegaba al visor de reels de debajo.

**Solución:** el bloqueo ya **nunca se apaga por un panel**. En su lugar, se permiten gestos solo en
**zonas concretas**:

1. `scrollAreas()` (JS) busca, dentro de los paneles abiertos, los elementos que **realmente tienen scroll**
   (`overflow-y: auto|scroll` y contenido más alto que la caja) y envía sus rectángulos en px CSS junto con
   `devicePixelRatio`: `{type:'lock', on:true, areas:[[l,t,r,b], …], dpr:2.75}`.
2. Kotlin (`NativeBridge.parseAreas`) los pasa a px de la vista (`css × dpr`, válido porque el zoom está desactivado).
3. En `ACTION_DOWN`, si el dedo empieza dentro de una de esas zonas, ese gesto se deja pasar entero. Si no,
   se aplica el bloqueo normal.

Resultado:
- Lista de comentarios: tiene scroll, así que es una zona permitida y se puede deslizar.
- Menú de los 3 puntos: es corto y no tiene scroll, así que no abre ninguna zona y el bloqueo sigue activo. Los toques en sus opciones funcionan.
- Fondo oscuro de pantalla completa de los paneles: no tiene scroll, así que no cuenta y no abre un hueco en el bloqueo.

## Código completo: `assets/inject/js/40-lock.js`

```js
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
```

## Pendiente de verificar en dispositivo

- Reel enviado por DM: se ve, se puede pausar, dar like y abrir comentarios, y no pasa al siguiente (5.1).
- Dentro de los comentarios de un reel sí se puede hacer scroll.
- Con el menú de los 3 puntos abierto no se puede pasar de reel (5.2).
- Miniatura en Buscar: solo se ve esa y no se puede bajar a otras. Al volver atrás, la cuadrícula está intacta.
- Post (`/p/`): no aparece "Más publicaciones de…" debajo.
- Un enlace o botón que lleve a la pestaña Reels termina en Inicio.
