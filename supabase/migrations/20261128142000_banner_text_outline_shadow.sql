alter table public.storefront_banners
  add column text_overlay_outline_color text check (text_overlay_outline_color ~ '^#[0-9a-fA-F]{6}$'),
  add column text_overlay_outline_width numeric(2, 1) not null default 0 check (text_overlay_outline_width between 0 and 6),
  add column text_overlay_shadow_blur smallint not null default 0 check (text_overlay_shadow_blur between 0 and 24);

notify pgrst, 'reload schema';
