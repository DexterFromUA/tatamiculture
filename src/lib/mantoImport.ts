import { productMediaR2Configured, supabaseBlob, supabaseRequest, uploadProductImage } from './supabase'
import { fetchAll } from './crm'
import type { CatalogExchangeRate } from './catalogCosts'
import type { CatalogImportSettings } from './catalogImportSettings'

export type MantoSnapshot = {
  url: string
  checkedAt: string
  category: string
  currency: 'EUR' | 'PLN' | null
  variants: {
    key: string
    name: string
    ean: string | null
    sku: string
    quantity: number | null
    priceMinor: number | null
    weightGrams: number | null
  }[]
}

export type MantoSource = { manto_product_id: string; snapshot: MantoSnapshot }
export type MantoSourceLink = { manto_product_id: string; url: string | null }
type LinkedMantoProduct = MantoSourceLink & { product_id: string }
const sourceLinkFields = 'product_id,manto_product_id,url:snapshot->>url'

export async function getMantoSourceLinks(storeId: string, productIds: string, token: string, signal: AbortSignal) {
  const query = new URLSearchParams({
    store_id: `eq.${storeId}`,
    product_id: `in.(${productIds})`,
    select: sourceLinkFields,
  })
  const rows = await supabaseRequest<LinkedMantoProduct[]>(
    `/rest/v1/manto_product_sources?${query}`, { token, signal, cache: 'no-store' },
  )
  return new Map(rows.map(source => [source.product_id, source]))
}

export async function saveMantoSnapshot(storeId: string, productId: string, source: MantoSource, token: string, signal: AbortSignal) {
  const [updated] = await supabaseRequest<{ product_id: string }[]>(
    `/rest/v1/manto_product_sources?store_id=eq.${storeId}&product_id=eq.${productId}&manto_product_id=eq.${source.manto_product_id}&select=product_id`,
    {
      method: 'PATCH', token, signal, headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ snapshot: source.snapshot }),
    },
  )
  if (!updated) throw new Error('The Manto link is no longer attached to this product.')
}

type MantoProduct = {
  id: string
  name: string
  description: string
  composition: string
  imageUrls: string[]
  sizeGuide: string | null
  weightGrams: number | null
  snapshot: MantoSnapshot
}

const endpoint = '/functions/v1/crm-import-manto'

async function fetchLocalManto(url: URL, signal: AbortSignal) {
  const market = url.hostname === 'www.mantoshop.pl' ? 'pl' : 'eu'
  return fetch(`/__manto-source/${market}${url.pathname}`, {
    redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', signal,
  })
}

export function getMantoDraftPricing(
  { variants, currency }: MantoSnapshot, storeCurrency: string, rates: CatalogExchangeRate[],
  settings: Pick<CatalogImportSettings, 'auto_fill_cost' | 'cost_discount_percent'>,
) {
  const firstPrice = variants[0]?.priceMinor
  const sharedPrice = firstPrice != null && variants.every(variant => variant.priceMinor === firstPrice) ? firstPrice : null
  const rateInUah = (code: string) => code === 'UAH' ? 1 : rates.find(rate => rate.currency === code)?.uah_rate
  const sourceRate = currency && rateInUah(currency)
  const storeRate = rateInUah(storeCurrency)
  const rate = currency && (currency === storeCurrency ? 1 : sourceRate && storeRate && sourceRate / storeRate)
  const price = sharedPrice != null && rate ? String(Math.round(sharedPrice * rate) / 100) : ''
  const costAmount = (amount: number) => String(Math.round(amount * (10000 - Math.round(settings.cost_discount_percent * 100)) / 10000) / 100)
  const costsEnabled = Boolean(settings.auto_fill_cost && currency)

  return {
    price,
    defaultCost: costsEnabled && sharedPrice != null ? costAmount(sharedPrice) : '',
    variantCosts: new Map(costsEnabled && sharedPrice == null
      ? variants.flatMap(({ key, priceMinor }) => priceMinor == null ? [] : [[key, costAmount(priceMinor)] as const])
      : []),
    priceMessage: sharedPrice == null ? 'Manto does not have a single price for all sizes. Enter the sale price.'
      : !rate ? 'Exchange rate is unavailable. Enter the sale price.' : null,
  }
}

export async function readMantoProduct(storeId: string, token: string, link: string, signal: AbortSignal): Promise<MantoProduct> {
  if (import.meta.env.DEV) {
    const [{ mantoProductLink, parseMantoProduct }, { parse }] = await Promise.all([
      import('../../supabase/functions/crm-import-manto/product'),
      import('node-html-parser'),
    ])
    const source = mantoProductLink(link)
    if (!source) throw new Error('Enter a link to a Manto product.')
    try {
      const response = await fetchLocalManto(source.url, signal)
      if (response.ok && /^text\/html\b/i.test(response.headers.get('content-type') ?? '')) {
        const product = parseMantoProduct(await response.text(), source.id, source.url.href, new Date().toISOString(), parse)
        if (product) return product
      }
    } catch {
      signal.throwIfAborted()
    }
  }
  return supabaseRequest<MantoProduct>(endpoint, {
    method: 'POST', token, signal, body: JSON.stringify({ storeId, link }),
  })
}

export async function refreshMantoStock(
  storeId: string, token: string, link: string, mantoProductId: string, signal: AbortSignal,
  target: { productId: string } | { snapshot: MantoSnapshot },
): Promise<MantoSource & { refreshedKeys: ReadonlySet<string> }> {
  const product = await readMantoProduct(storeId, token, link, signal)
  if (product.id !== mantoProductId) throw new Error('This link leads to a different Manto product.')
  const { checkedAt, variants } = product.snapshot
  const quantities = new Map(variants.flatMap(({ key, quantity }) => quantity === null ? [] : [[key, quantity] as const]))
  signal.throwIfAborted()
  if ('snapshot' in target) {
    const snapshot = {
      ...target.snapshot,
      checkedAt,
      variants: target.snapshot.variants.map(variant => ({
        ...variant,
        quantity: quantities.get(variant.key) ?? variant.quantity,
      })),
    }
    return { manto_product_id: mantoProductId, snapshot, refreshedKeys: new Set(quantities.keys()) }
  }

  const snapshot = await supabaseRequest<MantoSnapshot | null>('/rest/v1/rpc/refresh_manto_stock', {
    method: 'POST', token, signal,
    body: JSON.stringify({
      p_store_id: storeId, p_product_id: target.productId, p_manto_product_id: mantoProductId,
      p_quantities: Object.fromEntries(quantities), p_checked_at: checkedAt,
    }),
  })
  signal.throwIfAborted()
  if (!snapshot) throw new Error('The Manto link is no longer attached to this product.')
  const refreshedKeys = Date.parse(snapshot.checkedAt) === Date.parse(checkedAt) ? new Set(quantities.keys()) : new Set<string>()
  return { manto_product_id: mantoProductId, snapshot, refreshedKeys }
}

export async function refreshCatalogueMantoStock(storeId: string, token: string, signal: AbortSignal) {
  const query = new URLSearchParams({
    store_id: `eq.${storeId}`,
    select: sourceLinkFields,
    order: 'product_id.asc',
  })
  const products = await fetchAll<LinkedMantoProduct>(`/rest/v1/manto_product_sources?${query}`, token, signal)
  const batchSize = 4
  let updated = 0
  for (let start = 0; start < products.length; start += batchSize) {
    signal.throwIfAborted()
    const results = await Promise.allSettled(products.slice(start, start + batchSize).map(async product => {
      if (!product.url) throw new Error('Enter a link to a Manto product.')
      await refreshMantoStock(storeId, token, product.url, product.manto_product_id, signal, { productId: product.product_id })
    }))
    updated += results.filter(result => result.status === 'fulfilled').length
  }
  signal.throwIfAborted()
  return { updated, failed: products.length - updated }
}

async function downloadMantoImage(storeId: string, token: string, imageUrl: string, signal: AbortSignal) {
  if (import.meta.env.DEV) {
    const { mantoImageLink } = await import('../../supabase/functions/crm-import-manto/product')
    const url = mantoImageLink(imageUrl)
    if (url) {
      try {
        const response = await fetchLocalManto(url, signal)
        if (response.ok && /^image\/(?:jpeg|png|webp)$/i.test(response.headers.get('content-type') ?? '')) {
          const image = await response.blob()
          if (image.size <= 5 * 1024 * 1024) return image
        }
      } catch {
        signal.throwIfAborted()
      }
    }
  }
  return supabaseBlob(endpoint, {
    method: 'POST', token, signal, body: JSON.stringify({ storeId, action: 'image', imageUrl }),
  })
}

export async function downloadMantoPhotos(storeId: string, token: string, urls: string[], signal: AbortSignal) {
  const files = new Map<string, File>()
  for (let start = 0; start < urls.length; start += 4) {
    signal.throwIfAborted()
    await Promise.allSettled(urls.slice(start, start + 4).map(async (imageUrl, index) => {
      const blob = await downloadMantoImage(storeId, token, imageUrl, signal)
      const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1]
      files.set(imageUrl, new File([blob], `manto-${start + index + 1}.${extension}`, { type: blob.type }))
    }))
  }
  signal.throwIfAborted()
  return files
}

export function isLegacyCatalogMedia(url?: string | null) {
  return url?.startsWith('https://qdahhrhhuoupkdjhiygx.supabase.co/storage/v1/object/public/product-images/') === true
}

export async function restoreMantoPhotos(
  storeId: string, productId: string, token: string, source: MantoSourceLink,
  options: { gallery: boolean; guide: boolean }, signal: AbortSignal,
) {
  if (!productMediaR2Configured) throw new Error('R2 media storage is not configured.')
  if (!source.url) throw new Error('Enter a link to a Manto product.')
  const product = await readMantoProduct(storeId, token, source.url, signal)
  if (product.id !== source.manto_product_id) throw new Error('This link leads to a different Manto product.')
  const galleryUrls = options.gallery ? product.imageUrls : []
  const guideUrl = options.guide ? product.sizeGuide : null
  if (options.gallery && !galleryUrls.length && !guideUrl) throw new Error('Manto has no photos for this product.')

  const urls = [...new Set([...galleryUrls, ...(guideUrl ? [guideUrl] : [])])]
  const files = await downloadMantoPhotos(storeId, token, urls, signal)
  const galleryFiles = galleryUrls.every(url => files.has(url)) ? galleryUrls : []
  const hasGuide = !!guideUrl && files.has(guideUrl)
  if (!galleryFiles.length && !hasGuide) {
    throw new Error(options.gallery ? 'Some Manto images could not be downloaded.' : 'Replace the unavailable size chart in the editor.')
  }

  const paths = new Map<string, string>()
  for (const url of new Set([...galleryFiles, ...(hasGuide ? [guideUrl] : [])])) {
    signal.throwIfAborted()
    const { storagePath } = await uploadProductImage(productId, files.get(url)!, token)
    paths.set(url, storagePath)
  }

  signal.throwIfAborted()
  const restored = await supabaseRequest<{ photos: number; size_guide_restored: boolean; size_guide_pending: boolean }>('/rest/v1/rpc/restore_manto_product_media', {
    method: 'POST', token, signal,
    body: JSON.stringify({
      p_store_id: storeId,
      p_product_id: productId,
      p_manto_product_id: source.manto_product_id,
      p_photo_paths: [...new Set(galleryFiles.map(url => paths.get(url)))],
      p_size_guide_path: guideUrl ? paths.get(guideUrl) ?? null : null,
    }),
  })
  return { ...restored, galleryUnavailable: options.gallery && !galleryFiles.length }
}
