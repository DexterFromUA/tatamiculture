alter table public.storefront_banners
  add column autoplay_slides boolean not null default true,
  add column slide_interval_seconds smallint not null default 5 check (slide_interval_seconds between 2 and 60);

notify pgrst, 'reload schema';
