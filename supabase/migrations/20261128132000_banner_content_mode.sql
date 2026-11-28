alter table public.storefront_banners
  add column content_mode text check (content_mode in ('text', 'both', 'media'));

notify pgrst, 'reload schema';
