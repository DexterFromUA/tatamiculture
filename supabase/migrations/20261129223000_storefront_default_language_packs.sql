alter table public.storefront_theme_settings
  drop constraint storefront_theme_settings_default_language_check,
  add constraint storefront_theme_settings_default_language_check check (
    default_language = 'auto'
    or (
      char_length(default_language) <= 35
      and default_language ~ '^[a-z]{2,8}(-[a-z0-9]{1,8})*$'
      and default_language not in ('cimode', 'dev')
    )
  );

create function public.reset_removed_storefront_default_language()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.storefront_theme_settings
  set default_language = 'en'
  where store_id = old.store_id and default_language = old.locale;
  return old;
end;
$$;

revoke all on function public.reset_removed_storefront_default_language() from public, anon, authenticated;

create trigger reset_storefront_default_language
  after delete on public.storefront_language_packs
  for each row execute function public.reset_removed_storefront_default_language();

notify pgrst, 'reload schema';
