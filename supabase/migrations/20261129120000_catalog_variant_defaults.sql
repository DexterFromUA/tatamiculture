alter table public.catalog_import_settings
  add column default_allow_out_of_stock boolean not null default false,
  add column default_is_preorder boolean not null default false;

notify pgrst, 'reload schema';
