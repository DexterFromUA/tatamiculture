export type ContentTranslations<Copy> = Record<string, Partial<Copy>>

export function localizedText<Field extends string>(
  translations: ContentTranslations<Record<Field, string>> | undefined, field: Field, language = 'en', fallback = '',
) {
  const locale = language.toLowerCase()
  for (const candidate of new Set([locale, locale.split('-')[0], 'en', 'uk'])) {
    const text = translations?.[candidate]?.[field]
    if (text?.trim()) return text
  }
  return fallback
}
