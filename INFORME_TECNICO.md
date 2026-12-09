# Informe Técnico — Comunidad Carrión

| Campo | Valor |
| --- | --- |
| **Proyecto** | Comunidad Carrión |
| **Autor / Fundador** | Fredy Silva |
| **Repositorio** | [fredysilvagean12-dot/comunidad-carrion](https://github.com/fredysilvagean12-dot/comunidad-carrion) |
| **Versión** | 1.0.0 |
| **Aplicación web** | <https://comunidad-carrion.vercel.app> |
| **Aplicación Android** | APK debug generado por GitHub Actions |
| **Fecha del informe** | 9 de diciembre de 2026 |

---

## 1. Introducción y propósito

**Comunidad Carrión** es una red social móvil pensada para estudiantes y docentes del Instituto Carrión (Lima, Perú). Su objetivo es que alumnos y profesores se sientan escuchados a través de un muro de opinión, salas de chat por carrera y el envío de stickers académicos.

Las reglas de producto que guiaron el desarrollo (documentadas en `CONTEXT.md`) son:

1. Mostrar el crédito **"Creado por Fredy Silva"** en el menú y en la pantalla "Acerca de".
2. Dar al fundador una insignia verificada de **"Creador"**.
3. Diferenciar los perfiles de **Estudiante** y **Docente**.
4. Incluir botón de **reporte** y moderación básica.

Este informe reconstruye el ciclo de vida completo del proyecto —desde la primera versión hasta su lanzamiento en producción web y la generación del APK Android— a partir de tres fuentes de verdad: el historial de Git, el esquema de base de datos versionado en `supabase/migrations/001_initial_schema.sql` y el código fuente.

> **Nota sobre el historial:** la v1.0 se desarrolló localmente y entró a Git como un único commit fundacional (`64784f6`). Por eso, los pasos previos al primer commit se infieren de la estructura del código y no de commits intermedios.

---

## 2. Arquitectura del sistema y tecnologías

### 2.1 Vista general

```
┌─────────────────────────────────────────────────────────────────┐
│                        CLIENTE (SPA)                            │
│  React 19 + TypeScript + Vite 8 + Tailwind CSS 4                 │
│  ├── Web: desplegada en Vercel                                   │
│  └── Android: empaquetada con Capacitor 9 (APK)                  │
└───────────────────────────────┬─────────────────────────────────┘
                                │ HTTPS (supabase-js 2.x)
┌───────────────────────────────▼─────────────────────────────────┐
│                        SUPABASE                                 │
│  ├── Auth        (correo / celular enmascarado como correo)     │
│  ├── PostgreSQL  (6 tablas + RLS)                                │
│  └── Realtime    (canales postgres_changes)                      │
└─────────────────────────────────────────────────────────────────┘

Automatización: GitHub Actions (APK) · Vercel (web) · GitHub (repositorio)
```

### 2.2 Tecnologías usadas

| Capa | Tecnología | Versión | Uso |
| --- | --- | --- | --- |
| UI | React | 19.3.1 | Biblioteca de interfaz |
| Lenguaje | TypeScript | 5.9.3 | Tipado estático |
| Empaquetado | Vite | 8.4.0 | Dev server y build |
| Estilos | Tailwind CSS | 4.3.5 | Utilidades CSS |
| Iconografía | lucide-react | 1.89.0 | Iconos de la UI |
| Backend | Supabase JS | 2.120.0 | Auth, base de datos y Realtime |
| Móvil | Capacitor | 9.1.1 | Contenedor Android nativo |
| Calidad | Oxlint | 1.94.0 | Linting |
| CI Android | GitHub Actions + Gradle | Node 24 · Java 21 | Compilación del APK |
| Hosting web | Vercel | CLI 68.9.0 | Despliegue de producción |

### 2.3 Decisiones de arquitectura

- **SPA sin servidor propio:** toda la lógica vive en el cliente y Supabase actúa como backend gestionado (BaaS). No hay API intermedia que mantener.
- **Configuración por variables de entorno:** `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` se inyectan en build time. Son valores públicos por diseño; la seguridad real recae en RLS.
- **Un solo código para web y Android:** Capacitor envuelve el mismo build de Vite, evitando duplicar la aplicación.
- **Degradación elegante:** si una tabla no existe o falta una columna, `communityService.ts` cae a almacenamiento local (`localStorage`) en comentarios, salas y reportes, en lugar de romper la UI.
- **Observabilidad básica:** un `ErrorBoundary` de React y manejadores globales (`window.onerror`, `unhandledrejection`) registran fallos en la tabla `app_logs`, visibles en tiempo real solo para el fundador.

---

## 3. Estructura del código

### 3.1 Árbol del proyecto

```
comunidad-carrion/
├── src/
│   ├── main.tsx                 # Punto de entrada: monta App con ErrorBoundary
│   ├── App.tsx                  # Bootstrap de sesión y perfil
│   ├── index.css / App.css      # Tailwind y estilos globales
│   ├── components/
│   │   ├── AuthScreen.tsx       # Login / registro
│   │   ├── MainApp.tsx          # Muro, salas y perfil
│   │   ├── AdminMonitor.tsx     # Monitor de errores (solo fundador)
│   │   └── Badges.tsx           # Insignias de rol, carrera y fundador
│   └── lib/
│       ├── supabase.ts          # Cliente Supabase
│       ├── authUtils.ts         # Validaciones, carreras, stickers, helpers
│       ├── communityService.ts  # Acceso a datos del muro y salas
│       ├── errorLogger.ts       # Registro de errores en app_logs
│       └── errorBoundary.tsx     # Captura de errores de React
├── public/                      # Logo e iconos
├── assets/                      # Icono fuente para Capacitor Assets
├── supabase/migrations/
│   └── 001_initial_schema.sql    # Esquema, RLS y Realtime
├── android/                     # Proyecto Android generado por Capacitor
├── .github/workflows/
│   └── build-apk.yml            # CI del APK
├── capacitor.config.ts          # appId, appName, webDir
├── vite.config.ts               # Plugins React + Tailwind
├── package.json                 # Versión 1.0.0 y scripts
├── CONTEXT.md                   # Reglas y contexto del producto
└── README.md                    # Documentación del proyecto
```

### 3.2 Responsabilidad de los módulos principales

| Archivo | Líneas | Responsabilidad |
| --- | ---: | --- |
| `src/App.tsx` | 132 | Recupera la sesión de Supabase, resuelve/crea el perfil y decide entre `AuthScreen` y `MainApp`. |
| `src/components/AuthScreen.tsx` | 551 | Login y registro; valida correo/celular, código institucional, rol y carrera. |
| `src/components/MainApp.tsx` | 881 | Navegación inferior (Muro/Salas/Perfil), publicaciones, comentarios, likes, stickers, chat y moderación. |
| `src/components/AdminMonitor.tsx` | 167 | Escucha `app_logs` en tiempo real y muestra trazas al fundador. |
| `src/components/Badges.tsx` | 43 | Componentes visuales de rol, carrera e insignia de fundador. |
| `src/lib/authUtils.ts` | 143 | Normaliza celular → correo, valida código institucional, detecta al fundador, formatea tiempo. |
| `src/lib/communityService.ts` | 316 | CRUD del muro, comentarios, salas y reportes; fallbacks locales. |
| `src/lib/errorLogger.ts` | 73 | Envía errores a `app_logs` con pantalla y dispositivo. |
| `src/lib/errorBoundary.tsx` | 66 | Pantalla de recuperación ante errores de React. |
| `src/lib/supabase.ts` | 18 | Crea el cliente único de Supabase con persistencia de sesión. |

En total, el código de aplicación (sin Android generado) suma aproximadamente **2.650 líneas** entre componentes, librerías, migración SQL y workflow.

### 3.3 Flujo de datos

1. `main.tsx` inicializa el logger global y monta `<App />` dentro de `<ErrorBoundary>`.
2. `App.tsx` obtiene la sesión (`getSession`) y se suscribe a `onAuthStateChange`.
3. Con usuario activo, `resolveProfileFromUser` lee la tabla `profiles`; si no existe la fila, la crea (`upsert`).
4. `MainApp` carga los últimos 50 posts, los comentarios y el directorio de perfiles, y se suscribe a cambios en tiempo real de `posts` y `post_comments`.
5. Cada sala de carrera abre un canal filtrado por `room` en `room_messages`.
6. Cualquier error de render o promesa rechazada se envía a `app_logs` y aparece en el `AdminMonitor` del fundador.

---

## 4. Base de datos y seguridad RLS

El esquema está versionado en `supabase/migrations/001_initial_schema.sql` (207 líneas) y fue inferido directamente del código fuente.

### 4.1 Tablas

| Tabla | Propósito | Columnas clave |
| --- | --- | --- |
| `profiles` | Perfil de estudiantes y docentes | `id` → `auth.users`, `full_name`, `role`, `student_code`, `contact_info`, `career`, `is_founder` |
| `posts` | Publicaciones del muro | `text`, `author`, `sticker`, `likes`, `user_id`, `author_role`, `author_career`, `author_is_founder` |
| `post_comments` | Comentarios de cada publicación | `post_id` → `posts`, `user_id`, `author_*`, `text`, `sticker` |
| `room_messages` | Mensajes de las salas por carrera | `room`, `user_id`, `author_*`, `text`, `sticker` |
| `reports` | Reportes de moderación | `post_id` → `posts`, `reporter_id`, `reporter_name`, `reason` |
| `app_logs` | Errores de la aplicación | `error_message`, `stack_trace`, `screen`, `device_info` |

Todas las tablas usan `uuid` con `gen_random_uuid()` como clave primaria y `created_at timestamptz default now()`. Las claves foráneas usan `on delete cascade` (perfil → usuario; comentarios/reportes → publicación) o `on delete set null` (autor eliminado).

### 4.2 Índices

Alineados con las consultas reales del código:

- `posts (created_at desc)` — feed del muro.
- `post_comments (post_id, created_at)` — comentarios por publicación.
- `room_messages (room, created_at)` — chat filtrado por sala.
- `reports (post_id)` — revisión de moderación.
- `app_logs (created_at desc)` — monitor de errores.

### 4.3 Row Level Security (RLS)

RLS está habilitado en las seis tablas. La función `public.is_founder()` (SECURITY DEFINER) resuelve si el usuario autenticado tiene `profiles.is_founder = true`.

| Tabla | SELECT | INSERT | UPDATE | DELETE |
| --- | --- | --- | --- | --- |
| `profiles` | Autenticados | Solo su propio `id` | Solo su propio perfil | — |
| `posts` | Autenticados | Autor (`user_id = auth.uid()`) | Autenticados (contador de likes) | Autor o fundador |
| `post_comments` | Autenticados | Autor | — | Autor o fundador |
| `room_messages` | Autenticados | Autor | — | Autor o fundador |
| `reports` | Solo fundador | Reportero | — | — |
| `app_logs` | Solo fundador | `anon` y autenticados | — | — |

### 4.4 Realtime

La migración añade `posts`, `post_comments`, `room_messages` y `app_logs` a la publicación `supabase_realtime` (con un bloque idempotente que evita duplicados), habilitando los canales que consumen `MainApp.tsx` y `AdminMonitor.tsx`.

### 4.5 Análisis de seguridad

- La **anon key** es pública (viaja en el bundle). La protección depende enteramente de RLS, que es el modelo estándar de Supabase.
- La política de **UPDATE en `posts`** es intencionalmente permisiva para soportar el contador de likes actual; idealmente se reemplazaría por una tabla `post_likes` con restricciones por usuario.
- **`app_logs` permite INSERT anónimo** a propósito: el logger debe funcionar incluso en la pantalla de login. Su lectura queda restringida al fundador.
- **`profiles.is_founder` lo escribe un administrador manualmente** (la app nunca lo modifica). Además, el badge de fundador se calcula en cliente con heurísticas sobre correo/código (`isFounderAccount`), que es solo cosmético: no otorga permisos de base de datos.
- La **insignia y el monitor admin** dependen de `is_founder`; conviene mantener ese campo controlado únicamente desde el SQL Editor o el panel de Supabase.

---

## 5. Automatización CI/CD

### 5.1 GitHub Actions — APK Android

Workflow: `.github/workflows/build-apk.yml` (61 líneas).

**Disparadores:** `push` a `main` y `workflow_dispatch` (manual).

**Pasos:**

1. Checkout del repositorio.
2. Node.js **24** (requisito del CLI de Capacitor 9).
3. Java **21** (Temurin).
4. `npm ci`.
5. `npm run build` con los secrets `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
6. Copia `public/logo.png` a `assets/icon.png`.
7. `npx cap add android` si la carpeta no existe.
8. `npx capacitor-assets generate --android` (iconos y splash).
9. `npx cap sync android`.
10. `./gradlew assembleDebug`.
11. Sube el artefacto `Comunidad-Carrion-APK` (`app-debug.apk`).

**Incidente real y corrección:** las dos primeras ejecuciones fallaron en "Sync Capacitor" con `The Capacitor CLI requires NodeJS >=24.0.0`, porque el workflow usaba Node 22. Se corrigió en el commit `c6f1066` (Node 22 → 24). La ejecución posterior (`48318891533`) terminó en **éxito en 2 min 2 s**, generando el APK (~6,9 MB comprimido).

### 5.2 Vercel — despliegue web

- CLI de Vercel 68.9.0 instalada globalmente.
- Proyecto vinculado: `fredy-1fee/comunidad-carrion`.
- Variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` cargadas en el entorno **Production** desde el `.env` local.
- Despliegue con `vercel --prod`: build en `iad1` (Washington D.C.), **27 s**, alias de producción <https://comunidad-carrion.vercel.app>, verificado con respuesta **HTTP 200**.

> **Mejora recomendada:** conectar el repositorio de GitHub al proyecto de Vercel para que cada push a `main` despliegue automáticamente (hoy el deploy web se hace por CLI). El workflow de Actions cubre únicamente el APK.

### 5.3 Gestión de secretos

| Secreto | Dónde se configura | Uso |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | GitHub Secrets · Vercel Production | Build web y APK |
| `VITE_SUPABASE_ANON_KEY` | GitHub Secrets · Vercel Production | Build web y APK |

El archivo `.env` local está excluido por `.gitignore`; solo se versiona `.env.example`.

---

## 6. Cronología de hitos del desarrollo

| Fecha / hora | Hito | Evidencia |
| --- | --- | --- |
| 8 dic 2026, 13:51 | **v1.0 funcional**: auth, perfil, muro, salas, moderación, monitor admin, Android y CI. Primer commit con 112 archivos y ~8.021 líneas. | `64784f6` |
| 8 dic 2026 | Validación local: `npm run build` (tsc + Vite) y `npm run lint` (Oxlint) sin errores. | Ejecución verificada |
| 9 dic 2026, 08:43 | **Versionado y documentación**: migración inicial de Supabase, versión 1.0.0, README del proyecto y corrección del stack en `CONTEXT.md` (Next.js → Vite/React/Capacitor). | `e04b62e` |
| 9 dic 2026 | Renombrado de rama `master` → `main` y conexión del remoto `origin`. | `git branch -m`, `git remote add` |
| 9 dic 2026, 08:59 | **Primer disparo de CI** con un commit vacío; ejecución fallida por Node 22. | `61c522d` · run fallido |
| 9 dic 2026, 09:01 | **Corrección de CI**: Node 24 en el workflow. Ejecución exitosa y APK publicado como artefacto. | `c6f1066` · run `48318891533` |
| 9 dic 2026 | **Lanzamiento web en producción** con Vercel, variables de Supabase y verificación HTTP 200. | <https://comunidad-carrion.vercel.app> |

### Fases inferidas del desarrollo

Aunque Git solo registra el resultado final de la v1, la estructura del código permite reconstruir la secuencia lógica de construcción:

1. **Bootstrap:** Vite + React + TypeScript, Tailwind y configuración del cliente Supabase.
2. **Autenticación:** pantalla de login/registro, normalización de celular a correo y validación del código institucional.
3. **Modelo de perfil:** resolución de sesión en `App.tsx` y creación de `profiles`.
4. **Muro social:** publicaciones, likes, comentarios y stickers con suscripciones Realtime.
5. **Salas por carrera:** chat filtrado por sala y stickers.
6. **Identidad y moderación:** badges, reportes, borrado de publicaciones y monitor de errores.
7. **Empaquetado móvil:** Capacitor, iconos/splash y workflow de APK.
8. **Despliegue:** esquema SQL versionado, CI corregido y publicación web en Vercel.

---

## 7. Conclusiones y trabajo futuro

El proyecto alcanzó un estado **1.0.0 desplegado**: la aplicación web está en producción y el APK Android se compila automáticamente. La arquitectura es simple de mantener (SPA + Supabase) y la seguridad de datos está formalizada con RLS.

Líneas de mejora recomendadas:

- **Moderación:** pantalla para revisar `reports` (hoy solo se almacenan).
- **Likes por usuario:** tabla `post_likes` y políticas más estrictas en `posts`.
- **Autenticación:** recuperación de contraseña y verificación de correo explícita.
- **Stickers con imágenes:** usar Supabase Storage en lugar de etiquetas de texto.
- **Calidad:** pruebas automatizadas (unitarias y E2E) además de lint y tipos.
- **APK de release:** firma, versionado y publicación en un canal de distribución.
- **PWA:** manifest y service worker para instalación desde el navegador.
- **Identidad Git:** configurar `user.name` y `user.email` reales (los commits actuales usan un valor de plantilla).

---

*Informe generado a partir del historial de Git, el esquema SQL y el código fuente del repositorio. Creado por Fredy Silva.*
