import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: cors })
const fieldLimits = { name: 500, description: 12000, composition: 10000, careInstructions: 10000 } as const
type TranslationField = keyof typeof fieldLimits

function decodeGoogleText(value: string) {
  return value.replace(/&(?:amp|lt|gt|quot|#39|#x27|#\d+|#x[\da-f]+);/gi, entity => {
    const named: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#x27;': "'" }
    const replacement = named[entity.toLowerCase()]
    if (replacement) return replacement
    const hex = /^&#x([\da-f]+);$/i.exec(entity)
    const decimal = /^&#(\d+);$/.exec(entity)
    const codePoint = hex ? Number.parseInt(hex[1], 16) : decimal ? Number(decimal[1]) : NaN
    return Number.isFinite(codePoint) && codePoint <= 0x10ffff ? String.fromCodePoint(codePoint) : entity
  })
}

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  const googleKey = Deno.env.get('GOOGLE_TRANSLATE_API_KEY')
  const authorization = request.headers.get('Authorization')
  if (!url || !key) return json({ error: 'Supabase is not configured.' }, 503)
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'Sign in required.' }, 401)

  try {
    const client = createClient(url, key, {
      global: { headers: { Authorization: authorization } },
      auth: { persistSession: false, autoRefreshToken: false },
    })
    const { data: auth, error: authError } = await client.auth.getUser()
    if (authError || !auth.user) return json({ error: 'Sign in required.' }, 401)
    const body = await request.json().catch(() => null)
    if (typeof body?.storeId !== 'string' || !/^[a-f\d-]{36}$/i.test(body.storeId)) {
      return json({ error: 'Store is required.' }, 400)
    }
    const { data: allowed, error: membershipError } = await client.rpc('is_store_member', { target_store_id: body.storeId })
    if (membershipError || allowed !== true) return json({ error: 'Manager access required.' }, 403)

    if (!googleKey) return json({ error: 'Google Translate is not configured.', code: 'TRANSLATION_NOT_CONFIGURED' }, 503)
    const localePattern = /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/i
    if (typeof body.sourceLocale !== 'string' || !localePattern.test(body.sourceLocale)
      || typeof body.targetLocale !== 'string' || !localePattern.test(body.targetLocale)
      || body.sourceLocale.toLowerCase() === body.targetLocale.toLowerCase()) {
      return json({ error: 'Choose a valid source and target language.' }, 400)
    }
    if (!body.fields || typeof body.fields !== 'object' || Array.isArray(body.fields)) {
      return json({ error: 'Text fields are required.' }, 400)
    }

    const fields = Object.fromEntries(Object.entries(fieldLimits).flatMap(([field, limit]) => {
      const value = body.fields[field]
      return typeof value === 'string' && value.trim() && value.length <= limit ? [[field, value]] : []
    })) as Partial<Record<TranslationField, string>>
    const entries = Object.entries(fields) as [TranslationField, string][]
    const characterCount = entries.reduce((total, [, value]) => total + value.length, 0)
    if (!entries.length || characterCount > 24000) return json({ error: 'Text is empty or too long to translate.' }, 400)

    const googleLocale = (locale: string) => {
      const [language, region] = locale.toLowerCase().split('-')
      if (language === 'zh') return region === 'hant' || region === 'tw' || region === 'hk' ? 'zh-TW' : 'zh-CN'
      return language
    }
    const query = new URLSearchParams({ key: googleKey })
    const response = await fetch(`https://translation.googleapis.com/language/translate/v2?${query}`, {
      method: 'POST', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        q: entries.map(([, value]) => value),
        source: googleLocale(body.sourceLocale),
        target: googleLocale(body.targetLocale),
        format: 'text',
      }),
    })
    const payload = await response.json().catch(() => null) as {
      data?: { translations?: Array<{ translatedText?: unknown }> }
      error?: { message?: string; errors?: Array<{ reason?: string }> }
    } | null
    if (!response.ok) {
      const reason = payload?.error?.errors?.[0]?.reason
      const unsupported = response.status === 400 && /language|target|source/i.test(payload?.error?.message ?? '')
      console.warn('Google Translate request failed', { status: response.status, reason: reason ?? 'unknown' })
      return json({
        error: unsupported ? 'This language is not supported by Google Translate.' : 'Google Translate could not translate this text.',
        code: unsupported ? 'UNSUPPORTED_LANGUAGE' : 'TRANSLATION_PROVIDER_FAILED',
      }, unsupported ? 422 : 502)
    }

    const translated = payload?.data?.translations
    if (!translated || translated.length !== entries.length
      || translated.some(item => typeof item.translatedText !== 'string')) {
      return json({ error: 'Google Translate returned an invalid response.', code: 'TRANSLATION_PROVIDER_FAILED' }, 502)
    }
    const translatedFields = Object.fromEntries(entries.map(([field], index) => [
      field, decodeGoogleText(translated[index].translatedText as string),
    ]))
    return json({ fields: translatedFields, characters: characterCount })
  } catch (cause) {
    const name = cause instanceof Error ? cause.name : 'UnknownError'
    console.error('Product translation failed', { name })
    return json({ error: name === 'TimeoutError' ? 'Google Translate timed out.' : 'Could not connect to Google Translate.' }, 502)
  }
})
