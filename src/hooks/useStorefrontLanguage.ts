import { useEffect, useState } from 'react'
import i18n from '../i18n'
import { detectBrowserLanguage, englishLanguage, getLanguageTranslations, languagePacksChanged, languagePreferenceKey, listLanguageChoices, readLanguagePreference, type LanguageChoice } from '../lib/storefrontLanguage'

const browserLanguages = () => navigator.languages?.length ? navigator.languages : [navigator.language]
const requestTimeout = 5000

export function useStorefrontLanguage(storeId: string | undefined, showSwitch: boolean, defaultLanguage: string, settingsReady: boolean) {
  const [preference, setPreference] = useState(readLanguagePreference)
  const [preferredLanguages, setPreferredLanguages] = useState(browserLanguages)
  const [loaded, setLoaded] = useState<{ storeId: string; choices: LanguageChoice[] } | null>(null)
  const [readyStoreId, setReadyStoreId] = useState<string>()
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
      const timeout = AbortSignal.timeout(requestTimeout)
      const signal = AbortSignal.any?.([current.signal, timeout]) ?? timeout
      void listLanguageChoices(storeId, signal).then(choices => {
        if (!current.signal.aborted) setLoaded({ storeId, choices })
      }).catch(() => {
        if (!current.signal.aborted) setLoaded(previous =>
          previous?.storeId === storeId ? previous : { storeId, choices: [] })
      })
    }
    load()
    window.addEventListener(languagePacksChanged, load)
    return () => {
      request?.abort()
      window.removeEventListener(languagePacksChanged, load)
    }
  }, [storeId])

  useEffect(() => {
    if (!storeId || !settingsReady || !available) return
    const request = new AbortController()
    const activate = async () => {
      let next = language
      if (language !== englishLanguage.locale) {
        const timeout = AbortSignal.timeout(requestTimeout)
        const signal = AbortSignal.any?.([request.signal, timeout]) ?? timeout
        try {
          const translations = await getLanguageTranslations(storeId, language, signal)
          if (request.signal.aborted) return
          if (i18n.hasResourceBundle(language, 'translation')) i18n.removeResourceBundle(language, 'translation')
          i18n.addResourceBundle(language, 'translation', translations)
        } catch {
          if (request.signal.aborted) return
          // Keep a working translation when its refresh fails.
          if (i18n.language !== language || !i18n.hasResourceBundle(language, 'translation')) next = englishLanguage.locale
        }
      }
      await i18n.changeLanguage(next)
      if (!request.signal.aborted) setReadyStoreId(storeId)
    }
    void activate()
    return () => request.abort()
  }, [storeId, settingsReady, language, available])

  const selectLanguage = (next: string) => {
    setPreference(next)
    try { localStorage.setItem(languagePreferenceKey, next) } catch { /* Keep the current choice in memory. */ }
  }

  return { choices, selectLanguage, languageReady: Boolean(storeId && readyStoreId === storeId) }
}
