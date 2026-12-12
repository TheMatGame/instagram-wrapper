# Etapa 2: Barra propia y ocultación de la barra original

**Objetivo:** sustituir la barra inferior de Instagram web por una barra nativa con solo los accesos de
uso intencional, sin huecos ni cortes, y conectada a las rutas.

## Qué se creó o cambió

| Archivo | Cambio |
|---|---|
| `NavBar.kt` (nuevo) | Barra inferior nativa con 4 pestañas |
| `MainActivity.kt` | Layout WebView + barra; selección de pestaña según la ruta; navegación al pulsar |
| `NativeBridge.kt` | Nuevo mensaje `profile` (el JS informa de la ruta del perfil del usuario) |
| `assets/inject/css/10-hide.css` (nuevo) | Regla global `[data-igw-hide] { display:none !important }` |
| `assets/inject/js/20-nav.js` (nuevo) | Detecta y oculta la barra original, detecta el perfil, navegación `__igw.go` |
| `res/drawable/ic_nav_*.xml` | Iconos (Material) de las pestañas |
| `res/values/colors.xml`, `values-night/colors.xml` | Colores claro/oscuro |
| `TopBar.kt`, `assets/inject/js/25-topbar.js` (2.1) | Barra superior propia en Inicio |
| `res/drawable/nav_pill_bg.xml`, `nav_item_bg.xml`, `ic_top_*.xml` (2.1) | Estilo píldora e iconos superiores |

## Decisiones

- **Accesos:** Inicio (`/`), Mensajes (`/direct/inbox/`), Buscar (`/explore/`) y Perfil (ver rediseño más abajo).
  **Fuera Reels y Crear**: Reels es el principal mecanismo de consumo compulsivo; Crear no es necesario
  para el uso previsto (se puede añadir si se quiere). Buscar se mantiene porque, con la Opción B
  elegida en la Etapa 3, en la Etapa 4 se vaciará la cuadrícula de Explorar dejando solo la búsqueda.
- **Barra nativa y no HTML inyectado:** es inmune a los cambios de Instagram, no compite con su CSS y
  ocupa su propio espacio debajo de la WebView, así que nunca tapa contenido.
- **Se esconde con el teclado abierto** (al escribir un DM), detectando el inset `ime`.
- **Colores** según modo claro/oscuro del sistema, igual que Instagram.

## Cómo se oculta la barra de Instagram

### El problema

Instagram usa clases CSS ofuscadas (`x1n2onr6 x1vjfegm …`) que cambian con sus despliegues, así que
un selector fijo por clase se rompe tarde o temprano. Tampoco hay un `id` ni un `role` estable.

### La heurística (no depende de clases)

La barra inferior es **el único sitio que contiene a la vez** un enlace a `/explore/` y otro a
`/reels/` o a `/direct/…`. Así que:

1. Se buscan todos los `a[href="/explore/"]`.
2. Desde cada uno se sube por los padres hasta encontrar el primero que también contiene
   `a[href="/reels/"]` o `a[href^="/direct/"]` (el contenedor de la barra).
3. Se sigue subiendo hasta el ancestro con `position: fixed` (la barra completa, pegada abajo).
   Si no hay ninguno, se usa el contenedor del paso 2.
4. Se marca con `data-igw-hide="nav"` y la regla global de `10-hide.css` la oculta.

Se ejecuta en cada cambio del DOM (con el observer con debounce) y en cada cambio de ruta, porque
Instagram puede volver a montar la barra al navegar.

### El hueco

Instagram reserva un espacio vacío del alto de la barra para que el contenido no quede tapado. Tras
ocultar la barra, ese espacio quedaría en blanco. Por eso, entre los **hermanos** de la barra se
buscan elementos vacíos (sin texto, imágenes, vídeos ni enlaces) con la misma altura que la barra
(o entre 40 y 72 px si la barra ya estaba oculta y mide 0) y también se marcan con `data-igw-hide`.

### Caché con fallback (sin parpadeo en siguientes aperturas)

La heurística necesita que la barra ya exista en el DOM, así que en la primera carga podría verse un
instante. Para evitarlo:

1. Cuando la heurística encuentra la barra, se guarda su selector de clases
   (`div.claseA.claseB…`) en `localStorage` (`igw.rules.v1` -> `navSelector`).
2. En la siguiente carga, **antes de que Instagram pinte**, se inyecta como CSS:
   ```css
   div.claseA.claseB:has(a[href="/explore/"]) { display: none !important }
   ```
   El `:has(a[href="/explore/"])` es una protección: aunque Instagram reutilice esas mismas clases en
   otro elemento, solo se oculta si contiene el enlace a Explorar.
3. La heurística se sigue ejecutando siempre. Si Instagram cambia las clases, encuentra la barra igual,
   la oculta y **actualiza la caché**. Es decir: la caché acelera, la heurística garantiza.

## Navegación sin recargar

Instagram es una SPA con su propio router. Si la app hiciera `loadUrl("/explore/")`, recargaría
la página entera (lento, y se pierde el estado). En cambio, `__igw.go(path)`:

1. Si ya estás en esa ruta, hace scroll arriba (comportamiento estándar al repetir pestaña).
2. Si existe en la página un `<a href="path">` (por ejemplo dentro de la barra original, aunque
   esté oculta), le hace `click()`. El router de Instagram lo gestiona como si lo hubieras pulsado.
3. Si no existe, navega con `location.href`.

Desde Kotlin:

```kotlin
webView.evaluateJavascript(
    "(function(){if(window.__igw&&__igw.go){__igw.go($target);return 'ok';}return 'no';})()"
) { result ->
    if (result != "\"ok\"") webView.loadUrl("https://www.instagram.com$path") // p. ej. en una página de Facebook
}
```

### Perfil

La URL del perfil es `/<tu_usuario>/` y la app no la conoce. Se detecta en la barra original: es el
enlace con forma `/^\/[A-Za-z0-9._]+\/$/` que contiene una imagen (tu foto) y que no es una ruta
reservada (`explore`, `reels`, `direct`, `accounts`, `p`, `reel`…). Se guarda en la caché
(`profilePath`) y se envía a Kotlin (`{type:'profile'}`) para marcar la pestaña como seleccionada.

### Pestaña seleccionada

Se decide en Kotlin con cada cambio de ruta (`doUpdateVisitedHistory`):
`/` -> Inicio, `/explore…` -> Buscar, `/direct…` -> Mensajes, ruta del perfil -> Perfil;
cualquier otra (un post, un perfil ajeno) -> ninguna.

## Código completo: `assets/inject/js/20-nav.js`

```js
/*
 * Etapa 2: ocultar la barra inferior original de Instagram y navegar desde la barra nativa.
 *
 * Detección (heurística, no depende de clases): el contenedor que tiene a la vez enlaces a
 * /explore/ y a /reels/ o /direct/, subiendo hasta el ancestro con position:fixed.
 * Caché: guardamos sus clases como selector y lo aplicamos por CSS en la siguiente carga,
 * antes de que pinte (sin parpadeo). El selector va protegido con :has(a[href="/explore/"]),
 * así que si Instagram reutiliza esas clases en otra cosa no la ocultamos por error.
 * Fallback: la heurística se vuelve a ejecutar siempre y actualiza la caché si cambia.
 */
(function () {
  var RESERVED = /^\/(explore|reels|direct|accounts|create|notifications|stories|p|reel|tv|about|legal|web|challenge)\//;
  var NAV_KEY = 'navSelector';
  var PROFILE_KEY = 'profilePath';
  var lastReported = null;

  function post(obj) {
    try { if (window.igwNative) window.igwNative.postMessage(JSON.stringify(obj)); } catch (e) {}
  }

  // 1) Regla cacheada, aplicada de inmediato
  function applyCachedRule(sel) {
    if (!sel) return;
    igw.addCss('nav-cache', sel + ':has(a[href="/explore/"]){display:none!important}');
  }
  applyCachedRule(igw.cache.get(NAV_KEY));

  function selectorFor(el) {
    var cls = Array.prototype.filter.call(el.classList, function (c) { return /^[A-Za-z_][\w-]*$/.test(c); });
    if (!cls.length) return null;
    return el.tagName.toLowerCase() + '.' + cls.join('.');
  }

  function findNav() {
    var links = document.querySelectorAll('a[href="/explore/"]');
    for (var i = 0; i < links.length; i++) {
      var el = links[i].parentElement, box = null;
      for (var depth = 0; el && el !== document.body && depth < 12; depth++, el = el.parentElement) {
        if (!box && el.querySelector('a[href="/reels/"], a[href^="/direct/"]')) box = el;
        if (box && getComputedStyle(el).position === 'fixed') return el;
      }
      if (box) return box;
    }
    return null;
  }

  function findProfileLink(nav) {
    var scope = nav || document;
    var as = scope.querySelectorAll('a[href^="/"]');
    for (var i = 0; i < as.length; i++) {
      var h = as[i].getAttribute('href');
      if (/^\/[A-Za-z0-9._]+\/$/.test(h) && !RESERVED.test(h) && as[i].querySelector('img')) return as[i];
    }
    return null;
  }
  function findProfile(nav) {
    var a = findProfileLink(nav);
    return a ? a.getAttribute('href') : null;
  }

  function scan() {
    var nav = findNav();
    if (!nav) return;
    if (!nav.hasAttribute('data-igw-hide')) {
      igw.hideSpacers(nav, 'nav-spacer'); // medir antes de ocultar
      nav.setAttribute('data-igw-hide', 'nav');
    }
    var sel = selectorFor(nav);
    if (sel && sel !== igw.cache.get(NAV_KEY)) {
      igw.cache.set(NAV_KEY, sel);
      applyCachedRule(sel);
      igw.log('nav: nuevo selector ' + sel);
    }
    var link = findProfileLink(nav);
    if (!link) return;
    var prof = link.getAttribute('href');
    var img = link.querySelector('img');
    var avatar = img ? (img.currentSrc || img.src) : '';
    if (prof !== igw.cache.get(PROFILE_KEY)) igw.cache.set(PROFILE_KEY, prof);
    var key = prof + '|' + avatar;
    if (key !== lastReported) { lastReported = key; post({ type: 'profile', path: prof, avatar: avatar }); }
  }
  igw.observe(scan);
  igw.onRoute(function () { setTimeout(scan, 0); });

  // 2) Navegación sin recargar: pulsamos el enlace real (aunque esté oculto) para que lo
  //    gestione el router de Instagram. Si no existe, carga normal.
  igw.go = function (target) {
    var path = target === 'profile' ? (findProfile(findNav()) || igw.cache.get(PROFILE_KEY)) : target;
    if (!path) { location.href = '/'; return; }
    if (location.pathname + location.search === path) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var a = document.querySelector('a[href="' + path + '"]');
    if (a) a.click(); else location.href = path;
  };
})();
```

## Rediseño 2.1: barras con el estilo de la app oficial

Marc pidió que las barras se parecieran a las de la app oficial de Instagram (captura de referencia),
manteniendo solo nuestros accesos.

### Barra inferior (`NavBar.kt`)
- **Píldora flotante:** fondo `nav_pill_bg.xml` (rectángulo con esquinas de 32 dp) con márgenes
  laterales, sobre el color de fondo de la página, así parece flotar sin tapar contenido.
- **Pestaña activa:** fondo redondeado más claro (`nav_item_bg.xml`, selector con `state_selected`),
  en vez de cambiar el color del icono, igual que la app.
- **Orden:** Inicio, Mensajes, Buscar, Perfil (el de la app sin Reels).
- **Foto de perfil en la pestaña Perfil:** `20-nav.js` envía a Kotlin, además de la ruta del perfil,
  la URL de la imagen del enlace de perfil de la barra original (`img.currentSrc`). Kotlin la descarga
  en un hilo aparte (`HttpURLConnection`; es una URL firmada del CDN, no requiere cookies), la recorta
  en círculo con `RoundedBitmapDrawableFactory` y la pone en el botón. Mientras no llega, se ve un icono genérico.
- Colores: claro `#EFF1F4` píldora / `#DADEE4` activa; oscuro `#1E232A` / `#343A43`, fondo `#0C1014`.

### Barra superior (`TopBar.kt` + `25-topbar.js`)
- **Contenido:** "+" (nueva publicación), título "Para ti ▾" y corazón (notificaciones).
- **Solo en Inicio** (`/`), como en la app. En el resto de pantallas se deja la cabecera de Instagram
  web, porque cada pantalla tiene la suya (nombre del perfil, chat, etc.).
- **Selector de feed:** al tocar el título aparecía un menú con "Para ti" (`/`) y "Siguiendo"
  (`/?variant=following`). **Se eliminó en la Etapa 3** al elegir la Opción A: el título es fijo, "Siguiendo".
- **Acciones:** los botones nativos pulsan el botón real de Instagram, que sigue en el DOM aunque esté oculto.
  - **"+" (crear):** primero se busca por etiqueta accesible (`aria-label` o `<title>` del svg) con
    `/^(nueva publicación|new post|crear|create)$/i`. Si no aparece, se busca dentro de la barra original
    oculta un enlace `href="#"`: en la web de escritorio el botón Crear es `<a href="#">` con un svg
    "Nueva publicación" (lo comprobó Marc inspeccionando la web).
  - **Corazón:** `a[href="/accounts/activity/"]`, `a[href^="/notifications"]` o etiqueta
    `/^(notificaciones|notifications|actividad|activity)$/i`.
  - **Si no se encuentra el botón, no se navega a ninguna URL inventada**: se muestra un aviso.
    *Incidencia corregida:* la primera versión caía a `/create/select/`, pero en Instagram `/create/` es
    el **perfil de un usuario llamado "create"**. Lección: cualquier ruta `/<palabra>/` puede ser un perfil,
    así que solo se navega a rutas comprobadas.

### Ocultar la cabecera web en Inicio

Misma estrategia que la barra inferior, con dos diferencias:

1. **Punto de partida:** elementos que solo están en la cabecera: enlace/icono de Notificaciones o el
   logo (`svg[aria-label="Instagram"]`). Se sube hasta el ancestro `fixed`/`sticky` pegado arriba o, si
   no hay, la franja de ancho completo de 40-90 px de alto pegada arriba. Se para si un ancestro mide más
   de 120 px (ya sería la página entera).
2. **Solo en Inicio:** se marca con `data-igw-hide-home` (no `data-igw-hide`), y el CSS la oculta solo
   cuando la ruta es `/`:
   ```css
   html[data-igw-path="/"] [data-igw-hide-home] { display: none !important; }
   ```
   Si Instagram reutiliza el mismo componente de cabecera en otras pantallas, ahí seguirá visible.
   La regla cacheada (clave `topSelector`) también va prefijada con `html[data-igw-path="/"]`.

La función que elimina los huecos se movió a `00-core.js` como `__igw.hideSpacers(barra, marca, atributo)`
para usarla en las dos barras.

### Código completo: `assets/inject/js/25-topbar.js`

```js
/*
 * Barra superior nativa (solo en Inicio): ocultar la cabecera web de Instagram en "/"
 * y exponer las acciones de los botones nativos (+ crear, corazón = actividad).
 *
 * Detección de la cabecera: parte de los elementos que solo están en ella (enlace o icono de
 * Notificaciones, logo de Instagram) y sube hasta el ancestro pegado arriba (fixed/sticky) o,
 * si no hay, hasta la franja que ocupa todo el ancho y mide como una cabecera (40-90 px).
 * Se marca con data-igw-hide-home: el CSS solo la oculta cuando la ruta es "/".
 * Caché: igual que la barra inferior (clases + guardia :has), en la clave "topSelector".
 */
(function () {
  var TOP_KEY = 'topSelector';
  var ANCHORS = [
    'a[href="/accounts/activity/"]',
    'a[href^="/notifications"]',
    'svg[aria-label="Notificaciones"]',
    'svg[aria-label="Notifications"]',
    'svg[aria-label="Instagram"]'
  ];
  var GUARD = ':has(' + ANCHORS.join(',') + ')';

  function applyCachedRule(sel) {
    if (!sel) return;
    igw.addCss('top-cache', 'html[data-igw-path="/"] ' + sel + GUARD + '{display:none!important}');
  }
  applyCachedRule(igw.cache.get(TOP_KEY));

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
      if (r.height > 120) break; // ya estamos en el contenedor de la página
    }
    return best;
  }

  function scan() {
    if (location.pathname !== '/') return; // solo se detecta en Inicio
    var header = findHeader();
    if (!header || header.hasAttribute('data-igw-hide-home')) return;
    igw.hideSpacers(header, 'top-spacer', 'data-igw-hide-home');
    header.setAttribute('data-igw-hide-home', 'top');
    var sel = selectorFor(header);
    if (sel && sel !== igw.cache.get(TOP_KEY)) {
      igw.cache.set(TOP_KEY, sel);
      applyCachedRule(sel);
      igw.log('top: nuevo selector ' + sel);
    }
  }
  igw.observe(scan);
  igw.onRoute(function () { setTimeout(scan, 0); });

  function clickable(el) {
    return el.closest('a,button,[role="button"],[role="link"]') || el;
  }

  function clickFirst(selectors) {
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (!el) continue;
      clickable(el).click();
      return true;
    }
    return false;
  }

  // Busca por la etiqueta accesible (aria-label o <title> de un svg), en cualquier idioma previsto.
  function clickByLabel(re) {
    var els = document.querySelectorAll('[aria-label], svg title');
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      var label = el.tagName.toLowerCase() === 'title' ? el.textContent : el.getAttribute('aria-label');
      if (label && re.test(label.trim())) { clickable(el).click(); return true; }
    }
    return false;
  }

  var CREATE_RE = /^(nueva publicaci[oó]n|new post|crear|create)$/i;
  var ACTIVITY_RE = /^(notificaciones|notifications|actividad|activity)$/i;

  // Acciones de los botones nativos de la barra superior.
  // Devuelven true si encontraron el botón real de Instagram. Si no, NO se navega a una URL
  // inventada: "/create/" en Instagram es el perfil de un usuario llamado "create".
  igw.action = function (name) {
    if (name === 'create') {
      if (clickByLabel(CREATE_RE)) return true;
      // Botón "+" en la barra original (oculta): enlace con href="#" que contiene un icono
      var nav = document.querySelector('[data-igw-hide="nav"]');
      var plus = nav && nav.querySelector('a[href="#"], [role="link"]:not([href]) svg');
      if (plus) { clickable(plus).click(); return true; }
      return false;
    }
    if (name === 'activity') {
      return clickFirst(['a[href="/accounts/activity/"]', 'a[href^="/notifications"]']) ||
             clickByLabel(ACTIVITY_RE);
    }
    return false;
  };
})();
```

## Vuelta a la cabecera original en Inicio (durante la Etapa 3)

Se **retiró la barra superior nativa** (`TopBar.kt` y `25-topbar.js` quedan vacíos y se pueden borrar)
y la cabecera web de Instagram vuelve a verse en Inicio. Motivos:

- El "+" original abre un menú con dos opciones (publicación o historia) que no se podía reproducir:
  en la web móvil no hay URLs directas para esas acciones y el botón real no se encontraba de forma fiable.
- Con la Opción A el título "Para ti ▾" ya no tenía sentido.

Lo que se mantiene: la barra inferior nativa y el feed forzado a Siguiendo (Etapa 3).
Las secciones anteriores sobre la barra superior quedan como referencia de lo que se probó.

## Pendiente de verificar en dispositivo

- Que la barra original no aparezca ni un instante y no quede hueco abajo.
- Que la pestaña Perfil lleve al perfil propio y muestre la foto.
