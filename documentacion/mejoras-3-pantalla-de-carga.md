# Mejoras 3: pantalla de carga propia

**Rama:** `mejoras-3-pantalla-carga` (encima de `mejoras-2d-sin-banner-app`). Solo en local.

## Problema

Al entrar en una historia o cambiar de pestaña, durante un instante se veía Instagram web **sin nuestros
cambios**: su cabecera, su barra, avisos… Pasa porque Instagram pinta la pantalla nueva y nuestros módulos la
ajustan justo después (el observer común tiene un debounce de 150 ms). Además, en las cargas completas (botón
Inicio) se veía el logo de arranque de Instagram.

## Solución: una capa que tapa la web mientras se prepara (`02-loader.js` + `02-loader.css`)

Una capa `#igw-loader` a pantalla completa por encima de toda la web (`z-index` máximo). La barra nativa sigue
encima porque es una vista de Android, así que las pestañas siguen visibles y se pueden pulsar.

### Cuándo aparece
- **Al empezar a cargar el documento** (inyección en document-start, antes de que Instagram pinte). Sustituye al
  logo de arranque de Instagram.
- **En cada cambio de ruta que cambia de "tipo de pantalla"**: Inicio, Buscar, bandeja de Mensajes, un chat,
  historias, reel, post, comentarios, notificaciones, ajustes, o el perfil de un usuario. Se pone en el mismo
  `pushState`/`popstate` (vía `igw.onRoute` de `00-core.js`), antes de que Instagram pinte la pantalla nueva.
- **No aparece** dentro del mismo tipo: de una historia a la siguiente, de un post a otro, entre pestañas de un
  perfil, al buscar dentro de Explorar…

### Cuándo se va (con un fundido de 220 ms)
Cuando hay contenido real (`main`, `article`, `video`, un panel, un campo de texto) y además:
- la página lleva **250 ms sin cambios en el DOM** (para entonces nuestro observer ya ha pasado y todos los
  módulos han actuado), o
- en pantallas que no paran de cambiar (historias, vídeo): han pasado **450 ms** y nuestro observer ya ha hecho
  al menos una pasada desde que se tapó.

Topes de seguridad para que nunca se quede puesta: **1,5 s** en un cambio de pantalla y **8 s** en una carga
completa (por ejemplo sin conexión). Al volver con atrás/adelante desde la caché del navegador se quita al momento.

Mientras tapa bloquea los toques (no se pulsa algo que no se ve). Durante el fundido ya no.

### Aspecto
- Fondo igual que la app: `#FFFFFF` en claro y `#0C1014` en oscuro (`prefers-color-scheme`, igual que `nav_bg`).
  En reels e historias es **negro**, como el fondo nativo de Mejoras 2b, así la transición no da un fogonazo blanco.
- Tres puntos grises que laten suavemente en el centro. **Solo aparecen si la espera pasa de 300 ms**: en una
  transición normal se ve un fondo liso que se funde con la pantalla nueva, sin indicador.
- Con "reducir movimiento" activado, los puntos no se animan.

### Por qué en la web y no una vista nativa
Para tapar a tiempo hay que ponerla **en el mismo pushState**, de forma síncrona y antes del siguiente fotograma.
Una vista nativa dependería de `doUpdateVisitedHistory`, que llega más tarde y de forma asíncrona, y el destello
se colaría.

## Probado fuera del dispositivo

Página de prueba en Chromium con el `00-core.js` real y rutas simuladas:
- La carga tapa desde el inicio y se funde a los ~300 ms.
- Al entrar en una historia tapa al instante con fondo negro y se quita a los ~450 ms aunque el DOM no pare de cambiar.
- De una historia a otra no vuelve a tapar.
- A Mensajes con el DOM cambiando sin parar: se quita como mucho a los 1,5 s.

## Pendiente de verificar en dispositivo
- Entrar en una historia desde Inicio: no se ve la barra ni la cabecera de Instagram un instante.
- Cambiar de pestaña con la barra: transición suave, sin destellos de la web original.
- El botón Inicio (carga completa): no aparece el logo de Instagram, sino nuestro fondo con los puntos.
- En modo oscuro el fondo de la capa coincide con el de la app.
- Si alguna pantalla tarda demasiado en destaparse, bajar `MAX_NAV_MS` o `BUSY_MS` en `02-loader.js`.
  Si aún se ve un destello, subir `QUIET_MS`.
