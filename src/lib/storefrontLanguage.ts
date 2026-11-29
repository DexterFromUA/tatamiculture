import { supabaseRequest } from './supabase'

export type LanguageChoice = { locale: string; name: string; icon: string }
export type LanguagePack = LanguageChoice & { version: 1; translations: Record<string, string> }

export const languagePreferenceKey = 'tatami-language'
export const languagePacksChanged = 'tatami:languages-changed'
export const englishLanguage = { locale: 'en', name: 'English', icon: '🇬🇧' }

export function contentEditorLanguage(choices: readonly LanguageChoice[], preferred?: string) {
  return choices.find(choice => choice.locale === preferred)?.locale ?? englishLanguage.locale
}
const maxPackBytes = 256 * 1024
const maxIconBytes = 16 * 1024
const imageTypes = ['image/png', 'image/webp', 'image/jpeg']

export class LanguageFileError extends Error {}

export function normalizeLocale(value: unknown) {
  if (typeof value !== 'string' || value.length > 35) return null
  try {
    const locale = Intl.getCanonicalLocales(value.trim())[0]?.toLowerCase()
    return locale && /^[a-z]{2,8}(?:-[a-z0-9]{1,8})*$/.test(locale) && !['auto', 'cimode', 'dev'].includes(locale) ? locale : null
  } catch {
    return null
  }
}

export function readLanguagePreference() {
  try {
    return normalizeLocale(localStorage.getItem(languagePreferenceKey))
  } catch {
    return null
  }
}

export function detectBrowserLanguage(preferredLanguages: readonly string[], availableLocales: ReadonlySet<string>) {
  for (const preferred of preferredLanguages) {
    const locale = normalizeLocale(preferred)
    if (!locale) continue
    const parts = locale.split('-')
    while (parts.length > 0) {
      const candidate = parts.join('-')
      if (availableLocales.has(candidate)) return candidate
      parts.pop()
    }
  }
  return englishLanguage.locale
}

export function contentLanguage(language?: string): 'en' | 'uk' {
  return language?.split('-')[0] === 'uk' ? 'uk' : 'en'
}

export function isLanguageImage(icon: string) {
  return icon.length <= Math.ceil(maxIconBytes / 3) * 4 + 32
    && /^data:image\/(png|webp|jpeg);base64,[a-z0-9+/]+={0,2}$/i.test(icon)
}

export async function readLanguagePack(file: File, iconFile?: File | null): Promise<LanguagePack> {
  if (file.size > maxPackBytes) throw new LanguageFileError('Language files must be 256 KB or smaller.')
  const payload: unknown = JSON.parse(await file.text().then(contents => contents.replace(/^\uFEFF/, '')))
  if (!payload || typeof payload !== 'object') throw new LanguageFileError('Invalid language file.')
  const { version, locale: code, name, icon, translations } = payload as Record<string, unknown>
  const locale = normalizeLocale(code)
  if (locale === englishLanguage.locale) throw new LanguageFileError('Change the locale code in the template before uploading.')
  if (version !== 1 || !locale || typeof name !== 'string' || !name.trim() || name.trim().length > 80
    || !translations || typeof translations !== 'object' || Array.isArray(translations)) {
    throw new LanguageFileError('Invalid language file.')
  }

  const entries = Object.entries(translations)
  if (!entries.length || entries.some(([key, value]) => !key || ['__proto__', 'constructor', 'prototype'].includes(key) || typeof value !== 'string')) {
    throw new LanguageFileError('Invalid language file.')
  }

  let selectedIcon = typeof icon === 'string' ? icon.trim() : ''
  if (iconFile) {
    if (!imageTypes.includes(iconFile.type) || !iconFile.size || iconFile.size > maxIconBytes) {
      throw new LanguageFileError('Use a PNG, WebP or JPEG icon up to 16 KB.')
    }
    const bytes = new Uint8Array(await iconFile.arrayBuffer())
    selectedIcon = `data:${iconFile.type};base64,${btoa(String.fromCharCode(...bytes))}`
  } else if (selectedIcon.length > 16 && !isLanguageImage(selectedIcon)) {
    throw new LanguageFileError('Use an emoji or a PNG, WebP or JPEG icon up to 16 KB.')
  }

  return { version: 1, locale, name: name.trim(), icon: selectedIcon, translations: Object.fromEntries(entries) }
}

const packsPath = '/rest/v1/storefront_language_packs'
const packFilter = (storeId: string) => `store_id=eq.${encodeURIComponent(storeId)}`

export function listLanguageChoices(storeId: string, signal?: AbortSignal) {
  return supabaseRequest<LanguageChoice[]>(`${packsPath}?${packFilter(storeId)}&select=locale,name,icon&order=name.asc`, { signal })
}

export async function getLanguageTranslations(storeId: string, locale: string, signal?: AbortSignal) {
  const rows = await supabaseRequest<Pick<LanguagePack, 'translations'>[]>(
    `${packsPath}?${packFilter(storeId)}&locale=eq.${encodeURIComponent(locale)}&select=translations`, { signal })
  if (!rows[0]) throw new Error('Could not load the language.')
  return rows[0].translations
}

export async function saveLanguagePack(storeId: string, token: string, pack: LanguagePack) {
  const { locale, name, icon, translations } = pack
  await supabaseRequest(`${packsPath}?on_conflict=store_id,locale`, {
    method: 'POST', token, headers: { Prefer: 'resolution=merge-duplicates' },
    body: JSON.stringify({ store_id: storeId, locale, name, icon, translations }),
  })
}

export async function removeLanguagePack(storeId: string, token: string, locale: string) {
  const removed = await supabaseRequest<{ locale: string }[]>(
    `${packsPath}?${packFilter(storeId)}&locale=eq.${encodeURIComponent(locale)}&select=locale`,
    { method: 'DELETE', token, headers: { Prefer: 'return=representation' } },
  )
  if (!removed.length) throw new Error('Could not remove the language.')
}
