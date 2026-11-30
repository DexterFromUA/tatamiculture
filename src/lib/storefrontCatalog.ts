import type { CatalogCategory, Product, ProductText } from '../types'

export const newArrivalsCategory = '__new_arrivals__'
export const discountedCategory = '__discounted__'
export const storefrontTitle = 'MANTO — одяг та екіпірування для джиу-джитсу'
const defaultSort = 'recently-updated'
const catalogId = '[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
export const catalogCategoryRoute = new RegExp(`^/category/(${catalogId})(?:/(${catalogId}))?/?$`, 'i')

export function catalogCategoryPath(category: string, subcategory?: string) {
  return `/category/${category}${subcategory ? `/${subcategory}` : ''}`
}

export type CatalogFilters = {
  category: string
  subcategory: string
  search: string
  size: string
  sort: string
  inStock: boolean
}

export function readCatalogFilters(pathname: string, search: string): CatalogFilters {
  const [, parent, child] = pathname.match(catalogCategoryRoute) ?? []
  const params = new URLSearchParams(search)
  const collection = params.get('collection')
  const sort = params.get('sort')
  return {
    category: parent?.toLowerCase() ?? (collection === 'new' ? newArrivalsCategory : collection === 'sale' ? discountedCategory : ''),
    subcategory: child?.toLowerCase() ?? '',
    search: params.get('q') ?? '',
    size: params.get('size') ?? '',
    sort: sort === 'price-low' || sort === 'price-high' ? sort : defaultSort,
    inStock: params.get('inStock') === '1',
  }
}

export function catalogFilterLocation(filters: CatalogFilters, search = '', hash = '') {
  const { category, subcategory, size, sort, inStock } = filters
  const collection = category === newArrivalsCategory ? 'new' : category === discountedCategory ? 'sale' : ''
  const params = new URLSearchParams(search)
  const values = { collection, q: filters.search, size, sort: sort === defaultSort ? '' : sort, inStock: inStock ? '1' : '' }
  for (const [name, value] of Object.entries(values)) {
    if (value) params.set(name, value)
    else params.delete(name)
  }
  const pathname = category && !collection ? catalogCategoryPath(category, subcategory) : '/'
  const query = params.toString()
  return { pathname, search: query ? `?${query}` : '', hash }
}

export type CatalogCursor = { price: number; updatedAt: string; id: string }
export type CatalogPage = { rows: Product[]; total: number; next_cursor: CatalogCursor | null }
export type CatalogMetadata = {
  categories: CatalogCategory[]
  sizes: string[]
  hasNewArrivals: boolean
  hasDiscountedProducts: boolean
  bannerProducts: (Pick<ProductText, 'name' | 'name_uk' | 'name_en' | 'translations'> & { id: string; url: string })[]
}
