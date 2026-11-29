import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { englishLanguage, type LanguageChoice } from '../lib/storefrontLanguage'
import { LanguageIcon } from './LanguageIcon'

export function LanguageSwitch({ choices, selectLanguage }: {
  choices: LanguageChoice[]
  selectLanguage: (locale: string) => void
}) {
  const { i18n, t } = useTranslation()
  const details = useRef<HTMLDetailsElement>(null)
  const selected = choices.find(choice => choice.locale === i18n.language) ?? englishLanguage

  useEffect(() => {
    const closeOutside = (event: PointerEvent) => {
      const control = details.current
      if (control?.open && event.target instanceof Node && !control.contains(event.target)) control.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])

  return <details ref={details} className="nav__language language-picker" onKeyDown={event => {
    if (event.key !== 'Escape' || !event.currentTarget.open) return
    event.preventDefault()
    event.currentTarget.open = false
    event.currentTarget.querySelector('summary')?.focus()
  }}>
    <summary aria-label={`${t('Choose language')}. ${selected.name}`}>
      <LanguageIcon icon={selected.icon} />
      <span>{selected.locale === 'uk' ? 'UA' : selected.locale.toUpperCase()}</span>
    </summary>
    <ul>
      {choices.map(choice => <li key={choice.locale}>
        <button type="button" lang={choice.locale} aria-pressed={selected.locale === choice.locale} onClick={() => {
          if (details.current) {
            details.current.open = false
            details.current.querySelector('summary')?.focus()
          }
          selectLanguage(choice.locale)
        }}>
          <LanguageIcon icon={choice.icon} />{choice.name}
        </button>
      </li>)}
    </ul>
  </details>
}
