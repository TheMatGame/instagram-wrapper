# Mejoras 1: barra flotante, precarga del feed y vuelta a Inicio

Primera ronda de mejoras tras completar las etapas base (12/12/2026). Marc pidió tres cambios: barra
flotante, Inicio sin la pantalla del logo y cargar más posts por adelantado. Puso una condición: **al
volver a Inicio el feed tiene que recargarse**. Si quitar el logo impide la recarga, el logo se queda.

## 1. Barra inferior flotante

**Antes:** la WebView y la barra estaban una encima de otra en un `LinearLayout`, así que la barra le
quitaba ~74 dp de alto a Instagram.

**Ahora:**
- La WebView ocupa todo el alto y la `NavBar` va **encima**, en el `FrameLayout` raíz, con
  `Gravity.BOTTOM`. El fondo de la `NavBar` es transparente, así que solo se ve la píldora, que lleva
  `elevation = 8dp` para tener sombra sobre el contenido. El feed se ve por detrás y a los lados.
- **Hueco final para no tapar lo último:** como la barra está encima, el último post quedaría debajo de
  ella. Se añade al final de la página un bloque invisible del alto de la barra (74 dp = 74 px CSS, porque
  en la WebView 1 px CSS = 1 dp):

```css
/*
 * Barra inferior flotante: la WebView ocupa toda la pantalla y la píldora va encima.
 * Se añade un hueco invisible de 74px (alto total de la barra, en dp = px CSS) al final de la
 * página para que lo último del feed/perfil/post pueda subir por encima de la barra.
 * En las rutas donde la barra se oculta (chats, comentarios, crear, ajustes) no hace falta.
 */
html:not([data-igw-nopad]) body::after {
  content: "";
  display: block;
  height: 74px;
}
```

- **Dónde se oculta la barra** (`MainActivity.updateNavVisibility`): con el teclado abierto, con vídeo
  a pantalla completa y en rutas con controles fijos abajo que taparía: chats (`/direct/t/…`),
  comentarios (`…/comments/`), crear (`/create/…`) y ajustes (`/accounts/…`). Es lo mismo que hace la
  app oficial. En esas rutas `30-floating.js` pone `data-igw-nopad` en `<html>` para no añadir el hueco.

## 2. Precarga del feed (`06-prefetch.js`)

**Cómo carga Instagram más posts:** al final del feed hay un elemento "centinela". Cuando entra en pantalla
(lo detecta con un `IntersectionObserver`), pide la siguiente tanda. Por eso se ve la carga al llegar al final.

**Truco:** nuestro script se ejecuta **antes** que el de Instagram (inyección en document-start), así que
podemos sustituir `window.IntersectionObserver` por una versión que, **solo en el feed de Inicio** y
**solo para observadores de proximidad** (umbral 0, sin `root` propio), amplía el margen inferior
(`rootMargin`) a unas 3 pantallas. Instagram "cree" que el centinela ya está visible cuando aún faltan
3 pantallas y pide la siguiente tanda con antelación.

**Qué no se toca:** los observadores con umbral > 0 (los que Instagram usa para reproducir vídeos al estar
visibles o contar visualizaciones). Si se ampliaran, se reproducirían vídeos fuera de la pantalla.

`Patched.prototype = Native.prototype` y el `return new Native(...)` dentro del constructor hacen que los
objetos sigan siendo `IntersectionObserver` reales (`instanceof` funciona), así que Instagram no nota la diferencia.

Coste: algo más de datos y memoria, porque se cargan imágenes de posts que quizá no llegues a ver.
Como el feed es solo de seguidos (Etapa 3) y acaba, no añade consumo compulsivo.

Si Instagram dejara de usar `IntersectionObserver` para paginar, este truco simplemente dejaría de tener
efecto, sin romper nada.

```js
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
```

## 3. Vuelta a Inicio sin la pantalla del logo: no se hace

**Por qué sale el logo:** el botón Inicio va a `/?variant=following`. Instagram no tiene ningún enlace a esa
URL en la página, así que `__igw.go` hace una carga completa y se ve la pantalla de arranque con el logo.

**Alternativa estudiada:** navegar sin recargar (`history.pushState` + evento `popstate`, que es como
navega el propio router de Instagram). Quitaría el logo, pero **no garantiza que el feed se recargue**: la SPA
puede mostrar los datos que ya tenía en memoria. Marc puso como condición que el feed se recargue, así que
**se mantiene la carga completa** y el logo, que es el precio de esa recarga.

Si en el futuro se quiere probar, habría que verificar en el dispositivo que, tras la navegación sin recarga,
aparecen posts nuevos publicados mientras tanto.

## Archivos

| Archivo | Cambio |
|---|---|
| `MainActivity.kt` | `NavBar` encima de la WebView; `updateNavVisibility()` |
| `NavBar.kt` | Fondo transparente y sombra en la píldora |
| `assets/inject/css/30-floating.css`, `js/30-floating.js` | Hueco final y rutas sin barra |
| `assets/inject/js/06-prefetch.js` | Precarga del feed |

## Pendiente de verificar en dispositivo

- El feed se ve por detrás de la barra y el último post se puede subir por encima de ella.
- En un chat no aparece la barra, y la caja de texto queda libre.
- Al bajar por el feed, los posts nuevos ya están cargados antes de llegar al final.
- Los vídeos del feed no se reproducen hasta que están en pantalla.
