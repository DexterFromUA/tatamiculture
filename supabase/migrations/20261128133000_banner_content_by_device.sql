alter table public.storefront_banners
  add column desktop_content_mode text check (desktop_content_mode in ('text', 'both', 'media')),
  add column mobile_content_mode text check (mobile_content_mode in ('text', 'both', 'media'));

notify pgrst, 'reload schema';
