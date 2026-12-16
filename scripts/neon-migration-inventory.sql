-- Read-only inventory for the Supabase source and a compatible staging target.
-- Emits counts and sizes only. Keeps customer records and scheduler secrets out of logs.
with relation_sizes as (
  select n.nspname as schema_name, sum(pg_total_relation_size(c.oid)) as bytes
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'm', 'S') and n.nspname in ('public', 'auth')
  group by n.nspname
),
auth_dependencies as (
  select count(*) as foreign_keys
  from pg_constraint con
  join pg_class src on src.oid = con.conrelid
  join pg_namespace src_schema on src_schema.oid = src.relnamespace
  where con.contype = 'f' and src_schema.nspname = 'public'
    and con.confrelid = 'auth.users'::regclass
),
gallery as (
  select count(*) as total,
    count(*) filter (where storage_path like 'r2:%') as r2,
    count(*) filter (where public_url like '%/storage/v1/object/public/product-images/%') as legacy
  from public.product_images
)
select jsonb_build_object(
  'postgres_major', current_setting('server_version_num')::integer / 10000,
  'database_bytes', pg_database_size(current_database()),
  'schema_bytes', (select jsonb_object_agg(schema_name, bytes) from relation_sizes),
  'extensions', (select jsonb_object_agg(extname, extversion) from pg_extension),
  'migration_tail', (select jsonb_agg(version order by version) from (
    select version from supabase_migrations.schema_migrations order by version desc limit 20
  ) tail),
  'public_foreign_keys_to_auth_users', (select foreign_keys from auth_dependencies),
  'row_counts', jsonb_build_object(
    'products', (select count(*) from public.products),
    'active_products', (select count(*) from public.products where is_active),
    'variants', (select count(*) from public.product_variants),
    'manto_links', (select count(*) from public.manto_product_sources),
    'orders', (select count(*) from public.orders),
    'payments', (select count(*) from public.payments),
    'payment_checkouts', (select count(*) from public.online_checkouts),
    'crm_customers', (select count(*) from public.crm_customers),
    'auth_users', (select count(*) from auth.users),
    'confirmed_phone_users', (select count(*) from auth.users where phone_confirmed_at is not null),
    'staff', (select count(*) from public.store_members)
  ),
  'gallery', (select to_jsonb(gallery) from gallery),
  'size_guides', (
    select jsonb_build_object(
      'products_with_legacy_primary', count(*) filter (where size_guide_image_url like '%/storage/v1/object/public/product-images/%'),
      'products_with_legacy_extra', count(*) filter (where exists (
        select from unnest(size_guide_extra_image_urls) as u(url)
        where url like '%/storage/v1/object/public/product-images/%'
      ))
    ) from public.products
  )
) as inventory;
