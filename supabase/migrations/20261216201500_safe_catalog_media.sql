begin;

create function public.save_catalog_product_media(
  p_store_id uuid, p_product_id uuid,
  p_original_gallery jsonb, p_gallery jsonb,
  p_original_guides text[], p_guides text[]
) returns void language plpgsql security invoker set search_path = '' as $$
declare
  current_gallery jsonb;
  current_guides text[];
  primary_guide text;
  extra_guides text[];
  saved_count integer;
begin
  if not coalesce(public.is_store_member(p_store_id), false) then
    raise insufficient_privilege;
  end if;

  select p.size_guide_image_url, p.size_guide_extra_image_urls into primary_guide, extra_guides
  from public.products p where p.id = p_product_id and p.store_id = p_store_id for update;
  if not found then raise exception 'This product no longer exists.'; end if;

  if (p_gallery is null) <> (p_original_gallery is null)
    or (p_guides is null) <> (p_original_guides is null) then
    raise invalid_parameter_value;
  end if;

  if p_gallery is not null then
    select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'public_url', i.public_url,
      'storage_path', i.storage_path, 'position', i.position) order by i.position, i.id), '[]'::jsonb)
    into current_gallery from public.product_images i where i.product_id = p_product_id;
    if current_gallery <> p_gallery and current_gallery <> p_original_gallery then
      raise exception 'Product photos changed in another session. Reopen the product and try again.' using errcode = '40001';
    end if;
    if jsonb_typeof(p_gallery) <> 'array' then raise invalid_parameter_value; end if;
  end if;

  if p_guides is not null then
    select coalesce(array_agg(u.url order by u.position), '{}'::text[]) into current_guides
    from (select url, position from unnest(array[primary_guide] || coalesce(extra_guides, '{}'::text[]))
      with ordinality as items(url, position) where btrim(url) <> '' order by position limit 3) u;
    if current_guides <> p_guides and current_guides <> p_original_guides then
      raise exception 'Size guide images changed in another session. Reopen the product and try again.' using errcode = '40001';
    end if;
    if cardinality(p_guides) > 3 or exists (select from unnest(p_guides) u where u is null or btrim(u) = '') then
      raise invalid_parameter_value;
    end if;
  end if;

  if p_gallery is not null and current_gallery <> p_gallery then
    insert into public.product_images as existing (id, product_id, public_url, storage_path, position)
    select i.id, p_product_id, i.public_url, i.storage_path, i.position
    from jsonb_to_recordset(p_gallery) as i(id uuid, public_url text, storage_path text, position integer)
    on conflict (id) do update set position = excluded.position
    where existing.product_id = p_product_id and existing.public_url = excluded.public_url
      and existing.storage_path = excluded.storage_path;
    get diagnostics saved_count = row_count;
    if saved_count <> jsonb_array_length(p_gallery) then
      raise exception 'Product photos changed in another session. Reopen the product and try again.' using errcode = '40001';
    end if;

    delete from public.product_images i where i.product_id = p_product_id and not exists (
      select from jsonb_array_elements(p_gallery) as item where (item->>'id')::uuid = i.id
    );
  end if;

  if p_guides is not null and current_guides <> p_guides then
    update public.products set size_guide_image_url = coalesce(p_guides[1], ''),
      size_guide_extra_image_urls = p_guides[2:3]
    where id = p_product_id;
  end if;
end;
$$;

revoke all on function public.save_catalog_product_media(uuid,uuid,jsonb,jsonb,text[],text[]) from public, anon;
grant execute on function public.save_catalog_product_media(uuid,uuid,jsonb,jsonb,text[],text[]) to authenticated;

-- Objects may be shared by duplicated products or by a gallery and a size
-- chart. Delay collection and fence retired keys before touching R2.
create table public.catalog_media_cleanup (
  path text primary key,
  check_after timestamptz not null default now() + interval '1 day',
  retired_at timestamptz,
  deleted_at timestamptz
);
alter table public.catalog_media_cleanup enable row level security;
revoke all on public.catalog_media_cleanup from public, anon, authenticated, service_role;
create index catalog_media_cleanup_due_idx on public.catalog_media_cleanup(check_after) where deleted_at is null;
create index catalog_images_storage_path_idx on public.product_images(storage_path);

create function public.catalog_media_path(value text)
returns text language sql immutable set search_path = '' as $$
  select substring(value from '^(?:r2:|https://media[.]tatamiculture[.]com/product-images/)(products/[0-9a-f-]{36}/[0-9a-f-]+[.](?:jpg|jpeg|png|webp))$');
$$;

create function public.reserve_catalog_media_upload(p_path text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if p_path is null or public.catalog_media_path('r2:' || p_path) is distinct from p_path
    or not exists (select from public.products p
      where p.id::text = split_part(p_path, '/', 2) and public.is_store_member(p.store_id)) then
    raise insufficient_privilege;
  end if;
  perform pg_advisory_xact_lock(1983746501, 1);
  insert into public.catalog_media_cleanup as c (path) values (p_path)
  on conflict (path) do update set check_after = now() + interval '1 day' where c.retired_at is null;
  return found;
end;
$$;

create function public.track_catalog_media_references()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  before_paths text[] := '{}'::text[];
  after_paths text[] := '{}'::text[];
begin
  if tg_table_name = 'product_images' then
    if tg_op <> 'INSERT' then before_paths := array[old.storage_path, old.public_url]; end if;
    if tg_op <> 'DELETE' then after_paths := array[new.storage_path, new.public_url]; end if;
  else
    if tg_op <> 'INSERT' then before_paths := array[old.size_guide_image_url] || coalesce(old.size_guide_extra_image_urls, '{}'::text[]); end if;
    if tg_op <> 'DELETE' then after_paths := array[new.size_guide_image_url] || coalesce(new.size_guide_extra_image_urls, '{}'::text[]); end if;
  end if;

  before_paths := array(select distinct public.catalog_media_path(u) from unnest(before_paths) u where public.catalog_media_path(u) is not null);
  after_paths := array(select distinct public.catalog_media_path(u) from unnest(after_paths) u where public.catalog_media_path(u) is not null);
  if cardinality(before_paths) + cardinality(after_paths) = 0 then return null; end if;

  perform pg_advisory_xact_lock(1983746501, 1);
  if exists (select from public.catalog_media_cleanup c where c.path = any(after_paths) and c.retired_at is not null) then
    raise exception 'This image was retired. Choose the file again to get a new upload.' using errcode = '23514';
  end if;

  insert into public.catalog_media_cleanup as c (path)
  select u from unnest(before_paths) u where not (u = any(after_paths))
  on conflict (path) do update set check_after = now() + interval '1 day' where c.retired_at is null;
  return null;
end;
$$;

create trigger track_catalog_gallery_media
  after insert or update of storage_path, public_url or delete on public.product_images
  for each row execute function public.track_catalog_media_references();
create trigger track_catalog_guide_media
  after insert or update of size_guide_image_url, size_guide_extra_image_urls or delete on public.products
  for each row execute function public.track_catalog_media_references();

create function public.claim_catalog_media_cleanup(p_limit integer default 500)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  paths text[];
begin
  perform pg_advisory_xact_lock(1983746501, 1);
  with due as (
    select c.path from public.catalog_media_cleanup c
    where c.deleted_at is null and c.check_after <= now()
      and not exists (select from public.product_images i where i.storage_path = 'r2:' || c.path
        or i.public_url = 'https://media.tatamiculture.com/product-images/' || c.path)
      and not exists (select from public.products p
        where p.size_guide_image_url = 'https://media.tatamiculture.com/product-images/' || c.path
          or ('https://media.tatamiculture.com/product-images/' || c.path) = any(p.size_guide_extra_image_urls))
    order by c.check_after limit greatest(1, least(coalesce(p_limit, 500), 500))
  ), claimed as (
    update public.catalog_media_cleanup c set retired_at = coalesce(c.retired_at, now()), check_after = now() + interval '30 minutes'
    from due where c.path = due.path returning c.path
  ) select coalesce(array_agg(path), '{}'::text[]) into paths from claimed;
  return paths;
end;
$$;

create function public.finish_catalog_media_cleanup(p_paths text[])
returns void language sql security definer set search_path = '' as $$
  update public.catalog_media_cleanup set deleted_at = now()
  where path = any(p_paths) and retired_at is not null and deleted_at is null;
$$;

revoke all on function public.catalog_media_path(text), public.reserve_catalog_media_upload(text),
  public.track_catalog_media_references(), public.claim_catalog_media_cleanup(integer),
  public.finish_catalog_media_cleanup(text[]) from public, anon, authenticated, service_role;
grant execute on function public.reserve_catalog_media_upload(text) to authenticated;
grant execute on function public.claim_catalog_media_cleanup(integer), public.finish_catalog_media_cleanup(text[]) to service_role;

create or replace function public.restore_manto_product_media(
  p_store_id uuid,
  p_product_id uuid,
  p_manto_product_id text,
  p_photo_paths text[],
  p_size_guide_path text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  legacy_prefix constant text := 'https://qdahhrhhuoupkdjhiygx.supabase.co/storage/v1/object/public/product-images/';
  r2_prefix constant text := 'https://media.tatamiculture.com/product-images/';
  permitted_path text := '^r2:products/' || p_product_id || '/(?:[0-9a-f]{64}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.(jpg|jpeg|png|webp)$';
  current_guide text;
  photo_count integer := 0;
  size_guide_restored boolean := false;
  append_position integer;
begin
  if not coalesce(public.is_store_member(p_store_id), false) then
    raise exception 'Access denied' using errcode = '42501';
  end if;

  select p.size_guide_image_url into current_guide
  from public.products p
  where p.id = p_product_id and p.store_id = p_store_id
  for update;
  if not found or not exists (
    select 1 from public.manto_product_sources s
    where s.product_id = p_product_id and s.store_id = p_store_id and s.manto_product_id = p_manto_product_id
  ) then
    raise exception 'The Manto link is no longer attached to this product.';
  end if;

  if p_photo_paths is null or cardinality(p_photo_paths) > 16
    or (cardinality(p_photo_paths) = 0 and p_size_guide_path is null)
    or exists (select 1 from unnest(p_photo_paths) f(path) where f.path is null or f.path !~ permitted_path)
    or (p_size_guide_path is not null and p_size_guide_path !~ permitted_path) then
    raise exception 'Invalid product media path.' using errcode = '22023';
  end if;

  -- Existing R2 and external images may be custom photos. Keep them even if the
  -- supplier has removed or replaced photos since the original import.
  if cardinality(p_photo_paths) > 0 and (
    not exists (select 1 from public.product_images i where i.product_id = p_product_id)
    or exists (select 1 from public.product_images i where i.product_id = p_product_id and starts_with(i.public_url, legacy_prefix))
  ) then
    delete from public.product_images i
    where i.product_id = p_product_id and starts_with(i.public_url, legacy_prefix);

    select coalesce(max(i.position), -1) + 1 into append_position
    from public.product_images i where i.product_id = p_product_id;

    insert into public.product_images (product_id, storage_path, public_url, position)
    select p_product_id, f.path, r2_prefix || substr(f.path, 4), append_position + row_number() over (order by f.first_position)::integer - 1
    from (select path, min(position) as first_position from unnest(p_photo_paths) with ordinality as supplied(path, position) group by path) f
    where not exists (select 1 from public.product_images i where i.product_id = p_product_id and i.storage_path = f.path);

    get diagnostics photo_count = row_count;
  end if;

  if p_size_guide_path is not null and (coalesce(current_guide, '') = '' or starts_with(current_guide, legacy_prefix)) then
    update public.products
    set size_guide_image_url = r2_prefix || substr(p_size_guide_path, 4)
    where id = p_product_id;
    size_guide_restored := true;
  end if;

  return jsonb_build_object(
    'photos', photo_count,
    'size_guide_restored', size_guide_restored,
    'size_guide_pending', not size_guide_restored and starts_with(current_guide, legacy_prefix)
  );
end;
$$;

notify pgrst, 'reload schema';

commit;
