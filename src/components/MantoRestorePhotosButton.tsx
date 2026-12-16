import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '../context/ToastContext'
import { restoreMantoPhotos, type MantoSourceLink } from '../lib/mantoImport'

export function MantoRestorePhotosButton({ storeId, productId, token, source, gallery, guide, disabled, onRestored }: {
  storeId: string
  productId: string
  token: string
  source: MantoSourceLink
  gallery: boolean
  guide: boolean
  disabled: boolean
  onRestored: () => void
}) {
  const { t } = useTranslation()
  const { addToast } = useToast()
  const pending = useRef<AbortController | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => () => pending.current?.abort(), [])

  const restore = async () => {
    if (pending.current || disabled) return
    const request = new AbortController()
    pending.current = request
    setBusy(true)
    try {
      const result = await restoreMantoPhotos(storeId, productId, token, source, { gallery, guide }, request.signal)
      const { photos, size_guide_restored } = result
      onRestored()
      if (photos) addToast(t('Manto photos restored: {{count}}', { count: photos }))
      if (size_guide_restored) addToast(t('Manto size chart restored.'))
      if (result.size_guide_pending) addToast(t('Replace the unavailable size chart in the editor.'))
      if (result.galleryUnavailable) addToast(t('Some Manto images could not be downloaded.'))
      if (!photos && !size_guide_restored && !result.size_guide_pending && !result.galleryUnavailable) {
        addToast(t('Product photos are already up to date.'))
      }
    } catch (cause) {
      if (!request.signal.aborted) addToast(t(cause instanceof Error ? cause.message : 'Could not restore Manto photos.'))
    } finally {
      pending.current = null
      if (!request.signal.aborted) setBusy(false)
    }
  }

  return <button type="button" className="text-btn" disabled={disabled || busy} aria-busy={busy} onClick={() => void restore()}>
    {t(busy ? 'Restoring photos…' : gallery ? 'Restore Manto photos' : 'Restore Manto size chart')}
  </button>
}
