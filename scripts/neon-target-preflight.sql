-- Run on an empty Neon staging branch before translating or restoring the schema.
select jsonb_build_object(
  'postgres_major', current_setting('server_version_num')::integer / 10000,
  'tatami_already_present', to_regclass('public.shop_settings') is not null,
  'extension_availability', (
    select jsonb_object_agg(expected.name, available.default_version)
    from (values ('pgcrypto'), ('uuid-ossp'), ('http'), ('pg_net'), ('pg_cron'), ('supabase_vault')) expected(name)
    left join pg_available_extensions available on available.name = expected.name
  ),
  'roles_present', (
    select jsonb_object_agg(expected.name, roles.oid is not null)
    from (values ('anon'), ('anonymous'), ('authenticated'), ('authenticator'), ('service_role'), ('supabase_auth_admin')) expected(name)
    left join pg_roles roles on roles.rolname = expected.name
  ),
  'auth_interfaces', jsonb_build_object(
    'users_relation', to_regclass('auth.users') is not null,
    'uid_function', to_regprocedure('auth.uid()') is not null,
    'neon_user_id_function', to_regprocedure('auth.user_id()') is not null
  )
) as preflight;
