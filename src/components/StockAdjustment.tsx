import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabaseRequest } from '../lib/supabase'
import { CrmSaveBar } from './CrmSaveBar'

type Movement = {
  id: number
  kind: string
  reason: string | null
  previous_quantity: number
  quantity: number
  author_id: string | null
  created_at: string
}

export function StockAdjustment({ variantId, token, reload, active, onActivate }: {
  variantId: string
  token: string
  reload: () => void
  active: boolean
  onActivate: () => void
}) {
  const { t, i18n } = useTranslation()
  const formId = useId()
  const requestId = useRef(crypto.randomUUID())
  const [kind, setKind] = useState('receipt')
  const [savedKind, setSavedKind] = useState('receipt')
  const [quantity, setQuantity] = useState('')
  const [reason, setReason] = useState('')
  const [open, setOpen] = useState(false)
  const [history, setHistory] = useState<Movement[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const dirty = kind !== savedKind || quantity !== '' || reason !== ''
  const resetFields = () => {
    setQuantity('')
    setReason('')
  }
  const loadHistory = async () => {
    setHistory(await supabaseRequest<Movement[]>(
      `/rest/v1/stock_movements?variant_id=eq.${encodeURIComponent(variantId)}&order=id.desc&limit=30`,
      { token },
    ))
  }
  return <details className="stock-adjustment" onToggle={event => {
    const expanded = (event.currentTarget as HTMLDetailsElement).open
    setOpen(expanded)
    if (expanded) onActivate()
  }}>
    <summary>{t('Stock operations')}</summary>
    <form id={formId} className="form" onFocus={onActivate} onChange={onActivate} onSubmit={async event => {
      event.preventDefault()
      if (busy) return
      setBusy(true)
      setMessage('')
      try {
        await supabaseRequest('/rest/v1/rpc/adjust_catalog_stock', {
          method: 'POST', token, body: JSON.stringify({
            p_variant: variantId, p_kind: kind, p_request: requestId.current,
            p_quantity: Number(quantity), p_reason: reason,
          }),
        })
        requestId.current = crypto.randomUUID()
        setSavedKind(kind)
        resetFields()
        setMessage(t('Stock updated'))
        reload()
        await loadHistory()
      } catch (cause) {
        setMessage(cause instanceof Error ? cause.message : t('Stock update failed'))
      } finally {
        setBusy(false)
      }
    }}>
      <label className="field">{t('Operation')}<select value={kind} disabled={busy} onChange={event => setKind(event.target.value)}>
        <option value="receipt">{t('Stock receipt')}</option>
        <option value="writeoff">{t('Stock write-off')}</option>
        <option value="correction">{t('Stock correction')}</option>
      </select></label>
      <label className="field">{t(kind === 'correction' ? 'New stock quantity' : 'Quantity')}<input required name="quantity" type="number" min={kind === 'correction' ? 0 : 1} step={1} value={quantity} disabled={busy} onChange={event => setQuantity(event.target.value)} /></label>
      <label className="field">{t('Reason')}<input required name="reason" maxLength={500} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} /></label>
    </form>
    <CrmSaveBar open={open && active && (dirty || busy)} form={formId} busy={busy} onCancel={() => {
      setKind(savedKind)
      resetFields()
      setMessage('')
    }} />
    <button type="button" className="text-btn" onClick={() => void loadHistory().catch(cause => setMessage(cause.message))}>{t('Stock history')}</button>
    <p role="status">{message}</p>
    {history && (history.length ? <ol>{history.map(row => <li key={row.id}>
      {new Date(row.created_at).toLocaleString(i18n.language)} · {row.previous_quantity} → {row.quantity}
      {row.reason && ` · ${row.reason}`}{row.author_id && ` · ${row.author_id}`}
    </li>)}</ol> : <p>{t('No stock movements yet')}</p>)}
  </details>
}
