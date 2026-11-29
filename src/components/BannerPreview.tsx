import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../lib/api'
import { bannerDeviceForWidth, bannerIcon, bannerSizeLimits, type BannerDevice, type BannerDeviceSettings, type BannerImage } from '../lib/banner'
import { StorefrontBanner } from './StorefrontBanner'

const viewports = { desktop: 1280, mobile: 390 }
const { minWidth, maxWidth, minHeight, maxHeight } = bannerSizeLimits

function readWindowSize() {
  return { width: document.documentElement.clientWidth, viewport: window.innerWidth }
}

function bounded(value: number, min: number, max: number) {
  return Math.round(Math.max(min, Math.min(max, value)))
}

export function BannerPreview({ banner, device, storeId, storeName, files, busy, onHeightChange, onChange }: {
  banner: BannerDeviceSettings
  device: BannerDevice
  storeId: string
  storeName: string
  files: File[]
  busy: boolean
  onHeightChange: (height: number) => void
  onChange: (layout: Partial<BannerDeviceSettings>) => void
}) {
  const { t, i18n } = useTranslation()
  const [windowSize, setWindowSize] = useState(readWindowSize)
  const currentDevice = bannerDeviceForWidth(windowSize.width)
  const [slide, setSlide] = useState(0)
  const [localSlides, setLocalSlides] = useState<BannerImage[]>([])
  const [fallbackSlides, setFallbackSlides] = useState<BannerImage[]>([])
  const [metrics, setMetrics] = useState({ scale: 0, height: 0 })
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const hero = useRef<HTMLElement>(null)
  const drag = useRef<AbortController | null>(null)
  const viewportWidth = device === currentDevice ? windowSize.width : viewports[device]
  const typographyWidth = device === currentDevice ? windowSize.viewport : viewportWidth
  const showMedia = banner.content_mode !== 'text'
  const { images } = banner
  const needsFallback = showMedia && images.length === 0 && files.length === 0
  const slides = showMedia ? (needsFallback ? fallbackSlides : [...images, ...localSlides]) : []
  const media = slides.length ? slides[slide % slides.length] : undefined

  useEffect(() => () => drag.current?.abort(), [busy])

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      const next = readWindowSize()
      setWindowSize(previous => previous.width === next.width && previous.viewport === next.viewport ? previous : next)
    })
    observer.observe(document.documentElement)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const previews: BannerImage[] = files.map(file => ({
      url: URL.createObjectURL(file), path: '', type: file.type.startsWith('video/') ? 'video' : 'image',
    }))
    setLocalSlides(previews)
    return () => previews.forEach(preview => URL.revokeObjectURL(preview.url))
  }, [files])

  useEffect(() => {
    if (!needsFallback) return
    const request = new AbortController()
    void api.getCatalogMetadata(storeId, request.signal).then(metadata => {
      if (!request.signal.aborted) setFallbackSlides(metadata.bannerProducts.map(product => ({ url: product.url, path: '' })))
    }).catch(() => { /* Use the store mark when the catalogue is unavailable. */ })
    return () => request.abort()
  }, [storeId, needsFallback])

  useLayoutEffect(() => {
    const frameElement = frame.current
    const canvasElement = canvas.current
    const bannerElement = hero.current
    if (!frameElement || !canvasElement || !bannerElement) return
    const measure = () => {
      const scale = frameElement.clientWidth / viewportWidth
      const height = canvasElement.offsetHeight * scale
      if (!scale) return
      onHeightChange(bannerElement.offsetHeight)
      setMetrics(current => current.scale === scale && current.height === height ? current : { scale, height })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(frameElement)
    observer.observe(canvasElement)
    observer.observe(bannerElement)
    measure()
    return () => observer.disconnect()
  }, [viewportWidth, onHeightChange])

  const startResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const element = hero.current
    const available = element?.parentElement?.clientWidth
    if (event.button !== 0 || !element || !available || !metrics.scale) return
    const width = banner.width_percent ?? 100
    const height = banner.height_px ?? element.offsetHeight
    event.preventDefault()
    const { clientX, clientY, pointerId } = event
    const { scale } = metrics
    drag.current?.abort()
    const request = new AbortController()
    drag.current = request
    const options = { signal: request.signal }
    window.addEventListener('pointermove', move => {
      if (move.pointerId !== pointerId) return
      const widthChange = (move.clientX - clientX) * 200 / (available * scale)
      const heightChange = (move.clientY - clientY) / scale
      onChange({
        width_percent: bounded(width + widthChange, minWidth, maxWidth),
        height_px: bounded(height + heightChange, minHeight, maxHeight),
      })
    }, options)
    const stop = (end: PointerEvent) => {
      if (end.pointerId === pointerId) request.abort()
    }
    window.addEventListener('pointerup', stop, options)
    window.addEventListener('pointercancel', stop, options)
    window.addEventListener('blur', () => request.abort(), options)
  }

  return <div className="banner-settings__preview">
    <div className="banner-layout__frame" ref={frame} style={{ maxWidth: viewportWidth, height: metrics.height || 240 }}>
      <div className="banner-layout__canvas" ref={canvas} style={{
        width: viewportWidth, transform: `scale(${metrics.scale || 1})`,
        '--preview-scale': Math.max(metrics.scale, .1), '--banner-viewport': `${typographyWidth}px`,
      } as CSSProperties}>
        <div className="banner-layout__topbar">{storeName}</div>
        <div className="banner-layout__main">
          <StorefrontBanner banner={banner} device={device} storeName={storeName} language={i18n.resolvedLanguage === 'en' ? 'en' : 'uk'} headerRef={hero}>
            {showMedia && <div className={`storefront-hero__image${media ? '' : ' storefront-hero__image--site-icon'}`}>
              {media?.type === 'video'
                ? <video src={media.url} muted playsInline preload="metadata" />
                : <img src={media?.url ?? bannerIcon} alt="" />}
            </div>}
            <button type="button" className="banner-layout__handle" aria-label={t('Resize banner')}
              disabled={busy} onPointerDown={startResize}
              onKeyDown={event => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                  event.preventDefault()
                  const width = banner.width_percent ?? 100
                  onChange({ width_percent: bounded(width + (event.key === 'ArrowLeft' ? -1 : 1), minWidth, maxWidth) })
                }
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault()
                  const height = banner.height_px ?? hero.current?.offsetHeight ?? minHeight
                  onChange({ height_px: bounded(height + (event.key === 'ArrowUp' ? -10 : 10), minHeight, maxHeight) })
                }
              }}>
              <span aria-hidden="true">↘</span>
            </button>
          </StorefrontBanner>
        </div>
      </div>
    </div>

    {slides.length > 1 && <div className="banner-layout__slides">
      <button type="button" className="text-btn" disabled={busy} aria-label={t('Previous slide')} onClick={() => setSlide((slide % slides.length + slides.length - 1) % slides.length)}>‹</button>
      <span>{slide % slides.length + 1} / {slides.length}</span>
      <button type="button" className="text-btn" disabled={busy} aria-label={t('Next slide')} onClick={() => setSlide((slide + 1) % slides.length)}>›</button>
    </div>}
  </div>
}
