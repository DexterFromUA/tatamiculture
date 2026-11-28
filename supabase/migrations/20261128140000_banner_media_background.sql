alter table public.storefront_banners
  add column media_background_enabled boolean not null default true,
  add column media_background_color text check (media_background_color ~ '^#[0-9a-fA-F]{6}$'),
  add column media_background_transparency smallint not null default 0 check (media_background_transparency between 0 and 100);

notify pgrst, 'reload schema';
