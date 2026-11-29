import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useOutletContext } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useStore } from '../context/StoreContext'
import { bannerDeviceForWidth, bannerSettingsForDevice, bannerSlideInterval, defaultBannerAdvancedSettings, defaultBannerTitle, withLegacyBannerCopy, type Banner, type BannerDevice, type BannerDeviceSettings, type BannerImage } from '../lib/banner'
import { contentEditorLanguage } from '../lib/storefrontLanguage'
import { removeBannerImage, SupabaseError, supabaseRequest, uploadBannerImage } from '../lib/supabase'
import { BannerLayoutSettings } from './BannerLayoutSettings'
import { BannerPreview } from './BannerPreview'
import { ContentLanguageSelect } from './ContentLanguageSelect'
import { LocalImagePreview } from './LocalImagePreview'
import { useStorefrontSettingsSave } from './StorefrontSettingsSave'
import { ToggleSwitch } from './ToggleSwitch'
import type { CatalogNavigation } from './StoreLayout'

const contentOptions = [
  { mode: 'text', label: 'Text only' },
  { mode: 'both', label: 'Text and media' },
  { mode: 'media', label: 'Media only' },
] as const
const devices = ['desktop', 'mobile'] as const
const textFields = [
  { key: 'kicker', label: 'Banner eyebrow', maxLength: 80 },
  { key: 'title', label: 'Banner heading', maxLength: 80 },
  { key: 'description', label: 'Banner description', maxLength: 240 },
] as const

type BannerDraft = {
  settings: BannerDeviceSettings
  files: File[]
  intervalInput: string | null
}

function createDrafts(row: Banner | null): Record<BannerDevice, BannerDraft> {
  return {
    desktop: { settings: bannerSettingsForDevice(row, 'desktop'), files: [], intervalInput: null },
    mobile: { settings: bannerSettingsForDevice(row, 'mobile'), files: [], intervalInput: null },
  }
}

function activeInterval(draft: BannerDraft) {
  const { settings, intervalInput } = draft
  return settings.enabled && settings.content_mode !== 'text' && settings.autoplay_slides ? intervalInput : null
}

function mediaPaths(row: Banner | null) {
  return new Set([
    row?.image_path,
    ...(row?.images ?? []).map(image => image?.path),
    ...devices.flatMap(device => bannerSettingsForDevice(row, device).images.map(image => image.path)),
  ].filter((path): path is string => Boolean(path)))
}

export function BannerSettings() {
  const { store } = useStore()
  const storeId = store?.id
  const { token } = useAuth()
  const { t, i18n } = useTranslation()
  const { languages } = useOutletContext<CatalogNavigation>()
  const [selectedLocale, setSelectedLocale] = useState<string>()
  const locale = contentEditorLanguage(languages, selectedLocale ?? i18n.resolvedLanguage)
  const headingId = useId()
  const imageHintId = useId()
  const deviceSwitchId = useId()
  const contentSwitchId = useId()
  const advancedId = useId()
  const [device, setDevice] = useState(() => bannerDeviceForWidth(document.documentElement.clientWidth))
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [drafts, setDrafts] = useState<Record<BannerDevice, BannerDraft> | null>(null)
  const [row, setRow] = useState<Banner | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const draft = drafts?.[device]
  const dirtyDevices = drafts ? devices.filter(item => {
    const current = drafts[item]
    const interval = activeInterval(current)
    return current.files.length > 0 || JSON.stringify(current.settings) !== JSON.stringify(bannerSettingsForDevice(row, item))
      || (interval !== null && interval !== String(current.settings.slide_interval_seconds))
  }) : []

  useEffect(() => {
    if (!storeId || !token) return
    const request = new AbortController()
    void supabaseRequest<Banner[]>(`/rest/v1/storefront_banners?store_id=eq.${encodeURIComponent(storeId)}&select=*`, { token, signal: request.signal }).then(rows => {
      if (request.signal.aborted) return
      const result = rows[0] ?? null
      setRow(result)
      setDrafts(createDrafts(result))
    }).catch(cause => {
      if (!request.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load banner')
    })
    return () => request.abort()
  }, [storeId, token])

  const updateDraft = (update: (current: BannerDraft) => BannerDraft) => {
    setDrafts(current => current && { ...current, [device]: update(current[device]) })
  }

  const updateSettings = (patch: Partial<BannerDeviceSettings>) => {
    updateDraft(current => ({ ...current, settings: { ...current.settings, ...patch } }))
  }

  const save = async () => {
    if (!storeId || !drafts || !token || busy) throw new Error('Settings are not ready.')
    const invalidDevice = dirtyDevices.find(item => {
      const interval = activeInterval(drafts[item])
      if (interval === null) return false
      const seconds = Number(interval)
      return !Number.isInteger(seconds) || seconds < bannerSlideInterval.min || seconds > bannerSlideInterval.max
    })
    if (invalidDevice) {
      const message = t('Image display time must be a whole number from {{min}} to {{max}} seconds.', bannerSlideInterval)
      setDevice(invalidDevice)
      setAdvancedOpen(true)
      setError(message)
      throw new Error(message)
    }

    setBusy(true)
    setError('')
    const uploaded: BannerImage[] = []
    const revision = row?.settings_revision ?? 0
    const changes: Partial<Banner> = { settings_revision: revision + 1 }
    let savingRecord = false
    try {
      for (const item of dirtyDevices) {
        const { settings, files } = drafts[item]
        const images = [...settings.images]
        for (const file of files) {
          const image = await uploadBannerImage(storeId, file, token)
          const stored: BannerImage = { url: image.publicUrl, path: image.path, type: file.type.startsWith('video/') ? 'video' : 'image' }
          uploaded.push(stored)
          images.push(stored)
        }
        changes[`${item}_settings`] = withLegacyBannerCopy({ ...settings, images })
      }

      savingRecord = true
      const [next] = row
        ? await supabaseRequest<Banner[]>(`/rest/v1/storefront_banners?store_id=eq.${encodeURIComponent(storeId)}&settings_revision=eq.${revision}`, {
          method: 'PATCH', token, headers: { Prefer: 'return=representation' }, body: JSON.stringify(changes),
        })
        : await supabaseRequest<Banner[]>('/rest/v1/storefront_banners?on_conflict=store_id', {
          method: 'POST', token, headers: { Prefer: 'resolution=ignore-duplicates,return=representation' },
          body: JSON.stringify({ store_id: storeId, ...changes }),
        })
      if (!next) {
        savingRecord = false
        throw new Error(t('Banner settings changed in another session. Reopen settings and try again.'))
      }

      const remainingPaths = mediaPaths(next)
      setRow(next)
      setDrafts(createDrafts(next))
      await Promise.allSettled([...mediaPaths(row)]
        .filter(path => !remainingPaths.has(path))
        .map(path => removeBannerImage(path, token)))
    } catch (cause) {
      // A lost response may mean the banner was saved. Keep files it might now reference.
      if (!savingRecord || (cause instanceof SupabaseError && cause.status >= 400 && cause.status < 500)) {
        await Promise.allSettled(uploaded.map(image => removeBannerImage(image.path, token)))
      }
      setError(cause instanceof Error ? cause.message : t('Could not save banner'))
      throw cause
    } finally { setBusy(false) }
  }

  useStorefrontSettingsSave('banner', {
    dirty: dirtyDevices.length > 0,
    save,
    discard: () => {
      setDrafts(createDrafts(row))
      setError('')
    },
  })

  const banner = draft?.settings
  return <section className="settings-card banner-settings" aria-labelledby={headingId}>
    <header className="banner-settings__header">
      <h3 id={headingId}>{t('Homepage banner')}</h3>
      {banner?.enabled && store && <button className="text-btn banner-settings__reset" type="button" disabled={busy} onClick={() => {
        setError('')
        updateDraft(current => ({
          ...current, intervalInput: null, settings: { ...current.settings, ...defaultBannerAdvancedSettings },
        }))
      }}>{t('Reset settings')}</button>}
    </header>
    {error && <p className="error" role="alert">{t(error)}</p>}
    {draft && banner && store && <>
      <fieldset className="banner-layout__devices" disabled={busy}>
        <legend className="sr-only">{t('Banner device')}</legend>
        <div className="banner-layout__segments" data-mode={device}>
          {devices.map(item => <label key={item}>
            <input type="radio" className="sr-only" name={deviceSwitchId} value={item} checked={device === item} onChange={() => setDevice(item)} />
            <span>{t(item === 'desktop' ? 'Desktop' : 'Mobile')}</span>
          </label>)}
        </div>
      </fieldset>
      <label className="switch-field banner-settings__visibility">
        <ToggleSwitch checked={banner.enabled} disabled={busy} onChange={event => updateSettings({ enabled: event.target.checked })} />
        {t('Show banner on homepage')}
      </label>
      {banner.enabled && <>
        <BannerPreview key={device} banner={banner} device={device} storeId={store.id} storeName={store.name} language={locale}
          files={draft.files} busy={busy} onChange={updateSettings} />
        <fieldset className="banner-layout__content banner-settings__content" data-device={device} disabled={busy}>
          <legend className="sr-only">{t(device === 'desktop' ? 'Desktop banner content' : 'Mobile banner content')}</legend>
          <div className="banner-layout__segments" data-mode={banner.content_mode}>
            {contentOptions.map(option => <label key={option.mode}>
              <input type="radio" className="sr-only" name={contentSwitchId} value={option.mode}
                checked={banner.content_mode === option.mode}
                onChange={() => updateSettings({ content_mode: option.mode })} />
              <span>{t(option.label)}</span>
            </label>)}
          </div>
        </fieldset>
        {banner.content_mode !== 'text' && <div className="banner-settings__image">
          <label className="product-photo-upload">
            <input className="sr-only" type="file" multiple accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" disabled={busy}
              aria-describedby={imageHintId} onChange={event => {
                const picked = Array.from(event.target.files ?? [])
                if (picked.length) updateDraft(current => ({ ...current, files: [...current.files, ...picked] }))
                event.target.value = ''
              }} />
            <span className="product-photo-upload__icon" aria-hidden="true">＋</span>
            <span className="product-photo-upload__copy">
              <strong>{t('Banner images and videos')}</strong>
              <small>{t('Images up to 5 MB · MP4, WebM or MOV up to 50 MB')}</small>
            </span>
            <span className="product-photo-upload__action" aria-hidden="true">{t('Choose files')}</span>
          </label>
          <p id={imageHintId} className="banner-settings__image-hint muted">{t('Without banner images, the banner shows new arrivals and products on sale.')}</p>
          {(banner.images.length > 0 || draft.files.length > 0) && <ol className="banner-settings__slides">
            {banner.images.map((image, index) => <li key={`${image.url}-${index}`}>
              {image.type === 'video' ? <video src={image.url} muted playsInline preload="metadata" /> : <img src={image.url} alt="" />}
              <button type="button" className="text-btn" disabled={busy}
                onClick={() => updateDraft(current => ({
                  ...current, settings: { ...current.settings, images: current.settings.images.filter((_, i) => i !== index) },
                }))}>{t('Remove')}</button>
            </li>)}
            {draft.files.map((file, index) => <li key={`${file.name}-${index}`}>
              <LocalImagePreview file={file} />
              <button type="button" className="text-btn" disabled={busy}
                onClick={() => updateDraft(current => ({ ...current, files: current.files.filter((_, i) => i !== index) }))}>{t('Remove')}</button>
            </li>)}
          </ol>}
        </div>}
        {banner.content_mode !== 'media' && <fieldset className="banner-settings__language" disabled={busy}>
          <legend>{t('Translations')}</legend>
          <ContentLanguageSelect choices={languages} value={locale} onChange={setSelectedLocale}
            translations={banner.translations} fields={textFields.map(field => field.key)} />
          {textFields.map(field => <label className="field" key={field.key}>
            <span>{t(field.label)}</span>
            <input lang={locale} maxLength={field.maxLength} placeholder={field.key === 'title' ? defaultBannerTitle : undefined}
              value={banner.translations[locale]?.[field.key] ?? ''} onChange={event => updateSettings({
                translations: { ...banner.translations, [locale]: { ...banner.translations[locale], [field.key]: event.target.value } },
              })} />
          </label>)}
        </fieldset>}

        <button type="button" className="banner-settings__advanced" aria-expanded={advancedOpen} aria-controls={advancedId}
          disabled={busy} onClick={() => setAdvancedOpen(open => !open)}>
          {t('Advanced banner settings')}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
        <div id={advancedId} hidden={!advancedOpen}>
          {advancedOpen && <BannerLayoutSettings banner={banner}
            busy={busy} intervalInput={draft.intervalInput}
            onIntervalInputChange={intervalInput => updateDraft(current => ({ ...current, intervalInput }))}
            onChange={updateSettings} />}
        </div>
      </>}
    </>}
  </section>
}
