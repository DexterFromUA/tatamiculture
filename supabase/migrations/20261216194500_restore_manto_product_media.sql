create function public.restore_manto_product_media(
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
  permitted_path text := '^r2:products/' || p_product_id || '/[0-9a-f]{64}\.(jpg|jpeg|png|webp)$';
  current_guide text;
  photo_count integer := 0;
  size_guide_restored boolean := false;
  append_position integer;
begin
  if not public.is_store_member(p_store_id) then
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

  if coalesce(cardinality(p_photo_paths), 0) not between 1 and 16
    or exists (select 1 from unnest(p_photo_paths) f(path) where f.path is null or f.path !~ permitted_path)
    or (p_size_guide_path is not null and p_size_guide_path !~ permitted_path) then
    raise exception 'Invalid product media path.' using errcode = '22023';
  end if;

  -- Existing R2 and external images may be custom photos. Keep them even if the
  -- supplier has removed or replaced photos since the original import.
  if not exists (select 1 from public.product_images i where i.product_id = p_product_id)
    or exists (select 1 from public.product_images i where i.product_id = p_product_id and starts_with(i.public_url, legacy_prefix)) then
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

  return jsonb_build_object('photos', photo_count, 'size_guide_restored', size_guide_restored);
end;
$$;

revoke all on function public.restore_manto_product_media(uuid, uuid, text, text[], text) from public, anon;
grant execute on function public.restore_manto_product_media(uuid, uuid, text, text[], text) to authenticated;
