import { productDescription, productName } from '../../src/lib/productText.ts'

const siteUrl = 'https://tatamiculture.com'
const productRoute = /^\/product\/([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})\/?$/i
const productFields = 'name,name_uk,name_en,description,description_uk,description_en,product_images(public_url)'

function shortDescription(value) {
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:[-*+]\s+|\d+\.\s+|#{1,6}\s+)/gm, '')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180)
}

async function readProduct(id, requestUrl, assets) {
  const config = await assets.fetch(new URL('/__tatami-preview.json', requestUrl))
  if (!config.ok) return null
  const { url, key } = await config.json()
  if (!url || !key) return null

  const endpoint = new URL('/rest/v1/products', url)
  endpoint.search = new URLSearchParams({
    id: `eq.${id}`,
    is_active: 'eq.true',
    select: productFields,
    limit: '1',
    'product_images.order': 'position.asc,id.asc',
    'product_images.limit': '1',
  })
  const response = await fetch(endpoint, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(1800),
  })
  if (!response.ok) return null
  const [product] = await response.json()
  return product
}

function previewTags(product, id) {
  const tags = { 'og:url': `${siteUrl}/product/${id}` }
  if (!product) return tags

  const name = productName(product, 'uk')
  const description = shortDescription(productDescription(product, 'uk') || '')
  const photo = URL.parse(product.product_images?.[0]?.public_url ?? '')
  tags['og:type'] = 'product'
  if (name) {
    tags['og:title'] = tags['twitter:title'] = name
  }
  if (description) {
    tags.description = tags['og:description'] = tags['twitter:description'] = description
  }
  if (photo?.protocol === 'https:') {
    tags['og:image'] = tags['twitter:image'] = photo.href
    if (name) tags['og:image:alt'] = name
  }
  return tags
}

export default {
  async fetch(request, { ASSETS }) {
    const id = new URL(request.url).pathname.match(productRoute)?.[1].toLowerCase()
    if (!id || (request.method !== 'GET' && request.method !== 'HEAD')) return ASSETS.fetch(request)

    // Fetch the shell explicitly so crawlers also get HTML without a navigation header.
    const shell = ASSETS.fetch(new Request(new URL('/', request.url), { method: request.method }))
    const metadata = request.method === 'GET' ? readProduct(id, request.url, ASSETS).catch(() => null) : undefined
    const page = await shell
    if (!page.ok || !page.headers.get('Content-Type')?.includes('text/html')) return page

    const headers = new Headers(page.headers)
    for (const name of ['Content-Length', 'ETag', 'Last-Modified']) headers.delete(name)
    headers.set('Cache-Control', 'no-cache')
    const response = new Response(page.body, { status: page.status, headers })
    if (request.method === 'HEAD') return response

    const tags = previewTags(await metadata, id)
    return new HTMLRewriter().on('meta[property], meta[name]', {
      element(element) {
        const property = element.getAttribute('property') ?? element.getAttribute('name')
        if (Object.hasOwn(tags, property)) element.setAttribute('content', tags[property])
      },
    }).transform(response)
  },
}
