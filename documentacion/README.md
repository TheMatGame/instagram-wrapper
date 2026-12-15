# Documentación del proyecto

Registro, etapa a etapa, de qué se ha construido, cómo funciona y por qué se tomó cada decisión.
El foco está en **cómo se manipula Instagram web** (inyección, selectores, heurísticas, rutas),
de forma que otra persona pueda replicarlo sin leer todo el código.

| Etapa | Documento | Estado |
|---|---|---|
| 1. Base funcional (WebView) | [etapa-1-base-webview.md](etapa-1-base-webview.md) | Hecha y probada |
| 2. Barra propia y ocultación de la barra original | [etapa-2-barra-propia.md](etapa-2-barra-propia.md) | Hecha y probada |
| 3. Feed principal: Opción A, solo seguidos | [etapa-3-feed-seguidos.md](etapa-3-feed-seguidos.md) | Hecha y probada |
| 4. Explorar | — | No aplica (con la Opción A, Explorar no se modifica) |
| 5. Bloqueo de scroll en Reels y posts compartidos | [etapa-5-bloqueo-scroll.md](etapa-5-bloqueo-scroll.md) | Hecha y probada |
| 6. Ocultación de anuncios | — | Pendiente |
| Mejoras 1: barra flotante y precarga del feed | [mejoras-1-barra-flotante-y-precarga.md](mejoras-1-barra-flotante-y-precarga.md) | Hecha, pendiente de probar |
| Mejoras 2: Inicio sin cabecera, reels/historias a pantalla completa, posts sin rebote, sin aviso de la app | [mejoras-2-pantalla-completa-y-limpieza.md](mejoras-2-pantalla-completa-y-limpieza.md) | Hecha y probada |
| Mejoras 3: pantalla de carga propia en las transiciones | [mejoras-3-pantalla-de-carga.md](mejoras-3-pantalla-de-carga.md) | Hecha, pendiente de probar |
| Mejoras 4: icono nuevo de la app (círculo negro con el logo en blanco) | — | Hecha, pendiente de probar |

## Mapa rápido del código

```
app/src/main/
├── java/com/marc/igwrapper/
│   ├── MainActivity.kt     WebView, ciclo de vida, barra propia, ganchos de ruta
│   ├── ScriptInjector.kt   Empaqueta e inyecta assets/inject/ antes que Instagram
│   ├── NativeBridge.kt     Canal JS -> Kotlin (solo orígenes de instagram.com)
│   ├── UrlPolicy.kt        Qué URLs se abren dentro y cuáles fuera
│   ├── NavBar.kt           Barra inferior nativa tipo píldora (Etapa 2)
│   └── TopBar.kt           (vacío, retirado: se puede borrar)
└── assets/inject/
    ├── css/                CSS inyectado (orden alfabético)
    └── js/                 JS inyectado (orden alfabético), núcleo en 00-core.js
```

## Cómo inspeccionar el DOM real de la app

En builds debug la WebView tiene la depuración remota activada (`WebView.setWebContentsDebuggingEnabled`).
Con el móvil conectado por USB, abre `chrome://inspect` en Chrome del PC y pulsa *inspect* en la página de
Instagram: ves exactamente el HTML que recibe la app (versión móvil, con tu sesión) y puedes probar selectores
en la consola, por ejemplo `__igw.cache.get('navSelector')`.

## Convenciones para las siguientes etapas

- Cada etapa añade **archivos nuevos** en `assets/inject/` con prefijo numérico
  (`30-…`, `40-…`) en lugar de editar los anteriores.
- Para ocultar algo desde JS se marca con el atributo `data-igw-hide`; el CSS global lo oculta.
- Nunca se depende solo de las clases de Instagram (son ofuscadas y cambian con cada despliegue):
  se detecta por estructura o enlaces (`href`) y, si acaso, se cachean las clases como acelerador.
