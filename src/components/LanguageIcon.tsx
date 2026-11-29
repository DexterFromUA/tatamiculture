import { isLanguageImage } from '../lib/storefrontLanguage'

export function LanguageIcon({ icon }: { icon: string }) {
  if (!icon) return null
  return isLanguageImage(icon)
    ? <img className="language-icon" src={icon} alt="" />
    : <span className="language-icon" aria-hidden="true">{icon}</span>
}
