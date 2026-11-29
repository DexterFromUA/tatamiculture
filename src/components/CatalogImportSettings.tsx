import { useStorefrontSettingsSave } from './StorefrontSettingsSave'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { useStore } from '../context/StoreContext'
import { getCatalogImportSettings, saveCatalogImportSettings, type CatalogImportSettings as Settings } from '../lib/catalogImportSettings'
import { ToggleSwitch } from './ToggleSwitch'

type Draft = Omit<Settings, 'cost_discount_percent'> & { cost_discount_percent: string }
const toDraft = (settings: Settings): Draft => ({ ...settings, cost_discount_percent: String(settings.cost_discount_percent) })

export function CatalogImportSettings() {
  const { t } = useTranslation()
  const { store } = useStore()
  const { token } = useAuth()
  const storeId = store?.id
  const [settings, setSettings] = useState<Settings | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!storeId || !token) return
    const request = new AbortController()
    void getCatalogImportSettings(storeId, token, request.signal).then(value => {
      if (request.signal.aborted) return
      setSettings(value)
      setDraft(toDraft(value))
    }).catch(() => {
      if (!request.signal.aborted) setError('Could not load catalogue settings.')
    })
    return () => request.abort()
  }, [storeId, token])

  const save = async () => {
    if (!storeId || !token || !settings || !draft || busy) throw new Error('Settings are not ready.')
    const next = {
      ...draft,
      cost_discount_percent: draft.auto_fill_cost ? Number(draft.cost_discount_percent) : settings.cost_discount_percent,
    }
    setBusy(true)
    setError('')
    try {
      await saveCatalogImportSettings(storeId, token, next)
      setSettings(next)
      setDraft(toDraft(next))
    } catch {
      setError('Could not save catalogue settings.')
      throw new Error('Could not save catalogue settings.')
    } finally {
      setBusy(false)
    }
  }

  useStorefrontSettingsSave('CatalogImportSettings.tsx', {
    dirty: !!settings && !!draft && (
      draft.default_allow_out_of_stock !== settings.default_allow_out_of_stock
      || draft.default_is_preorder !== settings.default_is_preorder
      || draft.auto_fill_cost !== settings.auto_fill_cost
      || (draft.auto_fill_cost && draft.cost_discount_percent !== String(settings.cost_discount_percent))
    ),
    save,
    discard: () => {
      if (!settings) return
      setDraft(toDraft(settings))
      setError('')
    },
  })

  return <section className="settings-card">
    <header className="banner-settings__header"><h3>{t('Catalogue settings')}</h3></header>
    {error && <p className="error" role="alert">{t(error)}</p>}
    {draft && <form onSubmit={event => event.preventDefault()}>
      <fieldset className="catalog-settings__group" disabled={busy}>
        <legend>{t('Defaults for new sizes')}</legend>
        <label className="field switch-field">
          <ToggleSwitch checked={draft.default_allow_out_of_stock}
            onChange={event => setDraft({ ...draft, default_allow_out_of_stock: event.target.checked })} />
          {t('Allow purchase when out of stock')}
        </label>
        <label className="field switch-field">
          <ToggleSwitch checked={draft.default_is_preorder}
            onChange={event => setDraft({ ...draft, default_is_preorder: event.target.checked })} />
          {t('Pre-order')}
        </label>
      </fieldset>
      <fieldset className="catalog-settings__group" disabled={busy}>
        <legend>{t('Cost on import')}</legend>
        <label className="field switch-field">
          <ToggleSwitch checked={draft.auto_fill_cost}
            onChange={event => setDraft({ ...draft, auto_fill_cost: event.target.checked })} />
          {t('Fill in the cost automatically')}
        </label>
        <label className="field">
          <span>{t('Discount from supplier price, %')}</span>
          <input type="number" min="0" max="100" step="0.01" required value={draft.cost_discount_percent}
            disabled={!draft.auto_fill_cost}
            onChange={event => setDraft({ ...draft, cost_discount_percent: event.target.value })} />
        </label>
      </fieldset>
    </form>}
  </section>
}
