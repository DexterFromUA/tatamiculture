import { useEffect, useLayoutEffect, useState } from 'react'
import i18n from '../i18n'
import { detectBrowserLanguage, englishLanguage, getLanguageTranslations, languagePacksChanged, languagePreferenceKey, listLanguageChoices, readLanguagePreference, type LanguageChoice } from '../lib/storefrontLanguage'

const browserLanguages = () => navigator.languages?.length ? navigator.languages : [navigator.language]

export function useStorefrontLanguage(storeId: string | undefined, showSwitch: boolean, defaultLanguage: string) {
  const [preference, setPreference] = useState(readLanguagePreference)
  const [preferredLanguages, setPreferredLanguages] = useState(browserLanguages)
  const [loaded, setLoaded] = useState<{ storeId: string; choices: LanguageChoice[] } | null>(null)
  const available = loaded?.storeId === storeId ? loaded?.choices : undefined
  const choices = [englishLanguage, ...(available ?? [])]
  const locales = new Set(choices.map(choice => choice.locale))
  const fallback = defaultLanguage === 'auto' ? detectBrowserLanguage(preferredLanguages, locales)
    : locales.has(defaultLanguage) ? defaultLanguage : englishLanguage.locale
  const language = showSwitch && preference && locales.has(preference) ? preference : fallback

  useEffect(() => {
    const syncPreference = (event: StorageEvent) => {
      if (event.key === languagePreferenceKey || event.key === null) setPreference(readLanguagePreference())
    }
    const syncBrowserLanguage = () => setPreferredLanguages(browserLanguages())
    window.addEventListener('storage', syncPreference)
    window.addEventListener('languagechange', syncBrowserLanguage)
    return () => {
      window.removeEventListener('storage', syncPreference)
      window.removeEventListener('languagechange', syncBrowserLanguage)
    }
  }, [])

  useEffect(() => {
    if (!storeId) return
    let request: AbortController | undefined
    const load = () => {
      request?.abort()
      const current = new AbortController()
      request = current
      void listLanguageChoices(storeId, current.signal).then(choices => {
        if (!current.signal.aborted) setLoaded({ storeId, choices })
      }).catch(() => { /* Keep showing the currently available languages. */ })
    }
    load()
    window.addEventListener(languagePacksChanged, load)
    return () => {
      request?.abort()
      window.removeEventListener(languagePacksChanged, load)
    }
  }, [storeId])

  useLayoutEffect(() => {
    if (!storeId || language === englishLanguage.locale) {
      if (i18n.language !== englishLanguage.locale) void i18n.changeLanguage(englishLanguage.locale)
      return
    }
    const request = new AbortController()
    void getLanguageTranslations(storeId, language, request.signal).then(translations => {
      if (request.signal.aborted) return
      if (i18n.hasResourceBundle(language, 'translation')) i18n.removeResourceBundle(language, 'translation')
      i18n.addResourceBundle(language, 'translation', translations)
      void i18n.changeLanguage(language)
    }).catch(() => {
      if (!request.signal.aborted) void i18n.changeLanguage(englishLanguage.locale)
    })
    return () => request.abort()
  }, [storeId, language, available])

  const selectLanguage = (next: string) => {
    setPreference(next)
    try { localStorage.setItem(languagePreferenceKey, next) } catch { /* Keep the current choice in memory. */ }
  }

  return { choices, selectLanguage }
}
