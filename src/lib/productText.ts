import type { Product, ProductText } from '../types'
import { contentLanguage } from './storefrontLanguage'

export const maxSizeGuideImages = 3

export function getSizeGuideImageUrls(primary: unknown, additional: unknown): string[] {
  return [primary, ...(Array.isArray(additional) ? additional : [])]
    .filter((url): url is string => typeof url === 'string' && url.trim().length > 0)
    .slice(0, maxSizeGuideImages)
}

export function productInformation(product: Product, language?: string) {
  const useEnglish = contentLanguage(language) === 'en'
  const localized = (uk?: string, en?: string) => {
    const preferred = useEnglish ? en : uk
    const alternate = useEnglish ? uk : en
    return preferred?.trim() ? preferred : alternate ?? ''
  }
  return {
    sizeGuide: localized(product.sizeGuide, product.sizeGuideEn),
    composition: localized(product.composition, product.compositionEn),
    careInstructions: localized(product.careInstructions, product.careInstructionsEn),
  }
}

export function productName(product: Pick<ProductText, 'name' | 'name_uk' | 'name_en'>, language?: string) {
  const uk = product.name_uk?.trim()
  const en = product.name_en?.trim()
  return (contentLanguage(language) === 'en' ? en || uk : uk || en) || product.name
}

export function productDescription(product: ProductText, language?: string) {
  const useEnglish = contentLanguage(language) === 'en'
  const preferred = useEnglish ? product.description_en : product.description_uk
  const alternate = useEnglish ? product.description_uk : product.description_en
  // Keep Markdown whitespace in the selected description.
  if (preferred?.trim()) return preferred
  if (alternate?.trim()) return alternate
  return product.description
}
