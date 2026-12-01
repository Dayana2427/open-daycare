# SPEC 08 — Tabla `users`, enums y staff de prueba

> **Estado:** Implementado
> **Depende de:** SPEC 07 (`daycares-table`)
> **Fecha:** 2026-12-01
> **Objetivo:** Crear el modelo de usuarios de OpenDayCare con sus enums, pertenencia obligatoria a una guardería, acceso al propio perfil y un staff demo autenticable.

## Scope

**In:**

- Crear los enums `public.user_role` y `public.user_status` con los valores definidos en la referencia.
- Crear `public.users` con las diez columnas definidas para perfiles de aplicación.
- Relacionar cada usuario con una única guardería y permitir que una guardería tenga muchos usuarios.
- Usar el mismo UUID de `auth.users` como PK de `public.users`.
- Agregar restricciones, valores por defecto y un índice sobre `daycare_id`.
- Actualizar `updated_at` automáticamente mediante un trigger `BEFORE UPDATE`.
- Habilitar RLS y permitir que cada usuario autenticado lea únicamente su propio perfil.
- Configurar grants explícitos: ningún acceso para `anon` y solo `SELECT` para `authenticated`.
- Crear un staff demo capaz de iniciar sesión:
  - Nombre: `Staff Demo`.
  - Email: `staff@opendaycare.test`.
  - Contraseña temporal: `OpenDayCare-Test-2026!`.
  - Guardería: `Guardería Sala Soles`.
  - Rol: `staff`.
  - Estado: `active`.
- Crear sus registros vinculados en `auth.users`, `auth.identities` y `public.users` dentro de la migración.
- Aplicar una única migración remota mediante `apply_migration` con el nombre `create_users_table`.
- Guardar localmente `supabase/migrations/<versión>_create_users_table.sql` con exactamente el SQL aplicado.
- Verificar estructura, enums, relaciones, trigger, grants, RLS, autenticación y acceso al propio perfil.
- Probar las operaciones destructivas y los casos RLS adicionales dentro de transacciones que terminen en `ROLLBACK`.
- Ejecutar los advisors de seguridad, rendimiento y salud.
- Registrar las verificaciones y la versión aplicada en esta spec.

**Out of scope (para specs futuras):**

- Crear un trigger sobre `auth.users` para generar perfiles automáticamente.
- Implementar signup, invitaciones u onboarding.
- Crear otros enums o tablas del modelo.
- Duplicar `email`, contraseña o hashes en `public.users`.
- Agregar políticas de escritura o lectura de perfiles ajenos.
- Implementar autorización basada en `role` o `status`.
- Modificar las políticas RLS de `public.daycares`.
- Integrar Supabase Auth con las pantallas de Next.js.
- Generar tipos TypeScript o instalar clientes Supabase.
- Instalar Supabase CLI, levantar un stack local o crear una rama remota.
- Crear usuarios permanentes adicionales al staff demo.

## Data model

### Enums

```sql
create type public.user_role as enum (
  'staff',
  'parent',
  'admin'
);

create type public.user_status as enum (
  'pending',
  'active'
);
```

Los valores persistidos estarán en inglés. Las etiquetas en español pertenecen a la capa de UI.

### Tabla `public.users`

```sql
create table public.users (
  id uuid primary key
    references auth.users(id) on delete cascade,
  daycare_id uuid not null
    references public.daycares(id) on delete restrict,
  role public.user_role not null,
  status public.user_status not null default 'active',
  full_name text not null,
  avatar_url text,
  notify_on_post boolean not null default true,
  daily_summary_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint users_full_name_not_blank
    check (btrim(full_name) <> '')
);

create index users_daycare_id_idx
  on public.users (daycare_id);
```

Convenciones:

- `id` no tiene valor generado por defecto porque debe coincidir con `auth.users.id`.
- Eliminar la cuenta de Auth elimina el perfil mediante `ON DELETE CASCADE`.
- `daycare_id` es obligatorio y representa la relación `daycares 1 — N users`.
- `ON DELETE RESTRICT` impide borrar una guardería que todavía tiene usuarios.
- `role` se asigna explícitamente y no tiene valor por defecto.
- `status` usa `active` por defecto.
- `full_name` no admite `NULL`, cadenas vacías ni espacios exclusivamente.
- `avatar_url` es nullable.
- Los indicadores de notificaciones son obligatorios y comienzan en `true`.
- `users_daycare_id_idx` soporta las consultas por guardería y las comprobaciones de la FK.

### Mantenimiento de `updated_at`

Se creará `public.set_users_updated_at()` como función `SECURITY INVOKER`.

Un trigger `BEFORE UPDATE` asignará `new.updated_at = now()` antes de cada actualización.

La función tendrá `search_path = ''` y se revocará su ejecución directa de `PUBLIC`, `anon` y `authenticated`.

### RLS y grants

```sql
alter table public.users enable row level security;

revoke all on table public.users from anon, authenticated;
grant select on table public.users to authenticated;

create policy "Users can view their own profile"
on public.users for select
to authenticated
using ((select auth.uid()) = id);
```

- No habrá políticas `INSERT`, `UPDATE` o `DELETE`.
- `authenticated` tendrá únicamente el grant `SELECT`.
- `anon` no tendrá acceso a la tabla.
- No se modificarán los grants administrativos necesarios para uso interno del backend.
- `public.daycares` conservará exactamente sus políticas actuales.

### Staff demo

La semilla creará una sola identidad con estos datos:

| Registro | Datos |
| --- | --- |
| `auth.users` | UUID generado, email demo, contraseña cifrada, email confirmado y metadatos de nombre |
| `auth.identities` | Mismo UUID como `user_id`, proveedor `email` e `identity_data` con `sub` y `email` |
| `public.users` | Mismo UUID, guardería Sala Soles, `staff`, `active` y nombre `Staff Demo` |

Convenciones de la semilla:

- El UUID se generará una vez con `gen_random_uuid()` y se reutilizará en los tres registros.
- No se fijará manualmente el UUID de la guardería.
- La guardería se buscará por el nombre exacto `Guardería Sala Soles`.
- La migración fallará si esa búsqueda no devuelve exactamente una guardería.
- La contraseña se almacenará en Auth mediante `extensions.crypt()` y `extensions.gen_salt('bf')`.
- `pgcrypto` ya está instalado; su disponibilidad se volverá a comprobar antes de aplicar.
- `raw_user_meta_data` contendrá el nombre, pero no se utilizará para autorización.
- La semilla se ejecutará una única vez como parte de la migración; no se diseñará para reejecuciones manuales.

## Implementation plan

1. **Confirmar prerrequisitos y capturar la línea base.** Verificar que `public.users` y sus enums no existen, que `Guardería Sala Soles` aparece exactamente una vez, que el email demo no está registrado y que `pgcrypto` está disponible. Registrar las políticas actuales de `daycares` para confirmar después que no cambiaron.

2. **Aplicar el modelo y la semilla.** Ejecutar mediante `apply_migration` una migración atómica llamada `create_users_table`. Incluirá los enums, la tabla, el índice, la función y trigger de `updated_at`, los grants, RLS, la política de lectura propia y los tres registros del staff demo.

3. **Registrar la migración localmente.** Consultar la versión asignada por Supabase y crear `supabase/migrations/<versión>_create_users_table.sql` con exactamente las sentencias aplicadas. Confirmar que aparece una sola vez en el historial remoto.

4. **Comprobar estructura y datos.** Inspeccionar enums, columnas, defaults, restricciones, FKs, índice, grants, RLS y políticas. Confirmar que el staff tiene la misma identidad en Auth y en el perfil, y que pertenece a Sala Soles.

5. **Comprobar comportamiento.** Verificar en transacciones revertibles que:
   - Una guardería admite más de un usuario.
   - Un nombre vacío es rechazado.
   - Borrar Auth elimina el perfil.
   - Borrar una guardería con usuarios es rechazado.
   - Un `UPDATE` posterior modifica `updated_at`.
   - Un usuario no propietario no puede leer el perfil del staff.
   - Los clientes no pueden insertar, actualizar ni borrar perfiles.

6. **Comprobar Auth y Data API.** Obtener la URL del proyecto y una clave publicable. Iniciar sesión mediante el endpoint de Auth con las credenciales demo. Usar el access token para consultar `public.users` y confirmar que devuelve únicamente el perfil del staff. Confirmar también que una consulta anónima no obtiene datos.

7. **Ejecutar advisors y cerrar la trazabilidad.** Ejecutar los advisors de seguridad, rendimiento y salud. Corregir mediante otra migración cualquier problema nuevo atribuible a este cambio. Comparar el archivo local con el historial remoto, marcar los criterios comprobados y registrar la versión aplicada en la spec.

## Acceptance criteria

- [x] `public.user_role` contiene exactamente `staff`, `parent` y `admin`, en ese orden.
- [x] `public.user_status` contiene exactamente `pending` y `active`, en ese orden.
- [x] `public.users` contiene únicamente las diez columnas acordadas.
- [x] `id` es PK y FK hacia `auth.users(id)` con `ON DELETE CASCADE`.
- [x] `id` no tiene un valor generado por defecto independiente de Auth.
- [x] `daycare_id` es `uuid NOT NULL` y referencia `public.daycares(id)` con `ON DELETE RESTRICT`.
- [x] Existe un índice cuya primera columna es `daycare_id`.
- [x] Una prueba revertible confirma que una misma guardería puede tener dos usuarios.
- [x] Una prueba revertible confirma que no se puede borrar una guardería que todavía tiene usuarios.
- [x] `role` es `public.user_role NOT NULL` y no tiene valor por defecto.
- [x] `status` es `public.user_status NOT NULL` y su valor por defecto es `active`.
- [x] `full_name` rechaza valores nulos, cadenas vacías y cadenas compuestas solo por espacios.
- [x] `avatar_url` admite `NULL`.
- [x] `notify_on_post` y `daily_summary_enabled` son `boolean NOT NULL` con valor por defecto `true`.
- [x] `created_at` y `updated_at` son `timestamptz NOT NULL` con valor inicial `now()`.
- [x] Un `UPDATE` posterior al alta modifica automáticamente `updated_at`.
- [x] La función del trigger no es `SECURITY DEFINER` y su ejecución directa no está disponible para clientes.
- [x] RLS está habilitado en `public.users`.
- [x] `anon` no tiene grants sobre `public.users`.
- [x] `authenticated` tiene únicamente el grant `SELECT`.
- [x] La política `SELECT` exige que `public.users.id` coincida con `(select auth.uid())`.
- [x] No existen políticas de inserción, actualización o borrado para clientes.
- [x] Una prueba con otro usuario no devuelve el perfil del staff ni permite modificarlo.
- [x] Las políticas y grants de `public.daycares` permanecen sin cambios.
- [x] Existe exactamente una cuenta Auth con el email `staff@opendaycare.test`.
- [x] La cuenta tiene email confirmado, una identidad `email` y una contraseña cifrada.
- [x] El perfil del staff comparte el UUID de la cuenta Auth.
- [x] El perfil tiene `full_name = 'Staff Demo'`, `role = 'staff'` y `status = 'active'`.
- [x] El `daycare_id` del perfil corresponde a la única guardería llamada `Guardería Sala Soles`.
- [x] El inicio de sesión con las credenciales demo devuelve un access token válido.
- [x] Una consulta al Data API con ese token devuelve únicamente el perfil del staff.
- [x] Una consulta anónima a `public.users` no devuelve datos.
- [x] No se creó ningún trigger para generar perfiles automáticamente desde `auth.users`.
- [x] Las pruebas con usuarios adicionales o borrados terminaron en `ROLLBACK` y no dejaron datos permanentes.
- [x] Existe `supabase/migrations/<versión>_create_users_table.sql` con el mismo contenido y versión registrados en Supabase.
- [x] La migración `create_users_table` aparece exactamente una vez en el historial remoto.
- [x] Se ejecutaron los advisors de seguridad, rendimiento y salud; cualquier hallazgo nuevo atribuible quedó corregido o documentado.
- [x] No se modificaron archivos de la aplicación Next.js.

## Implementation record

- **Fecha de aplicación:** 2026-12-01.
- **Migración principal:** `20261201214553_create_users_table`, registrada exactamente una vez en el historial remoto.
- **Migración correctiva aprobada:** `20261201220037_fix_users_demo_auth_tokens`, registrada exactamente una vez en el historial remoto.
- **Integridad de las migraciones locales:** el contenido de ambos archivos coincide byte a byte con `supabase_migrations.schema_migrations.statements[1]`.
  - `20261201214553_create_users_table.sql`: MD5 `0b908d39817cae9aa57840e5d1c5cc6d`.
  - `20261201220037_fix_users_demo_auth_tokens.sql`: MD5 `3664fb1d0be3f0241a045d72097845cd`.
- **Estructura y datos:** enums, diez columnas, defaults, restricciones, FKs, índice, función, trigger, grants, RLS, políticas y staff demo inspeccionados correctamente. Las políticas y grants de `public.daycares` permanecen iguales a la línea base.
- **Comportamiento:** once pruebas superadas dentro de una transacción terminada en `ROLLBACK`; no quedaron cuentas ni perfiles de prueba y solo permanece el perfil del staff demo.
- **Auth y Data API:** inicio de sesión `200` con access token Bearer; consulta autenticada `200` con únicamente el perfil del staff; consulta anónima `401` con SQLSTATE `42501` y sin datos.
- **Advisors ejecutados el 2026-12-01:**
  - Seguridad: comprobación completa, sin hallazgos nuevos atribuibles a esta spec. Se mantienen documentados los hallazgos no atribuibles: ejecución de `public.rls_auto_enable()` por `anon` y `authenticated`, protección de contraseñas filtradas deshabilitada y `public.daycares` con RLS pero sin políticas.
  - Rendimiento: comprobación completa, sin hallazgos.
  - Salud: comprobación completa, sin hallazgos.
- **Aplicación:** no se modificaron archivos de Next.js.

## Decisions

- **Sí:** Crear únicamente `user_role` y `user_status`. Son los enums requeridos por `users`; los demás pertenecen a futuras tablas.
- **Sí:** Compartir `public.users` entre staff, padres y administradores. La diferenciación se realiza mediante `role`.
- **Sí:** Usar el UUID de Auth como PK. Evita duplicar identidades y mantiene la integridad con Supabase Auth.
- **No:** Guardar email o contraseña en `public.users`. Esos datos pertenecen exclusivamente a Supabase Auth.
- **Sí:** Exigir una guardería por usuario. Un usuario pertenece a una guardería y una guardería puede tener muchos usuarios.
- **Sí:** Restringir el borrado de guarderías con usuarios. Evita eliminar perfiles accidentalmente o dejar cuentas Auth huérfanas.
- **No:** Borrar perfiles en cascada al borrar una guardería. La reasignación o eliminación debe ser explícita.
- **Sí:** Indexar `daycare_id`. PostgreSQL no indexa automáticamente las columnas FK.
- **Sí:** Validar `full_name` con `NOT NULL` y `CHECK`. Todo perfil necesita un nombre utilizable.
- **Sí:** Automatizar `updated_at`. Su valor representará la última actualización sin depender de cada consumidor.
- **No:** Crear ahora el trigger de altas desde `auth.users`. El onboarding necesita reglas confiables para asignar rol y guardería.
- **No:** Leer rol o guardería desde `raw_user_meta_data`. Es editable por el usuario y no es una fuente segura de autorización.
- **Sí:** Permitir únicamente la lectura del propio perfil. Es el acceso mínimo necesario para probar la integración.
- **No:** Permitir lectura de toda la guardería o escritura desde el cliente. No existe todavía un caso de uso aprobado.
- **Sí:** Configurar grants explícitos junto con RLS. Las políticas no sustituyen los permisos de tabla.
- **Sí:** Crear el staff autenticable directamente en la migración. Mantiene todos los cambios de datos versionados, como exige el proyecto.
- **No:** Crear el staff mediante una operación manual o Admin API fuera de la migración. Dejaría el entorno sin una semilla reproducible.
- **Sí:** Generar el UUID durante la semilla y buscar la guardería por nombre. Evita hardcodear referencias a IDs generados.
- **No:** Hacer reejecutable manualmente la semilla Auth. La migración se aplica una vez y una reejecución podría afectar una cuenta existente.
- **Sí:** Usar credenciales demo visibles exclusivamente para pruebas. Fue una decisión confirmada y no deben emplearse con datos reales.
- **No:** Modificar `daycares`. Su exposición se decidirá cuando exista un caso de uso concreto.
- **No:** Integrar Next.js ni generar tipos TypeScript. Esta spec termina en la base de datos y su verificación.
- **No:** Incorporar Supabase CLI o un stack local. Se mantiene el flujo MCP ya utilizado en SPEC 07.
- **Sí (corrección aprobada durante la implementación):** Aplicar la migración adicional `20261201220037_fix_users_demo_auth_tokens`. La versión actual de Auth no admite `NULL` al leer `confirmation_token`; la corrección asigna cadenas vacías a `confirmation_token`, `recovery_token`, `email_change` y `email_change_token_new` del staff demo. La migración original se conserva exactamente como fue aplicada y esta excepción a la previsión inicial de una única migración queda documentada.

## Risks

| Risk | Mitigation |
| ---- | ---------- |
| Insertar directamente en `auth.users` y `auth.identities` depende de objetos administrados por Supabase que pueden cambiar. | Inspeccionar columnas, constraints e índices antes de aplicar y comprobar un inicio de sesión real inmediatamente después. |
| La contraseña demo quedará versionada y cualquier persona con acceso al repositorio podría autenticarse. | Usarla únicamente en el entorno de pruebas, nunca con datos reales y eliminar o deshabilitar la cuenta antes de producción. |
| `daycares.name` no es único y podrían existir varias guarderías llamadas Sala Soles. | Abortar la semilla si la búsqueda exacta no devuelve exactamente una fila. |
| Las futuras cuentas creadas por Auth no tendrán perfil porque no existe un trigger de onboarding. | Documentar que el alta de perfiles es obligatoria en la futura spec de onboarding antes de habilitar esos flujos. |
| La política de lectura propia no impide iniciar sesión ni autoriza otras tablas según rol o estado. | No interpretarla como autorización completa; las políticas por rol y estado se diseñarán con sus respectivos casos de uso. |
| La función de `updated_at` podría quedar expuesta innecesariamente como función RPC. | Usar `SECURITY INVOKER`, fijar `search_path` y revocar su ejecución directa a los roles cliente. |
| La migración se aplica directamente al proyecto remoto sin una ejecución previa en un stack local. | Confirmar prerrequisitos, aplicar una única migración atómica y ejecutar inmediatamente las verificaciones estructurales y funcionales. |
| Una prueba destructiva podría dejar cambios si no se revierte correctamente. | Ejecutar cada prueba dentro de una transacción con `ROLLBACK` y comprobar después que solo permanece el staff demo. |

## What is **not** in this spec

- Trigger de creación automática de perfiles.
- Signup, invitaciones u onboarding.
- Tablas o enums adicionales.
- Autorización por rol o estado.
- Lectura de perfiles ajenos o escritura desde clientes.
- Cambios en `public.daycares`.
- Integración con Next.js o login visual.
- Tipos TypeScript o clientes Supabase.
- Supabase CLI, stack local o ramas remotas.
- Usuarios permanentes distintos del staff demo.

Cada uno de esos cambios, si llega, va en su propia spec.
