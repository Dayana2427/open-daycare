create type public.user_role as enum (
  'staff',
  'parent',
  'admin'
);

create type public.user_status as enum (
  'pending',
  'active'
);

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

create function public.set_users_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  new.updated_at = now();
  return new;
end;
$function$;

create trigger users_set_updated_at
before update on public.users
for each row
execute function public.set_users_updated_at();

revoke all on function public.set_users_updated_at() from public;
revoke all on function public.set_users_updated_at() from anon;
revoke all on function public.set_users_updated_at() from authenticated;

alter table public.users enable row level security;

revoke all on table public.users from anon, authenticated;
grant select on table public.users to authenticated;

create policy "Users can view their own profile"
on public.users for select
to authenticated
using ((select auth.uid()) = id);

do $seed$
declare
  demo_user_id uuid;
  demo_daycare_id uuid;
  daycare_matches bigint;
begin
  select count(*)
  into daycare_matches
  from public.daycares as daycare
  where daycare.name = 'Guardería Sala Soles';

  if daycare_matches <> 1 then
    raise exception
      'Expected exactly one daycare named Guardería Sala Soles, found %',
      daycare_matches;
  end if;

  select daycare.id
  into demo_daycare_id
  from public.daycares as daycare
  where daycare.name = 'Guardería Sala Soles';

  select gen_random_uuid() into demo_user_id;

  insert into auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  ) values (
    '00000000-0000-0000-0000-000000000000'::uuid,
    demo_user_id,
    'authenticated',
    'authenticated',
    'staff@opendaycare.test',
    extensions.crypt('OpenDayCare-Test-2026!', extensions.gen_salt('bf')),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Staff Demo"}'::jsonb,
    now(),
    now()
  );

  insert into auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    created_at,
    updated_at
  ) values (
    demo_user_id,
    demo_user_id,
    demo_user_id::text,
    jsonb_build_object(
      'sub', demo_user_id::text,
      'email', 'staff@opendaycare.test'
    ),
    'email',
    now(),
    now()
  );

  insert into public.users (
    id,
    daycare_id,
    role,
    status,
    full_name
  ) values (
    demo_user_id,
    demo_daycare_id,
    'staff',
    'active',
    'Staff Demo'
  );
end;
$seed$;