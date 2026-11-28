import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { useStore } from '../context/StoreContext'
import { getPaymentSettings, paymentMethods, savePaymentSettings, setPaymentTestMode, type PaymentMethodSettings } from '../lib/paymentMethods'
import { SettingsSectionHeading } from './SettingsSectionHeading'
import { ToggleSwitch } from './ToggleSwitch'
import { CrmSaveBar } from './CrmSaveBar'

export function PaymentSettings({ heading }: { heading: { number: string; title: string } }) {
  const { t } = useTranslation()
  const { token } = useAuth()
  const { store } = useStore()
  const storeId = store?.id
  const [draft, setDraft] = useState<PaymentMethodSettings | null>(null)
  const [saved, setSaved] = useState<PaymentMethodSettings | null>(null)
  const [testMode, setTestMode] = useState<boolean | null>(null)
  const [modeBusy, setModeBusy] = useState(false)
  const [modeError, setModeError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!storeId) return
    let cancelled = false
    void getPaymentSettings(storeId).then(({ payment_test_mode, ...methods }) => {
      if (!cancelled) {
        setDraft(methods)
        setSaved(methods)
        setTestMode(payment_test_mode)
      }
    }).catch(() => { if (!cancelled) setError('Could not load payment methods.') })
    return () => { cancelled = true }
  }, [storeId, attempt])

  const dirty = draft && saved && paymentMethods.some(({ field }) => draft[field] !== saved[field])
  const save = async () => {
    if (!storeId || !token || !draft || !dirty || busy || modeBusy) return
    setBusy(true)
    setError('')
    setConfirmed(false)
    try {
      await savePaymentSettings(storeId, draft, token)
      setSaved(draft)
      setConfirmed(true)
    } catch {
      setError('Could not save payment methods.')
    } finally {
      setBusy(false)
    }
  }

  const changeMode = async (liveMode: boolean) => {
    if (!storeId || !token || !saved || busy || modeBusy) return
    const nextTestMode = !liveMode
    setModeError('')
    setModeBusy(true)
    setTestMode(nextTestMode)
    try {
      await setPaymentTestMode(storeId, nextTestMode, token)
    } catch (cause) {
      setTestMode(testMode)
      setModeError(cause instanceof Error ? cause.message : 'Could not save payment mode.')
    } finally {
      setModeBusy(false)
    }
  }

  return <>
    <SettingsSectionHeading {...heading} action={saved && (
      <div className="settings-workspace__heading-actions">
        {confirmed && <p className="success" role="status">{t('Saved')}</p>}
        <label className="switch-field">
          <ToggleSwitch aria-label={t('Live mode')} checked={testMode === false}
            disabled={busy || modeBusy || !token} onChange={event => void changeMode(event.target.checked)} />
          {t(testMode === null ? 'Provider defaults' : testMode ? 'Test mode' : 'Live mode')}
        </label>
      </div>
    )} />
    <section className="settings-card payment-settings">
      <header className="banner-settings__header">
        <h3>{t('Payment methods')}</h3>
        <p className="muted">{t('Choose which payment methods customers can use at checkout.')}</p>
      </header>
      {modeError && <p className="error" role="alert">{t(modeError)}</p>}
      {error && <p className="error" role="alert">{t(error)}</p>}
      {!draft && (error
        ? <button type="button" className="text-btn" onClick={() => { setError(''); setAttempt(value => value + 1) }}>{t('Try again')}</button>
        : <p className="muted" role="status">{t('Loading…')}</p>)}
      {draft && <>
        <div className="payment-settings__list">
          {paymentMethods.map(({ field, name, description, configured }) => <label key={field} className="payment-settings__row">
            <span><strong>{t(name)}</strong><small className="muted">{t(configured ? description : 'Integration is disabled in this deployment.')}</small></span>
            <ToggleSwitch aria-label={t(name)} checked={draft[field]} disabled={busy || modeBusy} onChange={event => {
              setDraft({ ...draft, [field]: event.target.checked })
              setConfirmed(false)
            }} />
          </label>)}
        </div>
        {!paymentMethods.some(({ field, configured }) => configured && draft[field]) && <p className="muted">{t('With no payment methods available, customers cannot place orders.')}</p>}
      </>}
    </section>
    <CrmSaveBar open={!!dirty || busy} busy={busy} disabled={modeBusy || !token} onSave={() => void save()} onCancel={() => {
      setDraft(saved)
      setError('')
      setConfirmed(false)
    }} />
  </>
}
