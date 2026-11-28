import { useTranslation } from 'react-i18next'

type SaveAction = { form: string; onSave?: never } | { form?: never; onSave: () => void }

export function CrmSaveBar({ open, busy = false, disabled = false, form, onSave, onCancel }: SaveAction & {
  open: boolean
  busy?: boolean
  disabled?: boolean
  onCancel: () => void
}) {
  const { t } = useTranslation()
  if (!open) return null
  return <div className="crm-save-bar" role="group" aria-label={t('Unsaved changes')}>
    <span className="crm-save-bar__status" role="status">{t(busy ? 'Saving…' : 'Unsaved changes')}</span>
    <div className="crm-save-bar__actions">
      <button type="button" className="btn btn--ghost" disabled={busy} onClick={onCancel}>{t('Cancel')}</button>
      <button type={form ? 'submit' : 'button'} form={form} className="btn" disabled={busy || disabled} onClick={onSave}>{t('Save')}</button>
    </div>
  </div>
}
