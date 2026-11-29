import type { Product, ProductText } from '../types'
import { localizedText } from './contentTranslations'

export const productCopyFields = ['name', 'description', 'sizeGuide', 'composition', 'careInstructions'] as const

type ProductNames = Pick<ProductText, 'name' | 'name_uk' | 'name_en' | 'translations'>

export function productNames(product: ProductNames) {
  return [...Object.values(product.translations ?? {}).map(copy => copy.name ?? ''),
    product.name, product.name_en ?? '', product.name_uk ?? ''].filter(name => name.trim())
}

export const maxSizeGuideImages = 3

export function getSizeGuideImageUrls(primary: unknown, additional: unknown): string[] {
  return [primary, ...(Array.isArray(additional) ? additional : [])]
    .filter((url): url is string => typeof url === 'string' && url.trim().length > 0)
    .slice(0, maxSizeGuideImages)
}

export function productInformation(product: Product, language?: string) {
  const translations = product.translations ?? {
    en: { sizeGuide: product.sizeGuideEn, composition: product.compositionEn, careInstructions: product.careInstructionsEn },
    uk: { sizeGuide: product.sizeGuide, composition: product.composition, careInstructions: product.careInstructions },
  }
  return {
    sizeGuide: localizedText(translations, 'sizeGuide', language),
    composition: localizedText(translations, 'composition', language),
    careInstructions: localizedText(translations, 'careInstructions', language),
  }
}

export function productName(product: ProductNames, language?: string) {
  const translations = product.translations ?? {
    en: { name: product.name_en ?? '' },
    uk: { name: product.name_uk ?? '' },
  }
  return localizedText(translations, 'name', language, product.name).trim()
}

export function productDescription(product: ProductText, language?: string) {
  const translations = product.translations ?? {
    en: { description: product.description_en ?? '' },
    uk: { description: product.description_uk ?? '' },
  }
  return localizedText(translations, 'description', language, product.description)
}
