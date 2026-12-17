const uuid = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
const productPath = new RegExp(`^product-images/products/(${uuid})/([a-f0-9-]+\\.(?:jpg|jpeg|png|webp))$`, 'i')
const bannerPath = new RegExp(`^storefront-banners/(${uuid})/([a-f0-9-]+\\.(?:jpg|jpeg|png|webp|mp4|webm|mov))$`, 'i')
const types = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime' }

function json(message, status) {
  return Response.json({ message }, { status })
}

function productUploadProject(request, env) {
  const { SHOP_SUPABASE_URL, SHOP_SUPABASE_ANON_KEY } = env
  if (!SHOP_SUPABASE_URL || !SHOP_SUPABASE_ANON_KEY) return env

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return env
  const payload = authorization.slice('Bearer '.length).split('.')[1]
  if (!payload) return env
  try {
    const { iss } = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
    // The issuer selects a configured project. That project's Auth still validates the token.
    if (iss === `${SHOP_SUPABASE_URL}/auth/v1`) {
      return { SUPABASE_URL: SHOP_SUPABASE_URL, SUPABASE_ANON_KEY: SHOP_SUPABASE_ANON_KEY }
    }
  } catch {
    // Keep sending malformed tokens through the existing Auth validation path.
  }
  return env
}

function supabaseRpc(env, name, token, args, apiKey = env.SUPABASE_ANON_KEY) {
  return fetch(`${env.SUPABASE_URL}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: apiKey, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(10000),
  })
}

async function authorize(request, env, match, product) {
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return json('Authentication required', 401)
  const headers = { apikey: env.SUPABASE_ANON_KEY, Authorization: authorization }
  const user = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers, signal: AbortSignal.timeout(10000) })
  if (!user.ok) return json('Session expired', user.status === 401 || user.status === 403 ? 401 : 503)
  let storeId = match[1]
  if (product) {
    const response = await fetch(`${env.SUPABASE_URL}/rest/v1/products?id=eq.${storeId}&select=store_id`, { headers, signal: AbortSignal.timeout(10000) })
    if (!response.ok) return json('Could not check product permissions', 503)
    storeId = (await response.json())[0]?.store_id
    if (!storeId) return json('Access denied', 403)
  }
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/is_store_member`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ target_store_id: storeId }), signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) return json('Could not check store permissions', 503)
  return await response.json() === true ? null : json('Access denied', 403)
}

export async function handle(request, env) {
  const url = new URL(request.url)
  let key
  try { key = decodeURIComponent(url.pathname.slice(1)) } catch { return json('Invalid path', 400) }
  if (key.includes('..') || key.includes('\\') || key.includes('%')) return json('Invalid path', 400)
  if (!key.startsWith('product-images/') && !key.startsWith('storefront-banners/')) return json('Not found', 404)
  if (request.method === 'GET' || request.method === 'HEAD') {
    // Old imported filenames are preserved; new writes use strict UUID paths below.
    const object = request.method === 'HEAD'
      ? await env.MEDIA.head(key)
      : await env.MEDIA.get(key, request.headers.has('Range') ? { range: request.headers } : undefined)
    if (!object) return json('Not found', 404)
    const headers = new Headers({ 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes' })
    object.writeHttpMetadata(headers)
    headers.set('ETag', object.httpEtag)
    if (request.headers.get('If-None-Match') === object.httpEtag) return new Response(null, { status: 304, headers })
    let status = 200
    if (request.headers.has('Range') && object.range && 'offset' in object.range && 'length' in object.range) {
      const { offset, length } = object.range
      headers.set('Content-Range', `bytes ${offset}-${offset + length - 1}/${object.size}`)
      headers.set('Content-Length', String(length))
      status = 206
    } else headers.set('Content-Length', String(object.size))
    return new Response(request.method === 'HEAD' ? null : object.body, { status, headers })
  }
  if (!['PUT', 'DELETE'].includes(request.method)) return json('Method not allowed', 405)
  const product = key.match(productPath)
  const match = product || key.match(bannerPath)
  if (!match) return json('Invalid media path', 400)
  if (product && request.method === 'DELETE') return json('Product media is deleted through catalogue cleanup', 405)
  const project = product ? productUploadProject(request, env) : env
  const denied = await authorize(request, project, match, Boolean(product))
  if (denied) return denied
  if (request.method === 'DELETE') {
    await env.MEDIA.delete(key)
    return new Response(null, { status: 204 })
  }
  const extension = key.split('.').pop().toLowerCase()
  const contentType = types[extension]
  if (request.headers.get('Content-Type')?.split(';')[0] !== contentType) return json('Unsupported media type', 415)
  const limit = contentType.startsWith('video/') ? 50 * 1024 * 1024 : 5 * 1024 * 1024
  const size = Number(request.headers.get('Content-Length'))
  if (!Number.isSafeInteger(size) || size <= 0 || size > limit) return json('Invalid file size', 413)
  if (!request.body) return json('Empty file', 400)
  if (product) {
    const token = request.headers.get('Authorization').slice('Bearer '.length)
    const reserved = await supabaseRpc(project, 'reserve_catalog_media_upload', token, { p_path: key.slice('product-images/'.length) })
    if (!reserved.ok) return json('Could not reserve media upload', 503)
    if (await reserved.json() !== true) return json('This image was retired. Choose the file again to get a new upload.', 409)
  }
  // The request body already carries a length in Workers. R2 consumes it
  // directly and rejects a length mismatch without publishing a partial object.
  const object = await env.MEDIA.put(key, request.body, {
    httpMetadata: { contentType },
    onlyIf: !product && request.headers.get('x-upsert') === 'true' ? undefined : { etagDoesNotMatch: '*' },
  })
  const retry = product && request.headers.get('x-upsert') === 'true'
  return object || retry ? Response.json({ key }) : json('File already exists', 409)
}

export default {
  async scheduled(_event, env) {
    const key = env.SUPABASE_MEDIA_CLEANUP_KEY
    if (!key) throw new Error('Product media cleanup key is missing')
    const claimed = await supabaseRpc(env, 'claim_catalog_media_cleanup', key, { p_limit: 500 }, key)
    if (!claimed.ok) throw new Error(`Could not claim media cleanup (HTTP ${claimed.status})`)
    const paths = await claimed.json()
    if (!Array.isArray(paths) || paths.some(path => typeof path !== 'string' || !productPath.test(`product-images/${path}`))) {
      throw new Error('Invalid product media cleanup batch')
    }
    if (!paths.length) return
    await env.MEDIA.delete(paths.map(path => `product-images/${path}`))
    const finished = await supabaseRpc(env, 'finish_catalog_media_cleanup', key, { p_paths: paths }, key)
    if (!finished.ok) throw new Error(`Could not finish media cleanup (HTTP ${finished.status})`)
  },
  async fetch(request, env) {
    const origin = request.headers.get('Origin')
    const allowed = (env.ALLOWED_ORIGINS || '').split(',').includes(origin)
    const cors = {
      ...(allowed ? { 'Access-Control-Allow-Origin': origin } : {}),
      'Access-Control-Allow-Methods': 'GET, HEAD, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-upsert',
      'Access-Control-Expose-Headers': 'ETag, Content-Range', 'Vary': 'Origin',
    }
    if (origin && !allowed && !['GET', 'HEAD'].includes(request.method)) return json('Origin not allowed', 403)
    let response
    try {
      response = request.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await handle(request, env)
    } catch {
      response = json('Media storage temporarily unavailable', 503)
    }
    const headers = new Headers(response.headers)
    for (const [name, value] of Object.entries(cors)) headers.set(name, value)
    return new Response(response.body, { status: response.status, headers })
  },
}
