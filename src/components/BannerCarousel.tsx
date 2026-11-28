import { useEffect, useRef, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import type { BannerImage } from '../lib/banner'

export function BannerCarousel({ images, imageRef, ready, hideFirstImage, autoplay, intervalSeconds }: {
  images: BannerImage[]
  imageRef: Ref<HTMLImageElement>
  ready: boolean
  hideFirstImage: boolean
  autoplay: boolean
  intervalSeconds: number
}) {
  const { t } = useTranslation()
  const [position, setPosition] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const videoRef = useRef<HTMLVideoElement>(null)
  const total = images.length
  const current = position % total
  const slide = images[current]
  const isVideo = slide.type === 'video'
  const advancing = autoplay && !paused && total > 1

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (paused || !ready) {
      video.pause()
      return
    }
    let active = true
    void video.play().catch(() => { if (active && advancing) setPosition((current + 1) % total) })
    return () => { active = false }
  }, [current, paused, ready, total, advancing])

  useEffect(() => {
    if (!ready || !advancing || isVideo) return
    const timer = window.setTimeout(() => setPosition((current + 1) % total), intervalSeconds * 1000)
    return () => window.clearTimeout(timer)
  }, [current, isVideo, intervalSeconds, advancing, ready, total])

  const move = (step: number) => {
    if (autoplay) setPaused(true)
    setPosition((current + step + total) % total)
  }

  return <div className="storefront-hero__image">
    <div key={current} className="banner-carousel__slide">
    {isVideo ? <video ref={videoRef} key={slide.url} src={slide.url} muted playsInline loop={total === 1 || !autoplay}
      onError={() => { if (advancing) setPosition((current + 1) % total) }}
      onEnded={() => { if (advancing) setPosition((current + 1) % total) }} />
      : slide.productId ? <Link className="banner-carousel__product" to={`/product/${slide.productId}`} aria-label={slide.productName}>
      <img ref={imageRef} src={slide.url} alt="" hidden={hideFirstImage && current === 0} fetchPriority={current === 0 ? 'high' : 'auto'} />
      <span className="banner-carousel__product-name">{slide.productName} ↗</span>
    </Link> : <img ref={imageRef} src={slide.url} alt="" hidden={hideFirstImage && current === 0} fetchPriority={current === 0 ? 'high' : 'auto'} />}
    </div>
    {total > 1 && <div className="banner-carousel__controls" role="group" aria-label={t('Banner images')}>
      {autoplay && <button type="button" onClick={() => setPaused(!paused)} aria-label={t(paused ? 'Play slideshow' : 'Pause slideshow')}>
        <span aria-hidden="true">{paused ? '▶' : 'Ⅱ'}</span>
      </button>}
      <button type="button" onClick={() => move(-1)} aria-label={t('Previous slide')}>‹</button>
      <span className="banner-carousel__position" aria-label={t('Slide {{current}} of {{total}}', { current: current + 1, total })}>{current + 1} / {total}</span>
      <button type="button" onClick={() => move(1)} aria-label={t('Next slide')}>›</button>
    </div>}
  </div>
}
