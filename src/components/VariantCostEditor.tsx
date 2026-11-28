import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CatalogCostInput } from './CatalogCostInput'
import { CrmSaveBar } from './CrmSaveBar'
import { costInputAmount, parseUnitCost, saveCatalogCosts, type CatalogCost, type CatalogExchangeRate, type CostCurrency } from '../lib/catalogCosts'

export function VariantCostEditor({ productId, variantId, cost, rates, token, onSaved, active, onActivate }: {
  productId: string
  variantId: string
  cost: CatalogCost | null
  rates: CatalogExchangeRate[]
  token: string
  onSaved: () => void
  active: boolean
  onActivate: () => void
}) {
  const { t } = useTranslation()
  const formId = useId()
  const [amount, setAmount] = useState(costInputAmount(cost))
  const [currency, setCurrency] = useState<CostCurrency>(cost?.currency ?? 'UAH')
  const [baseline, setBaseline] = useState({ amount, currency })
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const dirty = amount !== baseline.amount || currency !== baseline.currency
  return <form id={formId} className="inline-form" onFocus={onActivate} onClick={onActivate} onSubmit={async event => {
    event.preventDefault()
    if (busy || !dirty) return
    const minor = parseUnitCost(amount)
    if (minor === undefined) {
      setMessage(t('Enter a valid unit cost.'))
      return
    }
    setBusy(true)
    setMessage('')
    try {
      await saveCatalogCosts(token, productId, null, [{ variant_id: variantId, cost_amount: minor, currency }])
      setBaseline({ amount, currency })
      setMessage(t('Saved'))
      onSaved()
    } catch (cause) {
      setMessage(cause instanceof Error ? t(cause.message) : t('Action failed'))
    } finally {
      setBusy(false)
    }
  }}>
    <CatalogCostInput label={t('Unit cost')} amount={amount} currency={currency} rates={rates} disabled={busy}
      onChange={(nextAmount, nextCurrency) => { onActivate(); setAmount(nextAmount); setCurrency(nextCurrency); setMessage('') }} />
    <CrmSaveBar open={active && (dirty || busy)} form={formId} busy={busy} onCancel={() => {
      setAmount(baseline.amount)
      setCurrency(baseline.currency)
      setMessage('')
    }} />
    {message && <p role="status">{message}</p>}
  </form>
}
