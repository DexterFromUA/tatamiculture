alter table public.storefront_banners
  add column desktop_text_overlay boolean not null default false,
  add column mobile_text_overlay boolean not null default false,
  add column desktop_text_x_percent smallint not null default 50 check (desktop_text_x_percent between 0 and 100),
  add column desktop_text_y_percent smallint not null default 50 check (desktop_text_y_percent between 0 and 100),
  add column mobile_text_x_percent smallint not null default 50 check (mobile_text_x_percent between 0 and 100),
  add column mobile_text_y_percent smallint not null default 50 check (mobile_text_y_percent between 0 and 100);

notify pgrst, 'reload schema';
