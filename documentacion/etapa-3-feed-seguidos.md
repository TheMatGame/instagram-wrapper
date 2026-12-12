# Etapa 3: Feed principal, Opción A (solo cuentas seguidas)

**Decisión (11/12/2026):** Marc eligió la **Opción A**. Al principio se había elegido la B.

**Por qué A:** el feed "Para ti" es infinito y mezcla publicaciones y reels sugeridos por el algoritmo,
así que es el principal mecanismo de consumo compulsivo, y está en la pantalla que más se usa. Con
`?variant=following`, Inicio solo muestra cuentas seguidas en orden cronológico y **se acaba**.
Descubrir contenido nuevo sigue siendo posible, pero de forma intencional: desde Buscar/Explorar se
elige una miniatura y se ve sola, porque la Etapa 5 impedirá encadenar contenidos.

Consecuencia para la Etapa 4: con la Opción A **no se modifica Explorar** (la cuadrícula se mantiene).

## Qué se creó o cambió

| Archivo | Cambio |
|---|---|
| `assets/inject/js/05-feed.js` (nuevo) | Redirige cualquier carga o navegación a `/` hacia `/?variant=following` |
| `UrlPolicy.kt` | `HOME_URL` pasa a `https://www.instagram.com/?variant=following` (URL inicial y de recuperación) |
| `NavBar.kt` | La pestaña Inicio apunta a `/?variant=following` |
| `TopBar.kt`, `25-topbar.js` | Primero se quitó el menú "Para ti / Siguiendo"; después se retiró la barra superior nativa entera y se volvió a la cabecera original (ver etapa 2) |
| `MainActivity.kt` | Se eliminan las acciones del menú de feed |

## Lógica

Hay tres caminos para llegar al feed "Para ti", y se cubren todos:

1. **La app abre Instagram** (arranque, recuperación tras un fallo, botón de la barra): se usa directamente
   `/?variant=following`.
2. **Carga completa de `/`** (un enlace, una recarga, Instagram redirigiendo tras el login): como
   `05-feed.js` se inyecta al **inicio del documento**, antes que los scripts de Instagram, detecta la ruta
   y hace `location.replace('/?variant=following')`. El feed "Para ti" ni siquiera llega a pedirse.
   `replace` (y no `href`) para no dejar `/` en el historial: si no, el botón atrás volvería a "Para ti"
   y se redirigiría otra vez, en bucle.
3. **Navegación interna de la SPA** (pulsar el logo o un botón de Instagram que lleve a `/`): el gancho
   `__igw.onRoute` lo detecta. Si en la página hay un enlace a `/?variant=following` se pulsa (sin
   recargar); si no, `location.replace`.

El prefijo `05-` hace que el módulo se ejecute antes que los de las barras (`20-`, `25-`), para redirigir
cuanto antes.

La barra superior y la pestaña Inicio siguen funcionando igual porque se basan en `pathname === "/"`,
que no incluye el `?variant=following`.

## Código completo: `assets/inject/js/05-feed.js`

```js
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
```

## Limitaciones conocidas

- Volver a Inicio desde otra pantalla puede recargar la página si Instagram no tiene un enlace a
  `/?variant=following` en el DOM (se usa `location.href`). Es más lento que una navegación interna,
  pero fiable.
- Pendiente de comprobar si, al terminar las publicaciones de seguidos ("Ya estás al día"), Instagram web
  añade "Publicaciones sugeridas" debajo. Si pasa, se ocultarán en una iteración de esta etapa.
