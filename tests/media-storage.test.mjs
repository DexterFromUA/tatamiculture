import test from 'node:test'
import assert from 'node:assert/strict'
import worker from '../cloudflare/media/worker.js'

const key = 'product-images/products/006425dd-44a1-44a7-b894-b68956fb63d4/02f50d5f-ffa3-4ef5-b523-7b9fa2caa920.webp'
const env = { ALLOWED_ORIGINS: 'https://tatamiculture.com', SUPABASE_URL: 'https://example.supabase.co', SUPABASE_ANON_KEY: 'public-key' }
const request = (method, extra = {}) => new Request(`https://media.tatamiculture.com/${key}`, { method, ...extra })

test('anonymous writes cannot reach R2', async () => {
  const response = await worker.fetch(request('PUT'), env)
  assert.equal(response.status, 401)
})

test('foreign browser origin is rejected before checking credentials', async () => {
  const response = await worker.fetch(request('DELETE', { headers: { Origin: 'https://other.example' } }), env)
  assert.equal(response.status, 403)
})

test('preflight allows the storefront without reflecting arbitrary origins', async () => {
  const response = await worker.fetch(request('OPTIONS', { headers: { Origin: 'https://tatamiculture.com' } }), env)
  assert.equal(response.status, 204)
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), 'https://tatamiculture.com')
})

test('a valid customer JWT does not grant store membership', async t => {
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/auth/v1/user') ? Response.json({ id: 'customer' })
    : url.includes('/products?') ? Response.json([{ store_id: 'store' }]) : Response.json(false))
  const response = await worker.fetch(request('PUT', { headers: { Authorization: 'Bearer customer' } }), env)
  assert.equal(response.status, 403)
})

test('staff upload preserves metadata and sends conditional create to R2', async t => {
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/auth/v1/user') ? Response.json({ id: 'staff' })
    : url.includes('/products?') ? Response.json([{ store_id: 'store' }]) : Response.json(true))
  let uploaded
  const MEDIA = { put: async (...args) => { uploaded = args; return { key } } }
  const response = await worker.fetch(request('PUT', {
    headers: { Authorization: 'Bearer staff', 'Content-Type': 'image/webp', 'Content-Length': '4' }, body: 'test',
  }), { ...env, MEDIA })
  assert.equal(response.status, 200)
  assert.equal(uploaded[0], key)
  assert.ok(uploaded[1] instanceof ReadableStream)
  assert.equal(await new Response(uploaded[1]).text(), 'test')
  assert.deepEqual(uploaded[2], { httpMetadata: { contentType: 'image/webp' }, onlyIf: { etagDoesNotMatch: '*' } })
})

test('product retries preserve existing objects and retired paths cannot be uploaded', async t => {
  let reserved = true
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/auth/v1/user') ? Response.json({ id: 'staff' })
    : url.includes('/products?') ? Response.json([{ store_id: 'store' }])
      : Response.json(url.endsWith('/reserve_catalog_media_upload') ? reserved : true))
  const put = t.mock.fn(async (_key, _body, options) => {
    assert.deepEqual(options.onlyIf, { etagDoesNotMatch: '*' })
    return null
  })
  const upload = () => worker.fetch(request('PUT', {
    headers: { Authorization: 'Bearer staff', 'Content-Type': 'image/webp', 'Content-Length': '4', 'x-upsert': 'true' }, body: 'test',
  }), { ...env, MEDIA: { put } })
  assert.equal((await upload()).status, 200)
  reserved = false
  assert.equal((await upload()).status, 409)
  assert.equal(put.mock.callCount(), 1)
  assert.equal((await worker.fetch(request('DELETE', { headers: { Authorization: 'Bearer staff' } }), env)).status, 405)
})

test('cleanup deletes only claimed objects and acknowledges them after R2 succeeds', async t => {
  const path = key.slice('product-images/'.length)
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer cleanup')
    if (url.endsWith('/claim_catalog_media_cleanup')) {
      calls.push('claim')
      assert.deepEqual(JSON.parse(options.body), { p_limit: 500 })
      return Response.json([path])
    }
    calls.push('finish')
    assert.deepEqual(JSON.parse(options.body), { p_paths: [path] })
    return new Response(null, { status: 204 })
  })
  const cleanupEnv = { ...env, SUPABASE_MEDIA_CLEANUP_KEY: 'cleanup' }
  await assert.rejects(worker.scheduled({}, { ...cleanupEnv, MEDIA: { delete: async () => { throw new Error('R2 unavailable') } } }), /R2 unavailable/)
  assert.deepEqual(calls, ['claim'])
  await worker.scheduled({}, { ...cleanupEnv, MEDIA: { delete: async paths => {
    assert.deepEqual(paths, [key])
    calls.push('delete')
  } } })
  assert.deepEqual(calls, ['claim', 'claim', 'delete', 'finish'])
})

test('public ranged reads support banner playback and HEAD', async () => {
  const object = { size: 10, range: { offset: 2, length: 3 }, httpEtag: '"abc"', body: '234', writeHttpMetadata: h => h.set('Content-Type', 'video/mp4') }
  const MEDIA = { get: async () => object, head: async () => ({ ...object, range: undefined }) }
  const response = await worker.fetch(request('GET', { headers: { Range: 'bytes=2-4' } }), { ...env, MEDIA })
  assert.equal(response.status, 206)
  assert.equal(response.headers.get('Content-Range'), 'bytes 2-4/10')
  assert.equal(await response.text(), '234')
  const head = await worker.fetch(request('HEAD'), { ...env, MEDIA })
  assert.equal(await head.text(), '')
  assert.equal(head.headers.get('Content-Length'), '10')
})
