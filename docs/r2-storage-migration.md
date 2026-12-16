# Tatami media on Cloudflare R2

The media Worker serves the `tatami-media` bucket at
`https://media.tatamiculture.com`. It verifies Supabase Auth and store
membership for uploads. The frontend uses that URL when
`VITE_MEDIA_URL=https://media.tatamiculture.com` is set. Otherwise it uses
Supabase Storage for uploads. The Worker streams uploads and supports video
byte ranges.

## Recovery after the Supabase quota lock

The original export contained 4,197 product images and one banner. Downloads
returned HTTP 402 during the quota lock. The original product objects were
subsequently deleted and `product-images` was confirmed empty. Product records
still reference the old URLs. The copy script can migrate any files that exist
in an accessible source, such as a surviving banner or an object restored from
backup. It cannot copy deleted product files.

For an affected Manto product, use **Restore Manto photos** in the catalog.
This fetches the supplier's current gallery and primary size chart when
available. An active **Restore Manto size chart** button allows an independent
retry for a stale primary chart. Replace or remove unavailable custom photos
and additional size charts in the product editor. A supplier gallery may
differ from the files originally uploaded. For products without a Manto link,
upload replacements in the editor. Check existing banners independently and
upload a replacement for any unavailable banner.

The copy script accepts a manifest of `bucket_id`, `name`, `size` and optional
`content_type`: `node scripts/migrate-media-r2.mjs MANIFEST CHECKPOINT`. It
verifies copied objects by SHA-256 through the Worker. Existing URL references
are updated separately, only for individually verified copies.

## Release order

1. Apply the new catalog media and tracking slot migrations to Supabase. The
   catalog migration adds the atomic save RPC and the R2 cleanup queue.
2. Supply the Supabase `service_role` JWT from Infisical to the media Worker
   as the runtime secret `SUPABASE_MEDIA_CLEANUP_KEY`, then deploy and verify
   the Worker. Scheduled cleanup uses this key. Uploads use the caller's
   Supabase token and the public key.
3. Set `VITE_MEDIA_URL=https://media.tatamiculture.com` in Infisical
   (`prod`, `/frontend`) before publishing the frontend build. Verify an
   authenticated catalog save, Manto gallery and size chart recovery,
   storefront photos, and a banner upload with playback.
4. Confirm the cleanup schedule runs. It checks hourly and waits at least 24
   hours before retiring removed or abandoned product objects. An object
   remains in R2 while any gallery or size chart still references its key.

Any deletion from a surviving Supabase bucket goes through the Storage API
so the backing objects are removed with their metadata.
