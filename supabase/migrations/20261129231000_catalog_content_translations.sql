begin;

alter table public.products add column translations jsonb not null default '{}'::jsonb
  check (jsonb_typeof(translations) = 'object');
alter table public.categories add column translations jsonb not null default '{}'::jsonb
  check (jsonb_typeof(translations) = 'object');

create function public.legacy_catalog_translations(row_data jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'en', jsonb_strip_nulls(jsonb_build_object(
      'name', coalesce(nullif(row_data->>'name_en', ''),
        case when btrim(coalesce(row_data->>'name_uk', '')) = '' then row_data->>'name' end),
      'description', coalesce(nullif(row_data->>'description_en', ''),
        case when btrim(coalesce(row_data->>'description_uk', '')) = '' then row_data->>'description' end),
      'sizeGuide', nullif(row_data->>'size_guide_en', ''),
      'composition', nullif(row_data->>'composition_en', ''),
      'careInstructions', nullif(row_data->>'care_instructions_en', '')
    )),
    'uk', jsonb_strip_nulls(jsonb_build_object(
      'name', nullif(row_data->>'name_uk', ''),
      'description', nullif(row_data->>'description_uk', ''),
      'sizeGuide', nullif(row_data->>'size_guide', ''),
      'composition', nullif(row_data->>'composition', ''),
      'careInstructions', nullif(row_data->>'care_instructions', '')
    ))
  );
$$;

create function public.legacy_banner_translations(settings jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'en', jsonb_strip_nulls(jsonb_build_object(
      'kicker', nullif(settings->>'kicker_en', ''),
      'title', nullif(settings->>'title_en', ''),
      'description', nullif(settings->>'description_en', '')
    )),
    'uk', jsonb_strip_nulls(jsonb_build_object(
      'kicker', nullif(settings->>'kicker_uk', ''),
      'title', nullif(settings->>'title_uk', ''),
      'description', nullif(settings->>'description_uk', '')
    ))
  );
$$;

-- Preserve the storefront sort order and audit history during the backfill.
alter table public.products disable trigger products_updated;
alter table public.products disable trigger crm_audit_change;
alter table public.categories disable trigger crm_audit_change;
alter table public.storefront_banners disable trigger crm_audit_change;
alter table public.storefront_language_packs disable trigger crm_audit_change;

update public.products p set translations = public.legacy_catalog_translations(to_jsonb(p));
update public.categories c set translations = public.legacy_catalog_translations(to_jsonb(c));
update public.storefront_banners set
  desktop_settings = jsonb_set(desktop_settings, '{translations}', public.legacy_banner_translations(desktop_settings)),
  mobile_settings = jsonb_set(mobile_settings, '{translations}', public.legacy_banner_translations(mobile_settings))
where desktop_settings is not null or mobile_settings is not null;

update public.storefront_language_packs set translations = jsonb_build_object(
  'Translations', 'Переклади',
  'Translation language', 'Мова перекладу',
  'Translation missing', 'Немає перекладу',
  'Partially translated', 'Частково перекладено',
  'Translated', 'Перекладено',
  'Missing text uses the English translation if available.', 'Якщо перекладу немає, вітрина показує англійський текст за його наявності.'
) || translations
where locale = 'uk';

alter table public.products enable trigger products_updated;
alter table public.products enable trigger crm_audit_change;
alter table public.categories enable trigger crm_audit_change;
alter table public.storefront_banners enable trigger crm_audit_change;
alter table public.storefront_language_packs enable trigger crm_audit_change;

-- Keep earlier CRM sessions able to edit English and Ukrainian during rollout.
create function public.sync_legacy_catalog_translations()
returns trigger language plpgsql set search_path = '' as $$
declare legacy jsonb := public.legacy_catalog_translations(to_jsonb(new));
begin
  if tg_op = 'INSERT' then
    if new.translations = '{}'::jsonb then new.translations := legacy; end if;
  elsif new.translations = old.translations and legacy <> public.legacy_catalog_translations(to_jsonb(old)) then
    new.translations := (new.translations - 'en' - 'uk') || legacy;
  end if;
  return new;
end;
$$;

create trigger sync_legacy_catalog_translations
before insert or update of name, name_en, name_uk, description, description_en, description_uk,
  size_guide, size_guide_en, composition, composition_en, care_instructions, care_instructions_en on public.products
for each row execute function public.sync_legacy_catalog_translations();

create trigger sync_legacy_catalog_translations
before insert or update of name, name_en, name_uk on public.categories
for each row execute function public.sync_legacy_catalog_translations();

create function public.sync_legacy_banner_device(settings jsonb, previous jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when settings is null then null
    when not (settings ? 'translations') or (
      settings->'translations' is not distinct from previous->'translations'
      and public.legacy_banner_translations(settings) <> public.legacy_banner_translations(previous)
    ) then jsonb_set(settings, '{translations}',
      (coalesce(previous->'translations', '{}'::jsonb) - 'en' - 'uk') || public.legacy_banner_translations(settings))
    else settings
  end;
$$;

create function public.sync_legacy_banner_translations()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.desktop_settings := public.sync_legacy_banner_device(new.desktop_settings, old.desktop_settings);
  new.mobile_settings := public.sync_legacy_banner_device(new.mobile_settings, old.mobile_settings);
  return new;
end;
$$;

create trigger sync_legacy_banner_translations
before insert or update of desktop_settings, mobile_settings on public.storefront_banners
for each row execute function public.sync_legacy_banner_translations();

create or replace function public.duplicate_catalog_product(p_product uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  source public.products;
  copy_id uuid;
begin
  select * into source from public.products where id = p_product;
  if not found or not coalesce(public.is_store_member(source.store_id), false) then
    raise exception 'Manager access required';
  end if;

  insert into public.products (
    store_id, category_id, name, description, is_active, position,
    size_guide, composition, care_instructions, size_guide_image_url,
    name_uk, name_en, description_uk, description_en, weight_grams,
    size_guide_en, composition_en, care_instructions_en,
    size_guide_extra_image_urls, discount_percent, stack_customer_discount, translations
  ) values (
    source.store_id, source.category_id, source.name, source.description, false, source.position,
    source.size_guide, source.composition, source.care_instructions, source.size_guide_image_url,
    source.name_uk, source.name_en, source.description_uk, source.description_en, source.weight_grams,
    source.size_guide_en, source.composition_en, source.care_instructions_en,
    source.size_guide_extra_image_urls, source.discount_percent, source.stack_customer_discount, source.translations
  )
  returning id into copy_id;

  perform public.set_catalog_product_categories(array[copy_id], array(
    select pc.category_id from public.product_categories pc
    where pc.product_id = p_product
    order by (pc.category_id = source.category_id) desc nulls last, pc.category_id
  ));

  insert into public.product_variants (product_id, name, sku, price, compare_at_price, stock_quantity, is_preorder, position, low_stock_threshold, discount_percent, stack_customer_discount, allow_out_of_stock)
  select copy_id, name, null, price, compare_at_price, 0, is_preorder, position, low_stock_threshold, discount_percent, stack_customer_discount, allow_out_of_stock
  from public.product_variants where product_id = p_product;
  insert into public.product_images (product_id, public_url, storage_path, position)
  select copy_id, public_url, storage_path, position from public.product_images where product_id = p_product;
  return copy_id;
end;
$$;

create or replace function public.storefront_catalog_metadata(p_store_id uuid)
returns jsonb language sql stable set search_path = ''
as $$
  with published as materialized (
    select p.id, p.name, p.name_uk, p.name_en, p.translations, p.is_new, p.created_at,
      exists (select from public.storefront_variant_prices v where v.product_id = p.id and v.is_discount) as on_sale
    from public.products p where p.store_id = p_store_id and p.is_active
  )
  select jsonb_build_object(
    'categories', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.position, c.id) from public.categories c
      where c.store_id = p_store_id and exists (
        select from public.storefront_category_links link where link.store_id = p_store_id and link.category_id = c.id
      )
    ), '[]'::jsonb),
    'sizes', coalesce((select jsonb_agg(distinct btrim(v.name))
      from published p join public.product_variants v on v.product_id = p.id where btrim(v.name) <> ''), '[]'::jsonb),
    'hasNewArrivals', exists (select from published where is_new),
    'hasDiscountedProducts', exists (select from published where on_sale),
    'bannerProducts', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'name_uk', p.name_uk, 'name_en', p.name_en, 'url', img.public_url,
        'translations', coalesce((select jsonb_object_agg(translation.key, jsonb_build_object('name', translation.value->>'name'))
          from jsonb_each(p.translations) translation where btrim(translation.value->>'name') <> ''), '{}'::jsonb))
        order by p.is_new desc, p.created_at desc, p.id)
      from published p cross join lateral (
        select i.public_url from public.product_images i where i.product_id = p.id order by i.position, i.id limit 1
      ) img where (p.is_new or p.on_sale) and img.public_url <> ''
    ), '[]'::jsonb)
  );
$$;

create or replace function public.storefront_catalog_page_filtered(
  p_store_id uuid, p_search text default '', p_size text default '', p_sort text default 'recently-updated',
  p_category_id uuid default null, p_collection text default 'all', p_limit integer default 24,
  p_after_price bigint default null, p_after_updated_at timestamptz default null, p_after_id uuid default null,
  p_in_stock boolean default false
) returns jsonb language sql stable set search_path = ''
as $$
  with settings as (
    select lower(btrim(coalesce(p_search, ''))) as search, btrim(coalesce(p_size, '')) as size,
      greatest(1, least(48, coalesce(p_limit, 24))) as batch_size
  ), matches as materialized (
    select p.id, p.updated_at,
      case p_sort
        when 'price-low' then coalesce(prices.lowest::bigint, 2147483648)
        when 'price-high' then coalesce(-prices.lowest::bigint, 2147483648)
        else 0 end as price_key
    from public.products p cross join settings s
    left join lateral (
      select min(v.price) as lowest from public.storefront_variant_prices v
      where v.product_id = p.id and p_sort in ('price-low', 'price-high')
    ) prices on true
    where p.store_id = p_store_id and p.is_active
      and (p_collection <> 'new' or p.is_new)
      and (p_category_id is null or exists (
        select from public.storefront_category_links c where c.store_id = p_store_id
          and c.product_id = p.id and c.category_id = p_category_id
      ))
      and (s.search = '' or strpos(lower(p.name), s.search) > 0 or strpos(lower(p.name_uk), s.search) > 0 or strpos(lower(p.name_en), s.search) > 0
        or exists (
          select from jsonb_each(p.translations) translation
          where strpos(lower(translation.value->>'name'), s.search) > 0
        ))
      and ((s.size = '' and p_collection <> 'sale' and not coalesce(p_in_stock, false)) or exists (
        select from public.storefront_variant_prices v where v.product_id = p.id
          and (s.size = '' or btrim(v.name) = s.size)
          and (p_collection <> 'sale' or v.is_discount)
          and (not coalesce(p_in_stock, false) or exists (
            select from public.product_variants stock where stock.id = v.id and public.catalog_stock_quantity(stock) > 0
          ))
      ))
  ), windowed as materialized (
    select matches.*
    from matches
    where p_after_id is null or price_key > p_after_price or (price_key = p_after_price and (
      updated_at < p_after_updated_at or (updated_at = p_after_updated_at and id > p_after_id)
    ))
    order by price_key, updated_at desc, id
    limit (select batch_size + 1 from settings)
  ), page_ids as materialized (
    select * from windowed order by price_key, updated_at desc, id limit (select batch_size from settings)
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'rows', coalesce((select jsonb_agg(public.storefront_product_payload(id) order by price_key, updated_at desc, id) from page_ids), '[]'::jsonb),
    'next_cursor', case when (select count(*) from windowed) > (select batch_size from settings) then (
      select jsonb_build_object('price', price_key, 'updatedAt', updated_at, 'id', id)
      from page_ids order by price_key desc, updated_at, id desc limit 1
    ) end
  );
$$;

create or replace function public.storefront_catalog_page(
  p_store_id uuid, p_search text default '', p_size text default '', p_sort text default 'recently-updated',
  p_category_id uuid default null, p_collection text default 'all', p_limit integer default 24,
  p_after_price bigint default null, p_after_updated_at timestamptz default null, p_after_id uuid default null
) returns jsonb language sql stable set search_path = ''
as $$
  with settings as (
    select lower(btrim(coalesce(p_search, ''))) as search, btrim(coalesce(p_size, '')) as size,
      greatest(1, least(48, coalesce(p_limit, 24))) as batch_size
  ), matches as materialized (
    select p.id, p.updated_at,
      case p_sort
        when 'price-low' then coalesce(prices.lowest::bigint, 2147483648)
        when 'price-high' then coalesce(-prices.lowest::bigint, 2147483648)
        else 0 end as price_key
    from public.products p cross join settings s
    left join lateral (
      select min(v.price) as lowest from public.storefront_variant_prices v
      where v.product_id = p.id and p_sort in ('price-low', 'price-high')
    ) prices on true
    where p.store_id = p_store_id and p.is_active
      and (p_collection <> 'new' or p.is_new)
      and (p_category_id is null or exists (
        select from public.storefront_category_links c where c.store_id = p_store_id
          and c.product_id = p.id and c.category_id = p_category_id
      ))
      and (s.search = '' or strpos(lower(p.name), s.search) > 0 or strpos(lower(p.name_uk), s.search) > 0 or strpos(lower(p.name_en), s.search) > 0
        or exists (
          select from jsonb_each(p.translations) translation
          where strpos(lower(translation.value->>'name'), s.search) > 0
        ))
      and ((s.size = '' and p_collection <> 'sale') or exists (
        select from public.storefront_variant_prices v where v.product_id = p.id
          and (s.size = '' or btrim(v.name) = s.size)
          and (p_collection <> 'sale' or v.is_discount)
      ))
  ), windowed as materialized (
    select matches.*
    from matches
    where p_after_id is null or price_key > p_after_price or (price_key = p_after_price and (
      updated_at < p_after_updated_at or (updated_at = p_after_updated_at and id > p_after_id)
    ))
    order by price_key, updated_at desc, id
    limit (select batch_size + 1 from settings)
  ), page_ids as materialized (
    select * from windowed order by price_key, updated_at desc, id limit (select batch_size from settings)
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'rows', coalesce((select jsonb_agg(public.storefront_product_payload(id) order by price_key, updated_at desc, id) from page_ids), '[]'::jsonb),
    'next_cursor', case when (select count(*) from windowed) > (select batch_size from settings) then (
      select jsonb_build_object('price', price_key, 'updatedAt', updated_at, 'id', id)
      from page_ids order by price_key desc, updated_at, id desc limit 1
    ) end
  );
$$;

create or replace function public.crm_catalog_page(
  p_store_id uuid, p_page integer, p_page_size integer, p_search text default '',
  p_filter text default 'all', p_category_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare search text := lower(btrim(coalesce(p_search, '')));
begin
  if not public.is_store_member(p_store_id) then
    raise insufficient_privilege using message = 'Store staff access required';
  end if;
  return (
    with matches as materialized (
      select p.id, p.created_at from public.products p
      where p.store_id = p_store_id
        and (p_category_id is null or p.category_id = p_category_id or exists (
          select from public.product_categories c where c.product_id = p.id and c.store_id = p_store_id and c.category_id = p_category_id
        ))
        and (search = '' or strpos(lower(p.name), search) > 0 or strpos(lower(p.name_uk), search) > 0
          or strpos(lower(p.name_en), search) > 0 or exists (
          select from jsonb_each(p.translations) translation
          where strpos(lower(translation.value->>'name'), search) > 0
        ) or exists (
            select from public.product_variants v where v.product_id = p.id and strpos(lower(v.sku), search) > 0
          ))
        and (case p_filter
          when 'all' then true
          when 'published' then p.is_active
          when 'hidden' then not p.is_active
          when 'stock' then exists (select from public.product_variants v where v.product_id = p.id)
          when 'low-stock' then exists (select from public.product_variants v where v.product_id = p.id and v.stock_quantity::bigint + coalesce((select s.quantity from public.variant_supplier_stock s where s.variant_id = v.id), 0) < v.low_stock_threshold)
          when 'out-of-stock' then exists (select from public.product_variants v where v.product_id = p.id and v.stock_quantity = 0 and not exists (
            select from public.variant_supplier_stock s where s.variant_id = v.id and s.quantity > 0
          ))
          else false end)
    ), totals as (select count(*) as matches from matches),
    paging as (
      select totals.matches, w.* from totals cross join lateral public.crm_page_window(totals.matches, p_page, p_page_size) w
    ), page_ids as (
      select id, created_at from matches order by created_at desc, id desc
      limit (select page_size from paging) offset (select row_offset from paging)
    )
    select jsonb_build_object('total', paging.matches, 'page', paging.page, 'rows', coalesce((
      select jsonb_agg(to_jsonb(p) || jsonb_build_object(
        'product_costs', (select to_jsonb(c) from public.product_costs c where c.product_id = p.id),
        'product_categories', coalesce((select jsonb_agg(jsonb_build_object('category_id', c.category_id))
          from public.product_categories c where c.product_id = p.id and c.store_id = p_store_id), '[]'::jsonb),
        'product_images', coalesce((select jsonb_agg(to_jsonb(i) order by i.position, i.id)
          from public.product_images i where i.product_id = p.id), '[]'::jsonb),
        'product_variants', coalesce((select jsonb_agg(to_jsonb(v) || jsonb_build_object(
          'variant_costs', (select to_jsonb(c) from public.variant_costs c where c.variant_id = v.id),
          'variant_supplier_stock', (select jsonb_build_object('quantity', s.quantity)
            from public.variant_supplier_stock s where s.variant_id = v.id)
        ) order by v.position, v.id) from public.product_variants v where v.product_id = p.id), '[]'::jsonb)
      ) order by p.created_at desc, p.id desc)
      from page_ids ids join public.products p on p.id = ids.id
    ), '[]'::jsonb)) from paging
  );
end;
$$;

notify pgrst, 'reload schema';

commit;
