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

## Archivos

| Archivo | Cambio |
|---|---|
| `assets/inject/js/50-home-header.js`, `css/50-home-header.css` | 2a: cabecera de Inicio fuera; acción del corazón |
| `NavBar.kt`, `res/drawable/ic_nav_activity.xml`, `strings.xml` | 2a: pestaña Notificaciones |
| `MainActivity.kt`, `assets/inject/js/30-floating.js` | 2a: barra visible y pestaña marcada en notificaciones |

## Pendiente de verificar en dispositivo

- 2a: en Inicio no se ve la cabecera ni queda un hueco arriba; las historias siguen arriba del feed.
- 2a: el corazón abre las notificaciones, la barra sigue visible y el corazón queda marcado.
- 2a: si quedara un hueco arriba, inspeccionar con `chrome://inspect` qué lo reserva (un hermano vacío, un
  `padding-top`…) y añadirlo a la detección.
