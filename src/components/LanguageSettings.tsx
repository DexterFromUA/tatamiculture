import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { useStore } from '../context/StoreContext'
import english from '../locales/en.json'
import { getThemeSettings, saveThemeSettings, themeSettingsChanged, type ThemeSettings } from '../lib/storefrontTheme'
import { englishLanguage, LanguageFileError, languagePacksChanged, listLanguageChoices, readLanguagePack, removeLanguagePack, saveLanguagePack, type LanguageChoice } from '../lib/storefrontLanguage'
import { LanguageIcon } from './LanguageIcon'
import { SettingsSectionHeading } from './SettingsSectionHeading'
import { ToggleSwitch } from './ToggleSwitch'
import { CrmSaveBar } from './CrmSaveBar'

type LanguageDraft = Pick<ThemeSettings, 'show_language_switch' | 'default_language'>

function downloadLanguageTemplate() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(english, null, 2) + '\n'], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'tatami-language-en.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function LanguageSettings({ heading, active }: { heading: { number: string; title: string }; active: boolean }) {
  const { t } = useTranslation()
  const { store } = useStore()
  const { token } = useAuth()
  const storeId = store?.id
  const formId = useId()
  const hintId = useId()
  const [draft, setDraft] = useState<LanguageDraft | null>(null)
  const [baseline, setBaseline] = useState<LanguageDraft | null>(null)
  const [choices, setChoices] = useState<LanguageChoice[]>([])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [packBusy, setPackBusy] = useState(false)
  const [packStatus, setPackStatus] = useState('')

  useEffect(() => {
    if (!storeId) return
    let mounted = true
    void getThemeSettings(storeId).then(settings => {
      if (!mounted) return
      const loaded = { show_language_switch: settings.show_language_switch, default_language: settings.default_language }
      setDraft(loaded)
      setBaseline(loaded)
    }).catch(() => {
      if (mounted) setError('Could not load language settings.')
    })
    return () => { mounted = false }
  }, [storeId])

  useEffect(() => {
    if (!active || !storeId) return
    const request = new AbortController()
    void listLanguageChoices(storeId, request.signal).then(items => {
      if (!request.signal.aborted) setChoices(items)
    }).catch(() => {
      if (!request.signal.aborted) setError('Could not load the languages.')
    })
    return () => request.abort()
  }, [active, storeId])

  const languages = [englishLanguage, ...choices]
  const dirty = draft && baseline && (draft.show_language_switch !== baseline.show_language_switch
    || draft.default_language !== baseline.default_language)
  const save = async () => {
    if (!storeId || !token || !draft || !baseline || !dirty || saving || packBusy) return
    setSaving(true)
    setSaved(false)
    setError('')
    try {
      await saveThemeSettings(storeId, token, {
        ...(draft.show_language_switch !== baseline.show_language_switch && { show_language_switch: draft.show_language_switch }),
        ...(draft.default_language !== baseline.default_language && { default_language: draft.default_language }),
      })
      setBaseline(draft)
      setSaved(true)
      window.dispatchEvent(new Event(themeSettingsChanged))
    } catch {
      setError('Could not save language settings.')
    } finally {
      setSaving(false)
    }
  }

  const upload = async (form: HTMLFormElement) => {
    if (!storeId || !token || packBusy) return
    const values = new FormData(form)
    const languageFile = values.get('language')
    const iconFile = values.get('icon')
    if (!(languageFile instanceof File)) return

    setPackBusy(true)
    setError('')
    setPackStatus('')
    try {
      const pack = await readLanguagePack(languageFile, iconFile instanceof File && iconFile.size ? iconFile : null)
      await saveLanguagePack(storeId, token, pack)
      const { locale, name, icon } = pack
      setChoices(items => [...items.filter(item => item.locale !== locale), { locale, name, icon }]
        .sort((a, b) => a.name.localeCompare(b.name)))
      form.reset()
      setPackStatus('Language uploaded.')
      window.dispatchEvent(new Event(languagePacksChanged))
    } catch (cause) {
      setError(cause instanceof SyntaxError ? 'Invalid language file.'
        : cause instanceof LanguageFileError ? cause.message : 'Could not upload the language.')
    } finally {
      setPackBusy(false)
    }
  }

  const remove = async (locale: string) => {
    if (!storeId || !token || packBusy || saving) return
    setPackBusy(true)
    setError('')
    setPackStatus('')
    try {
      await removeLanguagePack(storeId, token, locale)
      setChoices(items => items.filter(item => item.locale !== locale))
      const resetDefault = (current: LanguageDraft | null) => current?.default_language === locale
        ? { ...current, default_language: englishLanguage.locale } : current
      setDraft(resetDefault)
      setBaseline(resetDefault)
      setPackStatus('Language removed.')
      window.dispatchEvent(new Event(languagePacksChanged))
      window.dispatchEvent(new Event(themeSettingsChanged))
    } catch {
      setError('Could not remove the language.')
    } finally {
      setPackBusy(false)
    }
  }

  return <>
    <SettingsSectionHeading {...heading} />
    {error && <p className="error" role="alert">{t(error)}</p>}
    {draft && <form id={formId} className="form language-settings__preferences" onSubmit={event => {
      event.preventDefault()
      void save()
    }}>
      <label className="field switch-field">
        <ToggleSwitch checked={draft.show_language_switch} disabled={saving} onChange={event => {
          setDraft({ ...draft, show_language_switch: event.target.checked })
          setSaved(false)
        }} />
        {t('Show language switch in the header')}
      </label>
      <label className="field language-settings__default">
        <span>{t('Default language')}</span>
        <select value={draft.default_language} disabled={saving || packBusy} onChange={event => {
          setDraft({ ...draft, default_language: event.target.value })
          setSaved(false)
        }}>
          <option value="auto">{t('Automatically')}</option>
          {languages.map(language => <option key={language.locale} value={language.locale} lang={language.locale}>{language.name}</option>)}
          {draft.default_language !== 'auto' && !languages.some(language => language.locale === draft.default_language)
            && <option value={draft.default_language} hidden>{draft.default_language}</option>}
        </select>
      </label>
      {saved && <p className="success" role="status">{t('Saved')}</p>}
    </form>}
    <section className="settings-card language-settings">
      <header className="banner-settings__header"><h3>{t('Languages')}</h3></header>
      <ul className="language-settings__list" aria-label={t('Languages')}>
        {languages.map(choice => <li key={choice.locale}>
          <div className="language-settings__identity">
            <LanguageIcon icon={choice.icon} />
            <div className="language-settings__name">
              <strong lang={choice.locale}>{choice.name}</strong>
              <small>{choice.locale.toUpperCase()}</small>
            </div>
          </div>
          {choice.locale !== englishLanguage.locale
            && <button type="button" className="language-settings__action text-btn" disabled={!token || packBusy || saving}
              aria-label={t('Remove language {{name}}', { name: choice.name })}
              onClick={() => void remove(choice.locale)}>{t('Remove')}</button>}
        </li>)}
      </ul>
      <div className="language-settings__upload">
      <div className="language-settings__upload-header">
        <h3>{t('Upload language')}</h3>
        <button type="button" className="text-btn" onClick={downloadLanguageTemplate}>{t('Download English language template')}</button>
      </div>
      <p id={hintId} className="language-settings__hint muted">{t('Change the locale and name in the JSON file. Translate the values and keep the keys and placeholders. Uploading the same locale replaces its translations.')}</p>
      <form className="language-settings__upload-form" onSubmit={event => {
        event.preventDefault()
        void upload(event.currentTarget)
      }}>
        <label className="field">
          <span>{t('Language JSON file')}</span>
          <input type="file" name="language" accept=".json,application/json" required aria-describedby={hintId} disabled={packBusy} />
        </label>
        <label className="field">
          <span>{t('Language icon (optional)')}</span>
          <input type="file" name="icon" accept="image/png,image/webp,image/jpeg" disabled={packBusy} />
          <small className="muted">{t('PNG, WebP or JPEG up to 16 KB. You can also set an emoji in the JSON file.')}</small>
        </label>
        <button type="submit" className="btn" disabled={!token || packBusy}>{t(packBusy ? 'Saving…' : 'Upload language')}</button>
      </form>
      {packStatus && <p className="success" role="status">{t(packStatus)}</p>}
      </div>
    </section>
    <CrmSaveBar open={active && (Boolean(dirty) || saving)} form={formId} busy={saving} disabled={!token || packBusy} onCancel={() => {
      setDraft(baseline)
      setError('')
      setSaved(false)
    }} />
  </>
}
