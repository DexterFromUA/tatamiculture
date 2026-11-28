alter table public.storefront_banners
  add column text_overlay_color text check (text_overlay_color ~ '^#[0-9a-fA-F]{6}$');

notify pgrst, 'reload schema';
