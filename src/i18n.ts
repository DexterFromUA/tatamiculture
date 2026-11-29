import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import english from './locales/en.json'

i18n.on('languageChanged', (language) => {
  if (typeof document !== 'undefined') document.documentElement.lang = language
})

void i18n
  .use(initReactI18next)
  .init({
    resources: { en: { translation: english.translations } },
    lng: 'en',
    fallbackLng: 'en',
    load: 'currentOnly',
    lowerCaseLng: true,
    keySeparator: false,
    nsSeparator: false,
    returnNull: false,
    returnEmptyString: false,
    interpolation: { escapeValue: false },
  })

export default i18n
