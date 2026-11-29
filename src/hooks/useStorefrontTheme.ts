import { useEffect, useLayoutEffect, useState } from 'react'
import { defaultThemeSettings, getThemeSettings, readThemePreference, resolveTheme, themeSettingsChanged, themeStorageKey, type ThemeMode, type ThemeSettings } from '../lib/storefrontTheme'

export function useStorefrontTheme(storeId?: string) {
  const [loaded, setLoaded] = useState<{ storeId: string; settings: ThemeSettings }>()
  const [preference, setPreference] = useState<ThemeMode | null>(null)
  const [systemDark, setSystemDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches)
  const loadedSettings = loaded?.storeId === storeId ? loaded?.settings : undefined
  const settings = loadedSettings ?? defaultThemeSettings
  const mode = settings.show_theme_switch ? preference ?? settings.default_theme : settings.default_theme
  const theme = resolveTheme(mode, systemDark)

  useEffect(() => {
    if (!storeId) return
    let request: AbortController | undefined
    const load = () => {
      request?.abort()
      const current = new AbortController()
      request = current
      const timeout = AbortSignal.timeout(5000)
      const signal = AbortSignal.any?.([current.signal, timeout]) ?? timeout
      void getThemeSettings(storeId, signal).then(settings => {
        if (!current.signal.aborted) setLoaded({ storeId, settings })
      }).catch(() => {
        if (!current.signal.aborted) setLoaded(previous =>
          previous?.storeId === storeId ? previous : { storeId, settings: defaultThemeSettings })
      })
    }
    const syncPreference = () => setPreference(readThemePreference(storeId))
    syncPreference()
    load()
    window.addEventListener(themeSettingsChanged, load)
    window.addEventListener('storage', syncPreference)
    return () => {
      request?.abort()
      window.removeEventListener(themeSettingsChanged, load)
      window.removeEventListener('storage', syncPreference)
    }
  }, [storeId])

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setSystemDark(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])

  useLayoutEffect(() => {
    if (!loadedSettings) return
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#161411' : '#fafafa')
    try { localStorage.setItem('tatami.resolved-theme', theme) } catch { /* The current theme still applies without storage. */ }
  }, [theme, loadedSettings])

  const selectTheme = (next: ThemeMode) => {
    if (!storeId) return
    setPreference(next)
    try { localStorage.setItem(themeStorageKey(storeId), next) } catch { /* In-memory preference remains usable. */ }
  }

  return {
    mode,
    theme,
    showThemeSwitch: settings.show_theme_switch,
    showLanguageSwitch: settings.show_language_switch,
    defaultLanguage: settings.default_language,
    settingsReady: loadedSettings !== undefined,
    fullWidth: settings.full_width,
    selectTheme,
  }
}
