# SPEC 09 — Autenticación real y protección de rutas

> **Estado:** Verificado
> **Depende de:** SPEC 03 (pantallas `/login` y `/activate`) y SPEC 08 (modelo `public.users` y staff demo autenticable)
> **Fecha:** 2026-12-09
> **Objetivo:** Implementar inicio y cierre de sesión con email y contraseña contra Supabase Auth, mantener la sesión mediante cookies y proteger las rutas de la aplicación con redirecciones según el estado de autenticación.

## Scope

**In:**

- Conectar el formulario existente de `app/(auth)/login/page.tsx` con Supabase Auth usando exclusivamente `signInWithPassword`.
- Ejecutar el inicio de sesión en una Server Action de `app/(auth)/login/actions.ts`, con validación de inputs en servidor.
- Crear `components/auth/LoginForm.tsx` como Client Component para conservar el diseño actual y agregar validación, errores inline y estado de carga.
- Iniciar ambos campos vacíos y configurar `name`, `required` y `autoComplete` para email y contraseña.
- Conservar el email ingresado después de un error y no mostrar mensajes internos de Supabase ni detalles que revelen si una cuenta existe.
- Mostrar `Ingresando…` y deshabilitar el botón durante el envío para impedir inicios de sesión duplicados.
- Mantener la sesión mediante las cookies administradas por `@supabase/ssr`, reutilizando `utils/supabase/client.ts`, `utils/supabase/server.ts` y las variables públicas ya configuradas.
- Ampliar `utils/supabase/middleware.ts` y `proxy.ts` para refrescar la sesión y aplicar las reglas de acceso mediante `supabase.auth.getClaims()`.
- Proteger `/`, `/kids`, `/kids/[id]`, `/todos` y cualquier otra ruta de aplicación que no se declare pública.
- Mantener públicas únicamente `/login` y `/activate`, además de los recursos estáticos excluidos por el `matcher` existente.
- Redirigir a `/login?next=<ruta-original>` cuando un visitante anónimo solicite una ruta protegida, conservando también el query string original.
- Redirigir al feed `/` cuando un usuario autenticado abra `/login`.
- Mantener `/activate` accesible tanto para visitantes anónimos como autenticados porque su funcionalidad seguirá siendo visual.
- Después de un login válido, navegar al destino `next` sanitizado o a `/` cuando no exista un destino válido.
- Implementar logout mediante `POST` en `app/auth/signout/route.ts`, usando `signOut({ scope: 'local' })` para terminar solamente la sesión del navegador actual.
- Convertir el enlace de logout de `components/shared/Sidebar.tsx` en un formulario POST, reutilizando el mismo control en sidebar de escritorio y navegación móvil.
- Revalidar el layout después de login y logout para evitar renderizados con estado de autenticación obsoleto.
- Conservar las cookies refrescadas y los headers de caché de Supabase tanto en respuestas normales como en redirecciones del proxy.
- Agregar una comprobación de claims cercana a la consulta de datos de `app/todos/page.tsx`; el proxy será una barrera de navegación, no la única defensa para acceso a datos.
- Verificar el flujo real con el staff demo de SPEC 08 y finalizar las pruebas cerrando las sesiones creadas.
- Ejecutar lint, typecheck, build y pruebas manuales de navegador sobre los flujos anónimo, autenticado y de error.

**Out of scope (para specs futuras):**

- Registro libre, `signUp`, invitaciones, onboarding y activación real de cuentas.
- Crear contraseñas desde `/activate` o validar códigos de invitación.
- Recuperación o restablecimiento de contraseña; `¿Olvidaste tu contraseña?` permanece visual.
- Autenticación con OAuth, magic links, OTP, passkeys, MFA o proveedores externos.
- Autorización por `public.users.role` o `public.users.status` y destinos post-login diferentes para staff, familia o administrador.
- Exigir la existencia de un perfil en `public.users` para considerar válida una sesión.
- Crear perfiles automáticamente mediante triggers sobre `auth.users`.
- Cambios de esquema, datos, RLS, grants o migraciones en Supabase.
- Reemplazar los mocks del feed, niños o publicaciones por datos reales.
- Crear la tabla `todos` o corregir su consulta existente; esta spec únicamente protege esa ruta y su acceso a datos.
- Cerrar sesiones de otros navegadores o dispositivos.
- Agregar un test framework o nuevas dependencias.

## Data model

Esta feature no introduce tablas, columnas, enums ni registros nuevos. Supabase Auth conserva las credenciales y las sesiones; la aplicación no almacena contraseñas ni tokens en estructuras propias.

El estado temporal del formulario será:

```ts
type LoginFormState = {
  email: string;
  error: string | null;
};
```

Las rutas y destinos usarán estas constantes de negocio:

```ts
const PUBLIC_ROUTES = new Set(['/login', '/activate']);
const DEFAULT_AUTHENTICATED_PATH = '/';
```

Convenciones:

- `next` es un parámetro transitorio de query string; no se persiste.
- Un `next` válido debe representar una URL interna de este origen y no puede apuntar a `/login`, `/activate` ni `/auth/signout`.
- URLs absolutas externas, rutas con doble barra inicial, backslashes, caracteres de control o destinos que produzcan bucles se reemplazan por `/`.
- El password nunca se devuelve dentro de `LoginFormState` ni se escribe en logs.
- Las cookies de autenticación conservan los nombres y atributos definidos por Supabase; no se creará una cookie de sesión manual.
- La identidad para navegación se obtiene de `getClaims()`, no del objeto potencialmente no verificado de `getSession()`.
- El rol y el estado de `public.users` no participan en estas reglas.

## Implementation plan

1. **Crear la Server Action de login.** Agregar `app/(auth)/login/actions.ts` con `'use server'` y una acción compatible con el estado del formulario. Validar tipos, email y password antes de crear el cliente con `await cookies()` y `utils/supabase/server.ts`. Ejecutar `signInWithPassword`, devolver mensajes seguros en caso de error, sanitizar `next`, ejecutar `revalidatePath('/', 'layout')` y redirigir al destino válido. No registrar credenciales ni respuestas de Auth en logs.

2. **Crear el formulario interactivo.** Mover los campos y el botón actuales a `components/auth/LoginForm.tsx`. Conectar la acción con el estado de React para errores inline, mantener el email en el cliente y agregar un botón de envío que use el estado pendiente del formulario. Incorporar `name="email"`, `name="password"`, `autoComplete="email"`, `autoComplete="current-password"`, campos vacíos iniciales y textos `Iniciar sesión` / `Ingresando…`. Mantener intactos los estilos visuales de SPEC 03.

3. **Integrar el formulario en `/login`.** Actualizar `app/(auth)/login/page.tsx` para leer el `next` recibido mediante `searchParams`, entregarlo al formulario en un campo oculto y renderizar `LoginForm` dentro del panel derecho existente. Conservar el branding, el enlace a `/activate` y el placeholder visual de recuperación de contraseña.

4. **Convertir el proxy en guardia de navegación.** En Next.js 16, `middleware.ts` como convención de request está deprecado y fue reemplazado por `proxy.ts`: el único interceptor será el `proxy.ts` existente en la raíz, al mismo nivel que `app`, con export nombrado `proxy`. No crear otro `middleware.ts` raíz. Mantener `utils/supabase/middleware.ts` únicamente como módulo helper importado por ese proxy; su nombre es heredado y Next.js no lo ejecuta como Middleware. Renombrar su export `createClient` a `updateSession` y ajustar el import de la raíz, sin introducir una segunda capa de interceptores. Crear el cliente Supabase dentro de cada request y llamar a `getClaims()` inmediatamente después, sin trabajo intermedio. Mantener la escritura de cookies en request y response, incluidos los headers entregados a `setAll`. Aplicar las reglas de rutas públicas, redirección a `next`, salida de `/login` para usuarios autenticados y destino `/` por defecto. Centralizar la creación de redirects para copiar cookies y headers anti-caché desde la respuesta de Supabase. Conservar el `matcher` que excluye assets estáticos.

5. **Agregar el endpoint de logout.** Crear `app/auth/signout/route.ts` con únicamente `POST`. Crear un cliente por request, comprobar claims, ejecutar `signOut({ scope: 'local' })`, revalidar `/` a nivel layout y responder con redirect `302` a `/login`. Si Supabase rechaza el cierre, responder con un error genérico sin afirmar que la sesión terminó ni exponer el error interno.

6. **Conectar los controles de logout.** Sustituir en `components/shared/Sidebar.tsx` el `<Link href="#">` por un `<form action="/auth/signout" method="post">` con un botón que conserve el icono, título, `aria-label` y clases actuales. La reutilización de `SidebarContent` debe habilitar el mismo comportamiento en escritorio y en el drawer de `MobileNav` sin duplicar lógica.

7. **Reforzar el acceso a datos de `/todos`.** Actualizar `app/todos/page.tsx` para validar claims antes de ejecutar la consulta actual y redirigir a `/login?next=/todos` si no existen. Mantener intacta la consulta posterior y no crear la tabla ausente. Con este paso, todas las rutas actuales quedan cubiertas por el proxy y el único acceso servidor a datos conserva una verificación propia.

## Acceptance criteria

### Login y estados de UI

- [x] `/login` carga con email y contraseña vacíos.
- [x] Los inputs usan los nombres `email` y `password`, son obligatorios y tienen los valores `autoComplete` acordados.
- [x] Enviar campos vacíos o un email inválido muestra validación inline y no crea una sesión.
- [x] Una contraseña incorrecta muestra `Email o contraseña incorrectos` sin revelar si el email está registrado.
- [x] Después de un login fallido se conserva el email y no aparece el mensaje interno devuelto por Supabase.
- [x] Durante el envío, el botón se deshabilita y cambia su texto a `Ingresando…`.
- [x] El estado pendiente impide enviar dos solicitudes de login desde el mismo formulario.
- [x] Un error de servicio distinto de credenciales inválidas muestra un mensaje genérico de reintento y no expone detalles técnicos.
- [x] El diseño, los textos principales y los enlaces existentes de `/login` se mantienen según SPEC 03.

### Navegación y sesión

- [x] Un login válido sin `next` crea la sesión real del staff demo y redirige a `/`.
- [x] Un visitante anónimo que abre `/kids` es redirigido a `/login?next=%2Fkids`.
- [x] Un visitante anónimo que abre `/kids/mateo?tab=info` conserva ruta y query en el parámetro `next`.
- [x] Después del login, un `next` interno válido devuelve al usuario a la ruta solicitada originalmente.
- [x] Un `next` absoluto externo, con `//`, backslash o hacia una ruta de autenticación termina en `/` y nunca en otro origen.
- [x] Las rutas `/`, `/kids`, `/kids/[id]` y `/todos` exigen autenticación al acceder directamente y mediante navegación cliente.
- [x] Una ruta desconocida no declarada pública también exige autenticación antes de mostrar su resultado.
- [x] `/login` permanece accesible para visitantes anónimos.
- [x] Un usuario autenticado que abre `/login` es redirigido a `/`.
- [x] `/activate` permanece accesible para visitantes anónimos y autenticados.
- [x] Recargar `/` después de iniciar sesión conserva el acceso sin pedir credenciales nuevamente.
- [x] El proxy llama a `getClaims()` inmediatamente después de crear el cliente Supabase.
- [x] Las respuestas normales y los redirects del proxy conservan las cookies de sesión y los headers anti-caché entregados por Supabase.
- [x] Los assets excluidos por el `matcher` cargan sin pasar por una redirección de autenticación.

### Logout

- [x] El icono actual de logout envía `POST /auth/signout` en el sidebar de escritorio.
- [x] El mismo logout está disponible y funciona en el drawer móvil.
- [x] `GET /auth/signout` no ejecuta cierre de sesión.
- [x] La implementación usa explícitamente `signOut({ scope: 'local' })`.
- [x] Después de logout, `/login` queda accesible y una nueva navegación a una ruta protegida vuelve a pedir autenticación.
- [x] Con dos contextos de navegador autenticados, cerrar sesión en uno no elimina el acceso del otro.
- [x] Un fallo de Supabase durante logout no redirige como si la sesión hubiera terminado ni muestra detalles internos.

### Defensa y calidad

- [x] `app/todos/page.tsx` comprueba claims antes de ejecutar su consulta de datos.
- [x] Ningún Server Action o Route Handler confía únicamente en el proxy para autorizar su operación.
- [x] El código no utiliza `getSession()` para decidir identidad o acceso.
- [x] El código no utiliza `user_metadata`, `role` ni `status` para autorizar rutas.
- [x] No se agregan claves `service_role` o secretas al navegador ni a variables `NEXT_PUBLIC_*`.
- [x] No se agregan migraciones, tablas, perfiles, usuarios permanentes ni datos nuevos en Supabase.
- [x] La verificación exitosa utiliza `staff@opendaycare.test` y las sesiones de prueba quedan cerradas al finalizar.
- [x] La spec no modifica la consulta de `todos` ni crea su tabla actualmente ausente.
- [x] `npm run lint` pasa sin errores.
- [x] `npx tsc --noEmit` pasa sin errores.
- [x] `npm run build` pasa sin errores.
- [x] Los flujos de login, error y logout no generan errores inesperados en la consola del navegador.

## Decisions

- **Sí:** Server Action para `signInWithPassword`. Mantiene la validación y la escritura de cookies en servidor y evita construir un flujo de autenticación exclusivamente en el navegador.
- **Sí:** Client Component únicamente para la interactividad del formulario. El layout de `/login` permanece en servidor y conserva el diseño existente.
- **Sí:** Campos vacíos al cargar `/login`. Las credenciales demo no se precargan en la interfaz.
- **Sí:** Errores genéricos inline y estado `Ingresando…`. Mejora el feedback sin filtrar información de cuentas.
- **Sí:** `proxy.ts` como guardia centralizada de navegación. Context7 confirma que Next.js 16 deprecó la convención `middleware.ts` y que el único interceptor debe estar en el `proxy.ts` raíz, al mismo nivel que `app`.
- **Sí:** Conservar `utils/supabase/middleware.ts` como helper interno. Next.js permite modularizar el proxy mediante imports y Supabase sigue el mismo patrón; el nombre de este módulo no lo convierte en otro Middleware y evitamos renombrar un archivo existente solo por claridad cosmética.
- **Sí:** `getClaims()` para las decisiones del proxy. Verifica los claims del JWT y sigue la integración SSR vigente de Supabase.
- **No:** `getSession()` como fuente de identidad para autorización. Su objeto de usuario proviene del almacenamiento y no debe considerarse una validación suficiente.
- **Sí:** Comprobaciones adicionales cerca de datos y acciones de servidor. Next.js define el proxy como control optimista, no como única frontera de seguridad.
- **Sí:** Copiar cookies y headers de Supabase a los redirects. Evita perder un refresh de sesión al redirigir y previene respuestas autenticadas cacheables.
- **Sí:** `next` sanitizado y `/` como destino por defecto. Conserva la navegación intentada sin permitir open redirects ni bucles entre pantallas de auth.
- **Sí:** `/login` y `/activate` públicas. `/activate` sigue siendo visual y accesible incluso con sesión.
- **Sí:** Logout con Route Handler `POST`. Evita cerrar sesión mediante un enlace GET susceptible de ejecución accidental o prefetch.
- **Sí:** `scope: 'local'`. El usuario eligió terminar solamente la sesión del navegador actual.
- **Sí:** Reutilizar `SidebarContent`. Un único formulario cubre escritorio y móvil sin modificar `MobileNav.tsx`.
- **Sí:** Autenticación sin autorización por perfil. `role`, `status` y la existencia de `public.users` quedan fuera, como se confirmó durante la definición.
- **Sí:** Reutilizar los helpers y las variables publishable actuales. No hacen falta paquetes ni credenciales adicionales.
- **Sí:** Probar con el staff demo existente. Permite verificar Supabase real sin crear datos permanentes.
- **No:** Registro, activación, invitaciones o recuperación de contraseña. Requieren reglas de onboarding y flujos propios.
- **No:** Migrar páginas a nuevos route groups o reescribir los mocks. La protección se incorpora mediante el proxy existente con cambios mínimos.
- **No:** Crear `public.todos` ni reparar esa funcionalidad. Su modelo pertenece a otra spec.

## Risks

| Risk | Mitigation |
| ---- | ---------- |
| El proxy realiza una comprobación optimista y no sustituye la autorización de datos o Server Actions. | Validar claims en el Route Handler y en el acceso servidor a datos; mantener RLS como frontera para las tablas reales. |
| Un parámetro `next` mal formado puede producir un open redirect o un bucle. | Aceptar solamente rutas internas seguras, excluir rutas de autenticación y usar `/` como fallback. |
| Crear un redirect nuevo puede descartar cookies refrescadas o headers anti-caché. | Centralizar redirects del proxy y transferir explícitamente cookies y headers desde la respuesta de Supabase. |
| Los claims de un JWT pueden no reflejar una revocación inmediata o cambios recientes del usuario. | No usar claims para autorización de negocio sensible; incorporar `getUser()` o comprobaciones de sesión más estrictas en una futura spec que las necesite. |
| Los mensajes de Auth pueden revelar existencia de cuentas o detalles internos. | Mapear errores a textos genéricos en español y no registrar credenciales ni respuestas sensibles. |
| La contraseña del staff demo está documentada en el repositorio. | Usarla solamente para pruebas, cerrar las sesiones creadas y retirar o deshabilitar la cuenta antes de producción. |
| `/todos` consulta una tabla que no existe en el proyecto remoto. | Limitar esta spec a autenticación y protección; no crear datos ni incluir la reparación funcional de esa página. |
| El botón Atrás puede mostrar contenido previamente almacenado por el navegador después de logout. | Verificar siempre una navegación o recarga posterior y conservar las cabeceras anti-caché de las respuestas de autenticación. |

## What is **not** in this spec

- Registro, activación real, invitaciones, onboarding y recuperación de contraseña.
- OAuth, magic links, OTP, passkeys o MFA.
- Autorización por rol, estado o existencia del perfil.
- Logout en otros dispositivos.
- Cambios de base de datos, migraciones, RLS o datos semilla.
- Integración real del feed, niños, publicaciones o `todos`.
- Nuevas dependencias o un test framework.

Cada uno de esos cambios, si llega, va en su propia spec.
