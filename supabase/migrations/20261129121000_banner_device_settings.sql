alter table public.storefront_banners
  add column desktop_settings jsonb check (jsonb_typeof(desktop_settings) = 'object'),
  add column mobile_settings jsonb check (jsonb_typeof(mobile_settings) = 'object'),
  add column settings_revision integer not null default 0;

notify pgrst, 'reload schema';
