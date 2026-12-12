# Etapa 1: Base funcional (WebView)

**Objetivo:** app Android que carga `https://www.instagram.com/` como cliente web usable, con sesión
persistente, navegación, multimedia y vista móvil, y con un punto de inyección preparado para el resto
de etapas.

## Qué se creó

| Archivo | Para qué |
|---|---|
| `MainActivity.kt` | Crea y configura la WebView, gestiona atrás, vídeo a pantalla completa, subida de archivos, márgenes del sistema |
| `ScriptInjector.kt` | Junta todos los CSS/JS de `assets/inject/` en un único script y lo inyecta al inicio de cada documento |
| `NativeBridge.kt` | Permite que el JS inyectado avise a Kotlin (p. ej. cambios de ruta) |
| `UrlPolicy.kt` | Decide qué enlaces se cargan dentro de la app y cuáles se abren en el navegador |
| `assets/inject/js/00-core.js` | Núcleo JS: API `window.__igw` para las etapas siguientes |
| `assets/inject/css/00-base.css` | CSS base (solo un ajuste neutro) |

Versiones: Kotlin, AGP 8.13, Gradle 8.14.3, compileSdk/targetSdk 36, minSdk 26 (Android 8).

## Configuración de la WebView y por qué

```kotlin
webView.settings.apply {
    javaScriptEnabled = true
    domStorageEnabled = true                 // Instagram guarda estado en localStorage/IndexedDB
    mediaPlaybackRequiresUserGesture = false // vídeos y reels reproducen al tocar sin bloqueos
    loadWithOverviewMode = true
    useWideViewPort = true
    setSupportZoom(false)
    setSupportMultipleWindows(false)         // nada de ventanas emergentes
    allowFileAccess = false                  // la web no necesita leer archivos locales
    allowContentAccess = false
    userAgentString = userAgentString
        .replace("; wv", "")
        .replace(Regex("""Version/\d+\.\d+\s"""), "")
}
```

- **User agent:** el de la WebView lleva `; wv` y `Version/4.0`, que es como las webs detectan que
  estás en una WebView. Instagram puede reaccionar mostrando banners de "abre la app" o bloqueando el
  login. Al quitarlos, Instagram ve un Chrome móvil normal.
- **Cookies:** `CookieManager.setAcceptCookie(true)` y `setAcceptThirdPartyCookies(webView, true)`
  (esto último para "Continuar con Facebook"). Se llama a `CookieManager.flush()` al terminar cada carga
  y en `onPause()`, para que la sesión no se pierda si Android mata la app.

## Navegación

- **Botón atrás:** si hay vídeo a pantalla completa, lo cierra; si la WebView puede ir atrás, va atrás;
  si no, sale de la app.
- **Qué se abre dentro y qué fuera** (`UrlPolicy.decide`):
  - Dentro: `instagram.com`, `cdninstagram.com`, `facebook.com`, `fbcdn.net` y subdominios.
  - Los enlaces externos que pones en Instagram pasan por `l.instagram.com/?u=<destino>`: se extrae
    `u` y se abre directamente en el navegador (sin pasar por la página intermedia).
  - Esquemas `intent://` e `instagram://` se bloquean: son intentos de abrir la app oficial.
  - Cualquier otra cosa se abre en el navegador del sistema.
- **Enlaces entrantes:** el manifiesto declara que la app puede abrir `https://www.instagram.com/...`,
  así un enlace compartido se puede abrir en ella (Android pregunta con qué app).

## Multimedia y archivos

- **Pantalla completa de vídeo:** `onShowCustomView` añade la vista de vídeo encima de todo y oculta
  las barras del sistema; `onHideCustomView` lo deshace.
- **Subida de archivos** (fotos en DMs, foto de perfil): `onShowFileChooser` lanza el selector del
  sistema con `params.createIntent()`.
- **Cámara y micrófono:** se deniegan (`onPermissionRequest -> deny()`). No hacen falta para el uso
  intencional previsto (no hay stories ni directos).

## Robustez

- **Edge-to-edge:** desde Android 15 la app dibuja bajo las barras del sistema. Se aplica padding con
  los insets de barras, recorte de pantalla y teclado, para que nada quede tapado.
- **Caída del proceso de render:** `onRenderProcessGone` destruye y recrea la WebView en vez de cerrar la app.
- **Rotación:** se declara `configChanges` para que la actividad no se recree y no se recargue Instagram.

## Punto de inyección temprana (la pieza clave para las etapas siguientes)

### Cómo se inyecta

`ScriptInjector` lee **todos** los `.css` de `assets/inject/css/` y los `.js` de `assets/inject/js/`
en orden alfabético y genera un único script:

```js
(function(){
  if (window.__igw && window.__igw.loaded) return;   // evita doble ejecución
  var IGW_CSS = "...todo el CSS concatenado...";
  var IGW_CONFIG = {"version":"0.1.0","debug":true};
  /* 00-core.js */
  /* 20-nav.js ... */
})();
```

Ese script se registra con:

```kotlin
WebViewCompat.addDocumentStartJavaScript(webView, bundle,
    setOf("https://www.instagram.com", "https://instagram.com"))
```

**Por qué así:** `addDocumentStartJavaScript` (androidx.webkit) ejecuta el script **antes que
cualquier script de Instagram** en cada documento, y solo en los orígenes indicados. Así el CSS está
puesto antes de que la página pinte (sin parpadeos) y podemos interceptar `history.pushState` antes de
que Instagram lo use.

**Fallback:** si la WebView del móvil es demasiado antigua para soportarlo, se inyecta con
`evaluateJavascript` en `onPageStarted` y `onPageCommitVisible`. Llega más tarde (puede haber un
parpadeo breve), y el guardián `__igw.loaded` evita que se ejecute dos veces.

### API `window.__igw` (00-core.js)

| Función | Qué hace |
|---|---|
| `__igw.addCss(id, css)` | Inserta o reemplaza un `<style id="igw-css-<id>">`. Si aún no existe `<head>`, espera a `<html>` |
| `__igw.onRoute(fn)` | Llama a `fn(path)` en cada cambio de ruta |
| `__igw.cache.get/set/clear` | Caché de reglas en `localStorage` (clave `igw.rules.v1`) |
| `__igw.observe(fn)` | Un único `MutationObserver` para todo, con debounce de 150 ms |
| `<html data-igw-path="/explore/">` | Atributo con la ruta actual, para escribir CSS por ruta |

**Detección de rutas en una SPA:** Instagram no recarga la página al navegar; cambia la URL con
`history.pushState`/`replaceState`. Por eso se envuelven esas funciones:

```js
['pushState', 'replaceState'].forEach(function (name) {
  var orig = history[name];
  history[name] = function () {
    var r = orig.apply(this, arguments);
    emitRoute();            // avisa a los módulos JS y a Kotlin
    return r;
  };
});
window.addEventListener('popstate', emitRoute);
```

En el lado nativo, `WebViewClient.doUpdateVisitedHistory` también recibe estos cambios, así que hay
control de ruta por los dos lados (`onNativeRoute` y `onSpaRoute` en `MainActivity`).

**Por qué un solo MutationObserver con debounce:** observar todo el DOM de Instagram es caro (el feed
cambia constantemente). Con uno solo y agrupando cambios cada 150 ms, el coste es mínimo aunque varias
etapas lo usen.

### Canal JS -> Kotlin

Se usa `WebViewCompat.addWebMessageListener` con nombre `igwNative`, limitado a los orígenes de
Instagram. Desde JS: `igwNative.postMessage(JSON.stringify({type:'route', path:'/'}))`.

**Por qué no `addJavascriptInterface`:** ese método expone el objeto a **cualquier** página que cargue
la WebView (incluidas las de Facebook o una redirección). `addWebMessageListener` filtra por origen.

## Incidencias

- Primer compilado falló: el método se llamaba `setImmersive`, que ya existe en `Activity`. Se renombró
  a `setVideoFullscreen`.
