# Mejoras 2: Inicio sin cabecera, reels e historias a pantalla completa, posts sin rebote y sin "instala la app"

Segunda ronda de mejoras (15/12/2026). Marc pidió cuatro cambios. Cada uno va en su propia rama y commit
para poder revisarlos y probarlos por separado (se apilan en este orden):

| Rama | Cambio |
|---|---|
| `mejoras-1-barra-flotante` | Base: el trabajo de Mejoras 1, que estaba sin commit |
| `mejoras-2a-feed-corazon` | 2a. Inicio sin cabecera; el corazón pasa a la barra nativa |
| `mejoras-2b-reels-historias` | 2b. Sin barra en reels e historias, a pantalla completa |
| `mejoras-2c-post-sin-rebote` | 2c. Posts sin la animación de rebote al deslizar |
| `mejoras-2d-sin-banner-app` | 2d. Nunca se muestra el aviso de "instala la app" |

## 2a. Inicio sin la cabecera de Instagram y corazón en la barra nativa

**Antes:** en Inicio se veía la cabecera de Instagram web (logo, "+" y corazón) encima del feed.

**Ahora:**
- La cabecera se **oculta solo en Inicio** y el feed sube hasta arriba (`50-home-header.js` + `50-home-header.css`).
- El **corazón** es una pestaña más de la barra nativa: Inicio, Mensajes, Buscar, **Notificaciones**, Perfil.
- El "+" (crear) desaparece con la cabecera. Sigue disponible desde el perfil de Instagram.

### Cómo se oculta la cabecera

Se recupera la técnica de la Etapa 2.1 (ya probada en el dispositivo):

1. Se parte de algo que solo está en la cabecera: el enlace de Notificaciones (`a[href="/accounts/activity/"]`,
   `a[href^="/notifications"]`), su icono (`svg[aria-label="Notificaciones"]`) o el logo (`svg[aria-label="Instagram"]`).
2. Se sube por los padres hasta el primer ancestro `fixed`/`sticky` pegado arriba. Si no hay ninguno, se queda
   la franja de ancho completo de 40-90 px pegada arriba. Se para si un ancestro mide más de 120 px: ya sería
   la cabecera junto con las historias, que no se tocan.
3. Antes de ocultarla se marcan los **huecos** que Instagram reserva para ella (`igw.hideSpacers`, hermanos
   vacíos de la misma altura). Así el feed ocupa ese espacio.
4. Todo se marca con `data-igw-hide-home`, que el CSS solo oculta cuando la ruta es `/`:
   ```css
   html[data-igw-path="/"] [data-igw-hide-home] { display: none !important; }
   ```
5. **Caché:** las clases de la cabecera se guardan en `homeHeaderSelector` y en la siguiente carga se aplican
   por CSS antes de que pinte, con la guardia `:has(<enlace o icono de notificaciones>)`. No se reutiliza la
   clave `topSelector` porque `25-topbar.js` la borra en cada carga.

### El corazón

- `NavBar.Tab.ACTIVITY` con destino `"activity"`. `50-home-header.js` amplía `__igw.go`: si el destino es
  `activity`, **pulsa el enlace real** de notificaciones (en Inicio sigue en el DOM, dentro de la cabecera
  oculta) para que navegue el router de Instagram sin recargar. Si no está en la pantalla actual, carga
  `/accounts/activity/`. Es una ruta real: `accounts` es reservada y no puede ser un usuario
  (ver la incidencia de `/create/` en la Etapa 2).
- La pantalla de notificaciones está bajo `/accounts/`, donde Mejoras 1 ocultaba la barra (ajustes). Se añade
  la excepción `isActivity()` en `MainActivity.updateNavVisibility` y en `30-floating.js`: ahí la barra se ve y
  la pestaña del corazón queda marcada.
- Icono: `ic_nav_activity.xml` (el mismo corazón que se usó en la barra superior de la Etapa 2.1).

## 2b. Reels e historias a pantalla completa, sin la barra nativa

**Antes:** la barra flotante (Mejoras 1) seguía encima de un reel o de una historia.

**Ahora**, en las rutas de reel (`/reel/<id>/`, `/reels/<id>/`, también con `/<usuario>/` delante) y de
historia (`/stories/…`, incluye destacadas):

1. **Sin barra.** `MainActivity.isImmersiveContent()` se suma a las rutas que ocultan la barra en
   `updateNavVisibility`. `30-floating.js` aplica la misma regla para no añadir el hueco de 74 px al final de la
   página (con él, el visor podía desplazarse un poco). Los reels abiertos desde un DM ya iban sin barra
   (están dentro de `/direct/t/…`).
2. **Fondo negro tras las barras del sistema.** La app es edge-to-edge y respeta las barras del sistema con
   padding: esa franja mostraba el color del tema (blanco en modo claro) encima y debajo del vídeo. En estas
   rutas el `FrameLayout` raíz pasa a negro y los iconos de las barras del sistema a claros
   (`setImmersiveContent`). Al salir se restaura lo que había (los valores se leen al crear la actividad).
   No se ocultan la hora ni la batería: los botones de Instagram (cerrar, responder) quedarían debajo.
3. **Sin franja vacía abajo en la web** (`52-fullscreen.js`). Instagram puede dimensionar el visor como
   "pantalla menos su barra inferior"; como esa barra está oculta, sobraría una franja. Desde el vídeo o la imagen grande
   que cruza el centro se sube por los ancestros y, a los que miden al menos media pantalla pero terminan entre
   8 y 120 px antes del borde, se les alarga la altura hasta abajo (estilo en línea, marcado con
   `data-igw-fill`). Al salir de la ruta o al girar la pantalla se deshace. Si el visor ya llega abajo no se
   toca nada.

## 2c. Posts sin la animación de rebote

**Problema:** al abrir una publicación desde Buscar (o un DM), lo que venía después está oculto (Etapa 5), así
que no hay nada más abajo. Aun así, al deslizar, Android hacía la animación de estirar la página al llegar al
borde, que daba la sensación de que se podía seguir.

**Solución:** quitar el efecto, no el scroll ni los toques.

1. **Kotlin** (`MainActivity.updateOverscroll`): en las rutas de contenido (`/p/`, `/reel/`, `/reels/<id>/`,
   también con usuario delante) y en `/stories/`, `webView.overScrollMode = OVER_SCROLL_NEVER`. El efecto de
   estirar/brillo lo pinta la propia WebView y con este modo no lo crea. En el resto de pantallas se restaura el
   modo original (el feed conserva su efecto al llegar arriba).
2. **Web** (`54-post.js` + `54-post.css`): en esas rutas se marca `<html data-igw-noover>` y se pone
   `overscroll-behavior: none` en `html`, `body` y `main`, para que el gesto no se encadene a la página ni rebote.

**Por qué no se bloquea el scroll del todo:** si el post es más alto que la pantalla (foto vertical, texto
largo) hay que poder bajar para ver los botones, el texto y los comentarios, y la barra flotante tapa los
últimos 74 px. Al llegar al final, el scroll simplemente se detiene sin animación, que es lo que se buscaba.
Like, comentar, compartir y el perfil del autor no cambian: no se toca ningún evento táctil.

## 2d. Nunca se muestra el aviso de "instala la app"

**Problema:** al entrar en Buscar aparecía un cartel de Instagram web invitando a instalar o abrir la app.
Quitar la marca `; wv` del user agent (Etapa 1) no lo evita. Se aplica en **todas las pantallas**, no solo en Buscar.

**Detección** (`56-no-app-banner.js`, sin clases, en cada cambio del DOM y de ruta):
- Enlaces a las tiendas o a la app: `play.google.com`, `apps.apple.com`, `itunes.apple.com`, `intent:`, `instagram:`.
- Botones o enlaces de 40 caracteres o menos con textos tipo "Abrir app", "Usar la app", "Obtener la app",
  "Open app", "Get the app", "Abrir Instagram"… (`APP_RE`).

**Qué se hace con cada uno:**
- **Dentro de un panel** (`role="dialog"`): se pulsa su botón de descartar ("Ahora no", "Not now", "Cerrar",
  "Seguir en el navegador"…), igual que haría el usuario, para que Instagram cierre el panel y devuelva el scroll.
  Si no tiene ese botón se oculta el panel. Su raíz bajo `<body>` (con el fondo oscuro) solo se oculta si no es
  el contenedor de toda la app (si contiene `main`, un `article` o la barra, se oculta solo el panel).
- **Fuera de un panel** (banner): se sube desde el botón hasta la franja fija/sticky o de ancho completo de 160 px
  como mucho y se oculta junto con sus huecos (`igw.hideSpacers`). **Protección:** la subida se para antes de un
  ancestro que contenga un buscador (`input`, `form`, `role="search"`), publicaciones (`article`, `video`) o la
  barra de navegación. Si no queda ninguna franja segura, se oculta solo el botón. Así, si el "Abrir app" está en
  la cabecera de Buscar, el buscador sigue ahí.

**Probado fuera del dispositivo** con una página de prueba (Chromium, mismos scripts y un `igw` simulado): un panel
con "Ahora no" se descarta pulsándolo, un banner fijo arriba se oculta con su hueco, y en una cabecera con buscador
solo desaparece el botón "Obtener la app".

**Limitación:** como se detecta por JS (no hay forma de seleccionar por texto en CSS), el aviso puede verse un
instante (hasta 150 ms, el debounce del observer) antes de desaparecer. Si molesta, se puede cachear su selector como
se hace con la barra de navegación.

## Archivos

| Archivo | Cambio |
|---|---|
| `assets/inject/js/50-home-header.js`, `css/50-home-header.css` | 2a: cabecera de Inicio fuera; acción del corazón |
| `NavBar.kt`, `res/drawable/ic_nav_activity.xml`, `strings.xml` | 2a: pestaña Notificaciones |
| `MainActivity.kt`, `assets/inject/js/30-floating.js` | 2a: barra visible y pestaña marcada en notificaciones |
| `MainActivity.kt` (`isImmersiveContent`, `setImmersiveContent`), `js/30-floating.js` | 2b: sin barra ni hueco en reels e historias; fondo negro |
| `assets/inject/js/52-fullscreen.js` | 2b: el visor llega hasta el borde inferior |
| `MainActivity.kt` (`updateOverscroll`), `js/54-post.js`, `css/54-post.css` | 2c: sin rebote en posts, reels e historias |
| `assets/inject/js/56-no-app-banner.js` | 2d: fuera los avisos de "instala / abre la app" |

## Pendiente de verificar en dispositivo

- 2a: en Inicio no se ve la cabecera ni queda un hueco arriba; las historias siguen arriba del feed.
- 2a: el corazón abre las notificaciones, la barra sigue visible y el corazón queda marcado.
- 2a: si quedara un hueco arriba, inspeccionar con `chrome://inspect` qué lo reserva (un hermano vacío, un
  `padding-top`…) y añadirlo a la detección.
- 2b: en un reel (abierto desde Buscar, un perfil o un enlace) y en una historia no aparece la barra, no queda
  franja vacía abajo y arriba/abajo se ve negro. Al volver, la barra y los colores del tema vuelven.
- 2b: historias de foto: el ajuste de `52-fullscreen.js` parte de la imagen grande; comprobar que no queda franja.
- 2c: post abierto desde Buscar: al deslizar hacia abajo (o arriba) en el borde no hay animación; si el post es
  largo se puede bajar hasta los comentarios; like, comentar y compartir funcionan. En el feed sigue el efecto.
- 2d: al entrar en Buscar no aparece el aviso de la app (ni un instante largo) y el buscador funciona. Si
  apareciera, inspeccionar su texto y su enlace con `chrome://inspect` y añadirlos a `APP_RE` o a `STORE`.
