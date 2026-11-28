import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { SettingsSectionHeading } from './SettingsSectionHeading'
import { CrmSaveBar } from './CrmSaveBar'

type SaveEntry = { dirty: boolean; save: () => Promise<void>; discard: () => void }
type SaveRegistry = { entries: Map<string, SaveEntry>; refresh: () => void }
const SaveContext = createContext<SaveRegistry | null>(null)

export function useStorefrontSettingsSave(name: string, entry: SaveEntry) {
  const registry = useContext(SaveContext)
  const latest = useRef(entry)
  latest.current = entry
  const { dirty } = entry
  useEffect(() => {
    if (!registry) return
    registry.entries.set(name, { dirty, save: () => latest.current.save(), discard: () => latest.current.discard() })
    registry.refresh()
    return () => {
      registry.entries.delete(name)
      registry.refresh()
    }
  }, [name, registry, dirty])
}

export function StorefrontSettingsSave({ heading, children, active = true }: {
  heading: { number: string; title: string }
  children: ReactNode
  active?: boolean
}) {
  const { t } = useTranslation()
  const { token } = useAuth()
  const [dirty, setDirty] = useState(false)
  const [registry] = useState<SaveRegistry>(() => {
    const entries = new Map<string, SaveEntry>()
    return { entries, refresh: () => setDirty([...entries.values()].some(entry => entry.dirty)) }
  })
  const container = useRef<HTMLDivElement>(null)
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [failed, setFailed] = useState(false)

  const saveAll = async () => {
    if (pending.current || !token) return
    for (const form of container.current?.querySelectorAll('form') ?? []) {
      if (!form.reportValidity()) return
    }
    pending.current = true
    setBusy(true)
    setSaved(false)
    setFailed(false)
    try {
      for (const entry of [...registry.entries.values()]) if (entry.dirty) await entry.save()
      setSaved(true)
    } catch {
      setFailed(true)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <SaveContext.Provider value={registry}>
    <SettingsSectionHeading {...heading} action={saved && !dirty && <p className="success" role="status">{t('Saved')}</p>} />
    <div ref={container} className="settings-workspace__storefront" inert={busy}>
      {children}
    </div>
    {failed && <p className="error" role="alert">{t('Some settings could not be saved. Check the messages above and try again.')}</p>}
    <CrmSaveBar open={active && (dirty || busy)} busy={busy} disabled={!token} onSave={() => void saveAll()} onCancel={() => {
      for (const entry of registry.entries.values()) if (entry.dirty) entry.discard()
      setSaved(false)
      setFailed(false)
    }} />
  </SaveContext.Provider>
}
