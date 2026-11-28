import { Link } from 'react-router-dom'
import { memo, useState, type ReactNode } from 'react'
import Markdown from 'react-markdown'
import remarkBreaks from 'remark-breaks'
import { optionPrice, formatPrice } from '../lib/format'
import { isSoldOut } from '../lib/catalogAvailability'
import { productCategoryLabel } from '../lib/categories'
import { productDescription, productName } from '../lib/productText'
import type { Product, Store } from '../types'
import { useTranslation } from 'react-i18next'

function ProductFeedGallery({ images, to, name, badges }: { images: string[]; to: string; name: string; badges: ReactNode }) {
  const { t } = useTranslation()
  const [visibleImage, setVisibleImage] = useState(0)
  const hasMultipleImages = images.length > 1

  return <div className="product-card__image product-feed-card__media">
    <div className="product-feed-card__track"
      role={hasMultipleImages ? 'group' : undefined}
      aria-label={hasMultipleImages ? t('Product images') : undefined}
      tabIndex={hasMultipleImages ? 0 : undefined}
      onScroll={hasMultipleImages ? event => {
        const { scrollLeft, clientWidth } = event.currentTarget
        if (clientWidth) setVisibleImage(Math.max(0, Math.min(images.length - 1, Math.round(scrollLeft / clientWidth))))
      } : undefined}
      onKeyDown={hasMultipleImages ? event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
        event.preventDefault()
        event.currentTarget.scrollBy({ left: event.currentTarget.clientWidth * (event.key === 'ArrowLeft' ? -1 : 1) })
      } : undefined}>
      {images.map((image, index) => <Link to={to} className="product-feed-card__photo" data-catalog-product-link
        tabIndex={-1} aria-label={name} key={`${index}:${image}`}>
        <img src={image} alt="" loading="lazy" decoding="async" draggable={false} />
      </Link>)}
    </div>
    {badges}
    {hasMultipleImages && <div className="product-feed-card__dots" aria-hidden="true">
      {images.map((image, index) => <span key={`${index}:${image}`} className={index === visibleImage ? 'active' : undefined} />)}
    </div>}
  </div>
}

export const ProductCard = memo(function ProductCard({ product, store, scrollToTop = false, feed = false }: {
  product: Product; store: Store; scrollToTop?: boolean; feed?: boolean
}) {
  const { t, i18n } = useTranslation()
  const prices = product.productOptions.map(optionPrice)
  const min = Math.min(...prices)
  const max = Math.max(...prices)
  const priceLabel = min === max ? formatPrice(min, store.currency) : t('From {{price}}', { price: formatPrice(min, store.currency) })
  const discountedOptions = product.productOptions.filter(option => option.isDiscount)
  const maxDiscount = Math.max(0, ...discountedOptions.map(option => option.discountPercent))
  const onSale = discountedOptions.length > 0
  const varyingDiscounts = product.productOptions.some(option => !option.isDiscount || option.discountPercent !== maxDiscount)
  const discountLabel = maxDiscount > 0
    ? t(varyingDiscounts ? 'Up to −{{percent}}%' : 'Sale −{{percent}}%', { percent: maxDiscount.toLocaleString(i18n.resolvedLanguage) })
    : t('Sale')
  const image = product.imgUrls[0]
  const name = productName(product, i18n.resolvedLanguage)
  const to = `/product/${product.id}`
  const soldOut = isSoldOut(product.productOptions)
  const badges = (soldOut || product.isNew || onSale) && (
    <div className="product-card__badges">
      {soldOut && <span className="badge badge--sold-out">{t('Sold out')}</span>}
      {product.isNew && <span className="badge badge--new">{t('New arrival')}</span>}
      {onSale && <span className="badge badge--sale">{discountLabel}</span>}
    </div>
  )

  if (feed) {
    const images = product.imgUrls.filter(Boolean)
    const description = productDescription(product, i18n.resolvedLanguage)
    return <article className="product-feed-card" data-catalog-card>
      {images.length > 0 && <ProductFeedGallery images={images} to={to} name={name} badges={badges} />}
      <div className="product-feed-card__info">
        {images.length === 0 && badges}
        <div className="product-feed-card__heading">
          <h3><Link to={to} data-catalog-product-link>{name}</Link></h3>
          <p>{priceLabel}</p>
        </div>
        {description.trim() && <div className="product-description product-feed-card__description">
          <Markdown skipHtml remarkPlugins={[remarkBreaks]}>{description}</Markdown>
        </div>}
      </div>
    </article>
  }

  return (
    <Link to={to} className="product-card" data-catalog-product-link data-catalog-card onClick={event => {
      if (scrollToTop && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) window.scrollTo(0, 0)
    }}>
      {image && <div className="product-card__image">
        <img src={image} alt="" loading="lazy" decoding="async" />
        {badges}
      </div>}
      {!image && badges}
      <div className="product-card__meta">
        <p className="muted">{productCategoryLabel(product, i18n.resolvedLanguage) ?? t('Uncategorized')}</p>
        <h3>{name}</h3>
        <p>{priceLabel}</p>
      </div>
    </Link>
  )
})
