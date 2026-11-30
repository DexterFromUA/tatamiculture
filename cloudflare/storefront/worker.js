import { catalogCategoryPath, catalogCategoryRoute, discountedCategory, newArrivalsCategory, readCatalogFilters, storefrontTitle } from '../../src/lib/storefrontCatalog.ts'
import { categoryLabel } from '../../src/lib/categories.ts'
import { catalogOffer } from '../../src/lib/catalogPricing.ts'
import { productDescription, productName } from '../../src/lib/productText.ts'

const siteUrl = 'https://tatamiculture.com'
const defaultDescription = 'Одяг та екіпірування для джиу-джитсу, греплінгу та тренувань.'
const productRoute = /^\/product\/([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\/?$/i
const privateRoute = /^\/(?:admin|account|orders|cart|checkout|login|register|receipt|forgot-password|reset-password)(?:\/|$)/i
const filterParams = ['collection', 'q', 'size', 'sort', 'inStock']
const productFields = 'id,name,name_uk,name_en,description,description_uk,description_en,translations,discount_percent,product_images(public_url),product_variants(name,sku,price,compare_at_price,discount_percent,catalog_stock_quantity,is_preorder,allow_out_of_stock)'

const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[character])

function plainDescription(value) {
  return (value ?? '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:[-*+]\s+|\d+\.\s+|#{1,6}\s+)/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function productPhoto(product) {
  const photo = URL.parse(product.product_images?.[0]?.public_url ?? '')
  return photo?.protocol === 'https:' ? photo.href : undefined
}

async function catalogClient(url, assets) {
  const config = await assets.fetch(new URL('/__tatami-preview.json', url))
  if (!config.ok) throw new Error('Storefront configuration unavailable')
  const { url: apiUrl, key } = await config.json()
  if (!apiUrl || !key) throw new Error('Storefront configuration unavailable')
  return async (resource, query, body) => {
    const endpoint = new URL('/rest/v1/' + resource, apiUrl)
    endpoint.search = new URLSearchParams(query)
    const response = await fetch(endpoint, {
      method: body ? 'POST' : 'GET',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(1800),
    })
    if (!response.ok) throw new Error('Storefront data unavailable')
    return response.json()
  }
}

async function readShop(read) {
  const [shop] = await read('shop_settings', { select: 'id,name,currency', limit: '1' })
  if (!shop) throw new Error('Storefront unavailable')
  return shop
}

function categoryEntries(metadata) {
  const categories = new Map(metadata.categories.map(category => [category.id, category]))
  return metadata.categories.flatMap(category => {
    if (!category.parent_id) return [{ category, path: catalogCategoryPath(category.id) }]
    if (!categories.has(category.parent_id)) return []
    return [{ category, path: catalogCategoryPath(category.parent_id, category.id) }]
  })
}

async function sitemap(url, assets) {
  const read = await catalogClient(url, assets)
  const shop = await readShop(read)
  const productEntries = async () => {
    const items = []
    const limit = 500
    for (let offset = 0; ; offset += limit) {
      const rows = await read('products', {
        store_id: `eq.${shop.id}`, is_active: 'eq.true', select: 'id,updated_at',
        order: 'id.asc', offset: String(offset), limit: String(limit),
      })
      items.push(...rows.map(product => ({ path: `/product/${product.id}`, modified: product.updated_at })))
      if (rows.length < limit) return items
    }
  }
  const [metadata, products] = await Promise.all([
    read('rpc/storefront_catalog_metadata', {}, { p_store_id: shop.id }), productEntries(),
  ])
  const entries = [{ path: '/' }, ...categoryEntries(metadata), ...products]
  const urls = entries.map(({ path, modified }) => `<url><loc>${escapeHtml(siteUrl + path)}</loc>`
    + (modified ? `<lastmod>${escapeHtml(modified)}</lastmod>` : '') + '</url>').join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`
}

function productPage(product, shop) {
  const name = productName(product, 'uk')
  const canonical = `${siteUrl}/product/${product.id}`
  const description = plainDescription(productDescription(product, 'uk'))
  const image = productPhoto(product)
  const variant = product.product_variants?.[0]
  const title = `${name} | ${shop.name}`
  const schema = image && variant ? {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name,
    description: description || undefined,
    image,
    url: canonical,
    sku: variant.sku || undefined,
    offers: {
      '@type': 'Offer',
      url: canonical,
      price: catalogOffer(product, variant).salePrice,
      priceCurrency: shop.currency,
      availability: 'https://schema.org/' + (variant.catalog_stock_quantity > 0
        ? variant.is_preorder ? 'PreOrder' : 'InStock'
        : variant.allow_out_of_stock ? variant.is_preorder ? 'PreOrder' : 'BackOrder' : 'OutOfStock'),
    },
  } : undefined
  return { title, description: description.slice(0, 180) || `${name} — ${shop.name}`, canonical, name, image, schema,
    fallback: `<main lang="uk"><h1>${escapeHtml(name)}</h1>${image ? `<img src="${escapeHtml(image)}" alt="${escapeHtml(name)}">` : ''}`
      + `<p>${escapeHtml(description)}</p><p><a href="/">Каталог</a></p></main>`,
  }
}

async function readCatalogPage(read, shop, url) {
  const filters = readCatalogFilters(url.pathname, url.search)
  const path = url.pathname === '/' ? '/' : catalogCategoryPath(filters.category, filters.subcategory)
  const categoryId = path === '/' ? null : filters.subcategory || filters.category
  const collection = filters.category === newArrivalsCategory ? 'new' : filters.category === discountedCategory ? 'sale' : 'all'
  const [metadata, listing] = await Promise.all([
    read('rpc/storefront_catalog_metadata', {}, { p_store_id: shop.id }),
    read('rpc/storefront_catalog_page_filtered', {}, {
      p_store_id: shop.id, p_category_id: categoryId, p_collection: collection,
      p_search: filters.search, p_size: filters.size, p_in_stock: filters.inStock, p_sort: filters.sort,
    }),
  ])
  const categories = categoryEntries(metadata)
  const activeCategory = categories.find(entry => entry.path === path)?.category
  if (path !== '/' && !activeCategory) return null
  const name = activeCategory ? categoryLabel(activeCategory, 'uk') : storefrontTitle
  const title = `${name} | ${shop.name}`
  const links = categories.map(({ category, path }) =>
    `<li><a href="${escapeHtml(path)}">${escapeHtml(categoryLabel(category, 'uk'))}</a></li>`).join('')
  const products = listing.rows.map(product =>
    `<li><a href="/product/${escapeHtml(product.id)}">${escapeHtml(productName(product, 'uk'))}</a></li>`).join('')
  return {
    title, canonical: siteUrl + path,
    description: activeCategory ? `${name} — каталог ${shop.name}. ${defaultDescription}` : defaultDescription,
    fallback: `<main lang="uk"><h1>${escapeHtml(name)}</h1><nav><a href="/">Каталог</a><ul>${links}</ul></nav><ul>${products}</ul></main>`,
  }
}

function rewritePage(request, shell, data, status, noIndex) {
  if (!shell.ok || !shell.headers.get('Content-Type')?.includes('text/html')) return shell
  const headers = new Headers(shell.headers)
  for (const name of ['Content-Length', 'ETag', 'Last-Modified']) headers.delete(name)
  headers.set('Cache-Control', 'no-cache')
  if (noIndex || status === 404) headers.set('X-Robots-Tag', 'noindex')
  if (status === 503) headers.set('Retry-After', '60')
  const response = new Response(request.method === 'HEAD' ? null : shell.body, { status, headers })
  if (!response.body || !data) return response

  const tags = {
    description: data.description,
    'og:url': data.canonical,
    'og:type': data.schema || data.name ? 'product' : 'website',
    'og:title': data.name ?? data.title,
    'twitter:title': data.name ?? data.title,
    'og:description': data.description,
    'twitter:description': data.description,
    'og:image': data.image,
    'twitter:image': data.image,
    'og:image:alt': data.image ? data.name : undefined,
  }
  const structuredData = data.schema
    ? `<script type="application/ld+json">${JSON.stringify(data.schema).replace(/</g, '\\u003c')}</script>`
    : ''
  return new HTMLRewriter()
    .on('html', { element: element => element.setAttribute('lang', 'uk') })
    .on('title', { element: element => element.setInnerContent(data.title) })
    .on('head', { element: element => element.append(`<link rel="canonical" href="${escapeHtml(data.canonical)}">${structuredData}`, { html: true }) })
    .on('meta[property], meta[name]', {
      element(element) {
        const name = element.getAttribute('property') ?? element.getAttribute('name')
        if (tags[name]) element.setAttribute('content', tags[name])
      },
    })
    .on('#storefront-fallback', { element: element => element.setInnerContent(data.fallback, { html: true }) })
    .transform(response)
}

const robots = `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`

export default {
  async fetch(request, { ASSETS }) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return ASSETS.fetch(request)
    const url = new URL(request.url)
    const { pathname } = url
    if (pathname === '/robots.txt') {
      return new Response(request.method === 'HEAD' ? null : robots, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' } })
    }
    if (pathname === '/sitemap.xml') {
      try {
        const xml = await sitemap(url, ASSETS)
        return new Response(request.method === 'HEAD' ? null : xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' } })
      } catch {
        return new Response(null, { status: 503, headers: { 'Retry-After': '60' } })
      }
    }

    const productId = pathname.match(productRoute)?.[1].toLowerCase()
    const category = pathname.match(catalogCategoryRoute)
    const catalogPage = pathname === '/' || Boolean(category)
    const missingRoute = !catalogPage && !productId && /^\/(?:category|product)(?:\/|$)/i.test(pathname)
    const privatePage = privateRoute.test(pathname)
    if (!catalogPage && !productId && !missingRoute && !privatePage) return ASSETS.fetch(request)
    const shell = ASSETS.fetch(new Request(new URL('/', url)))
    if (missingRoute || privatePage) {
      return rewritePage(request, await shell, null, missingRoute ? 404 : 200, privatePage)
    }

    let data
    try {
      const read = await catalogClient(url, ASSETS)
      const shop = await readShop(read)
      if (productId) {
        const [product] = await read('products', {
          id: `eq.${productId}`, store_id: `eq.${shop.id}`, is_active: 'eq.true', select: productFields, limit: '1',
          'product_variants.order': 'position.asc,id.asc', 'product_variants.limit': '1',
          'product_images.order': 'position.asc,id.asc', 'product_images.limit': '1',
        })
        data = product ? productPage(product, shop) : null
      } else {
        data = await readCatalogPage(read, shop, url)
      }
    } catch {
      return rewritePage(request, await shell, null, 503, false)
    }
    const filtered = catalogPage && filterParams.some(name => url.searchParams.has(name))
    return rewritePage(request, await shell, data, data ? 200 : 404, filtered)
  },
}
