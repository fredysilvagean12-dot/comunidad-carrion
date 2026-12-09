# Comunidad Carrión

Red social interactiva para estudiantes y docentes del Instituto Carrión (Lima, Perú): muro de opinión, salas de chat por carrera en tiempo real y stickers académicos.

**Creado por Fredy Silva.**

## Stack

- **Frontend:** Vite 8 + React 19 + TypeScript
- **Estilos:** Tailwind CSS 4
- **Backend:** Supabase (Auth, PostgreSQL y Realtime)
- **App móvil:** Capacitor 9 (Android)
- **Linting:** Oxlint

## Requisitos

- Node.js 22+
- Java 21 y Android SDK (solo para compilar el APK)

## Configuración

1. Instala dependencias:

   ```bash
   npm install
   ```

2. Copia `.env.example` a `.env` y completa las credenciales de Supabase:

   ```bash
   cp .env.example .env
   ```

   ```
   VITE_SUPABASE_URL=https://tu-proyecto.supabase.co
   VITE_SUPABASE_ANON_KEY=tu_anon_key
   ```

3. Aplica el esquema inicial en el SQL Editor de Supabase (o con `supabase db push`):

   ```
   supabase/migrations/001_initial_schema.sql
   ```

4. Levanta el servidor de desarrollo:

   ```bash
   npm run dev
   ```

## Scripts

| Comando | Descripción |
| --- | --- |
| `npm run dev` | Servidor de desarrollo con HMR |
| `npm run build` | Verifica tipos y compila a `dist/` |
| `npm run preview` | Previsualiza el build de producción |
| `npm run lint` | Ejecuta Oxlint |

## Android (Capacitor)

```bash
npm run build
npx cap sync android
cd android && ./gradlew assembleDebug
```

El APK queda en `android/app/build/outputs/apk/debug/app-debug.apk`. El workflow `.github/workflows/build-apk.yml` lo compila automáticamente en GitHub Actions (push a `main` o ejecución manual).

## Estructura

```
src/
  components/   AuthScreen, MainApp, AdminMonitor, Badges
  lib/          supabase, authUtils, communityService, errorLogger, errorBoundary
supabase/
  migrations/   Esquema SQL, políticas RLS y Realtime
android/        Proyecto Android generado por Capacitor
```
