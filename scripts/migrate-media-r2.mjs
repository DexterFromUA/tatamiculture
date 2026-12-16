// Copies and verifies public Supabase media. Does not change database rows or delete originals.
// node scripts/migrate-media-r2.mjs SOURCE_MANIFEST CHECKPOINT [MAX_FILES]
// Manifest: Supabase CLI JSON { rows: [{ bucket_id, name, size, content_type }] }.
// Uses an existing Wrangler login, or CLOUDFLARE_API_TOKEN. No credentials are logged.
import { readFile, appendFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { homedir } from 'node:os'
import { createHash } from 'node:crypto'

const [manifest, checkpoint, maxFiles] = process.argv.slice(2)
if (!manifest || !checkpoint) throw new Error('Usage: node scripts/migrate-media-r2.mjs MANIFEST CHECKPOINT [MAX_FILES]')
const source = 'https://qdahhrhhuoupkdjhiygx.supabase.co/storage/v1/object/public'
const account = '4aa4019250071b74b1bef3bd3ffe53a7'
const bucket = 'tatami-media'
let token = process.env.CLOUDFLARE_API_TOKEN
if (!token) {
  const config = await readFile(join(homedir(), 'Library/Preferences/.wrangler/config/default.toml'), 'utf8')
  token = config.match(/^oauth_token\s*=\s*"([^"]+)"/m)?.[1]
}
if (!token) throw new Error('Authorize Wrangler first')
const parsed = JSON.parse(await readFile(manifest, 'utf8'))
const rows = parsed.rows ?? parsed
const completed = new Map((await readFile(checkpoint, 'utf8').catch(() => '')).split('\n').filter(Boolean).map(line => {
  const item = JSON.parse(line); return [item.key, item]
}))
const encode = key => key.split('/').map(encodeURIComponent).join('/')
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const pending = rows.filter(row => {
  const done = completed.get(`${row.bucket_id}/${row.name}`)
  return !done || done.size !== row.size
}).slice(0, maxFiles ? Number(maxFiles) : undefined)
await mkdir(dirname(checkpoint), { recursive: true })
let cursor = 0, count = 0
let lastProgress = Date.now()
async function copy(row) {
  const key = `${row.bucket_id}/${row.name}`
  if (!['product-images', 'storefront-banners'].includes(row.bucket_id) || key.includes('..')) throw new Error('Unexpected source key')
  const from = await fetch(`${source}/${encode(key)}`, { signal: AbortSignal.timeout(120000) })
  if (!from.ok) throw new Error(`Source HTTP ${from.status}: ${key}`)
  const bytes = Buffer.from(await from.arrayBuffer())
  if (bytes.length !== Number(row.size)) throw new Error(`Source size mismatch: ${key}`)
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${bucket}/objects/${encode(key)}`
  const response = await fetch(endpoint, {
    method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': row.content_type || from.headers.get('Content-Type') || 'application/octet-stream' },
    body: bytes, signal: AbortSignal.timeout(120000),
  })
  if (!response.ok) throw new Error(`R2 upload HTTP ${response.status}: ${key}`)
  await response.arrayBuffer()
  // Verify the bytes through the same public endpoint the storefront will use.
  const verified = await fetch(`https://media.tatamiculture.com/${encode(key)}`, { signal: AbortSignal.timeout(120000), cache: 'no-store' })
  if (!verified.ok) throw new Error(`R2 verification HTTP ${verified.status}: ${key}`)
  const downloaded = Buffer.from(await verified.arrayBuffer())
  const sha256 = hash(bytes)
  if (downloaded.length !== bytes.length || hash(downloaded) !== sha256) throw new Error(`R2 checksum mismatch: ${key}`)
  await appendFile(checkpoint, JSON.stringify({ key, size: bytes.length, sha256 }) + '\n', { mode: 0o600 })
  count++
  if (count % 100 === 0 || Date.now() - lastProgress > 20000) {
    console.log(`Verified ${count}/${pending.length} this run; ${completed.size + count}/${rows.length} total`)
    lastProgress = Date.now()
  }
}
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < pending.length) {
    const row = pending[cursor++]
    for (let attempt = 0; ; attempt++) {
      try { await copy(row); break } catch (error) {
        if (attempt >= 3 || /HTTP (401|402|403)/.test(error.message)) throw error
        await new Promise(resolve => setTimeout(resolve, 1000 * (attempt + 1)))
      }
    }
  }
}))
console.log(`Finished: ${count} copied and SHA-256 verified; ${completed.size + count}/${rows.length} total. Originals preserved.`)
