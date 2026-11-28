import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../lib/api'
import { bannerContentMode, bannerDeviceForWidth, bannerIcon, bannerOverlayTextColor, bannerSizeLimits, bannerSlideInterval, bannerTextBackgroundTransparency, bannerTextOutline, bannerTextOverlayBackground, bannerTextPosition, bannerTextShadow, bannerTextShare, type Banner, type BannerDevice, type BannerImage, type BannerLayout } from '../lib/banner'
import { StorefrontBanner } from './StorefrontBanner'
import { ToggleSwitch } from './ToggleSwitch'

const viewports = { desktop: 1280, mobile: 390 }
const { minWidth, maxWidth, minHeight, maxHeight } = bannerSizeLimits
const contentOptions = [
  { mode: 'text', label: 'Text only' },
  { mode: 'both', label: 'Text and media' },
  { mode: 'media', label: 'Media only' },
] as const
const deviceOptions = [
  { mode: 'desktop', label: 'Desktop' },
  { mode: 'mobile', label: 'Mobile' },
] as const
const textPositionOptions = [
  { axis: 'x', label: 'Horizontal text position' },
  { axis: 'y', label: 'Vertical text position' },
] as const

function readWindowSize() {
  return { width: document.documentElement.clientWidth, viewport: window.innerWidth }
}

function bounded(value: number, min: number, max: number) {
  return Math.round(Math.max(min, Math.min(max, value)))
}

export function BannerLayoutSettings({ banner, storeName, images, files, busy, intervalInput, onIntervalInputChange, onChange }: {
  banner: Banner
  storeName: string
  images: BannerImage[]
  files: File[]
  busy: boolean
  intervalInput: string | null
  onIntervalInputChange: (value: string | null) => void
  onChange: (layout: Partial<BannerLayout>) => void
}) {
  const { t, i18n } = useTranslation()
  const contentSwitchId = useId()
  const deviceSwitchId = useId()
  const [windowSize, setWindowSize] = useState(readWindowSize)
  const currentDevice = bannerDeviceForWidth(windowSize.width)
  const [device, setDevice] = useState<BannerDevice>(currentDevice)
  const [slide, setSlide] = useState(0)
  const [localSlides, setLocalSlides] = useState<BannerImage[]>([])
  const [fallbackSlides, setFallbackSlides] = useState<BannerImage[]>([])
  const [metrics, setMetrics] = useState({ scale: 0, height: 0, bannerHeight: 400 })
  const frame = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLDivElement>(null)
  const hero = useRef<HTMLElement>(null)
  const drag = useRef<AbortController | null>(null)
  const viewportWidth = device === currentDevice ? windowSize.width : viewports[device]
  const typographyWidth = device === currentDevice ? windowSize.viewport : viewportWidth
  const widthKey = `${device}_width_percent` as const
  const heightKey = `${device}_height_px` as const
  const ratioKey = `${device}_text_percent` as const
  const overlayKey = `${device}_text_overlay` as const
  const width = banner[widthKey] ?? 100
  const height = banner[heightKey] ?? metrics.bannerHeight
  const textShare = banner[ratioKey] ?? bannerTextShare.default
  const contentMode = bannerContentMode(banner, device)
  const textOverlay = contentMode === 'both' && banner[overlayKey] === true
  const showMedia = contentMode !== 'text'
  const textBackgroundColor = banner.text_overlay_background_color ?? bannerTextOverlayBackground.color
  const textBackgroundTransparency = bannerTextBackgroundTransparency(banner)
  const textOutlineColor = banner.text_overlay_outline_color ?? bannerTextOutline.color
  const textOutlineWidth = banner.text_overlay_outline_width ?? 0
  const textShadowBlur = banner.text_overlay_shadow_blur ?? 0
  const autoplay = banner.autoplay_slides !== false
  const interval = banner.slide_interval_seconds ?? bannerSlideInterval.default
  const needsFallback = showMedia && images.length === 0 && files.length === 0
  const slides = showMedia ? (needsFallback ? fallbackSlides : [...images, ...localSlides]) : []
  const media = slides.length ? slides[slide % slides.length] : undefined

  useEffect(() => () => drag.current?.abort(), [device, busy])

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
    void api.getCatalogMetadata(banner.store_id, request.signal).then(metadata => {
      if (!request.signal.aborted) setFallbackSlides(metadata.bannerProducts.map(product => ({ url: product.url, path: '' })))
    }).catch(() => { /* Use the store mark when the catalogue is unavailable. */ })
    return () => request.abort()
  }, [banner.store_id, needsFallback])

  useLayoutEffect(() => {
    const frameElement = frame.current
    const canvasElement = canvas.current
    const bannerElement = hero.current
    if (!frameElement || !canvasElement || !bannerElement) return
    const measure = () => {
      const scale = frameElement.clientWidth / viewportWidth
      const height = canvasElement.offsetHeight * scale
      const bannerHeight = bannerElement.offsetHeight
      setMetrics(current => current.scale === scale && current.height === height && current.bannerHeight === bannerHeight
        ? current : { scale, height, bannerHeight })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(frameElement)
    observer.observe(canvasElement)
    observer.observe(bannerElement)
    measure()
    return () => observer.disconnect()
  }, [viewportWidth, contentMode, textOverlay])

  const startResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const available = hero.current?.parentElement?.clientWidth
    if (event.button !== 0 || !available || !metrics.scale) return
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
        [widthKey]: bounded(width + widthChange, minWidth, maxWidth),
        [heightKey]: bounded(height + heightChange, minHeight, maxHeight),
      })
    }, options)
    const stop = (end: PointerEvent) => {
      if (end.pointerId === pointerId) request.abort()
    }
    window.addEventListener('pointerup', stop, options)
    window.addEventListener('pointercancel', stop, options)
    window.addEventListener('blur', () => request.abort(), options)
  }

  return <fieldset className="banner-layout" disabled={busy}>
    <fieldset className="banner-layout__devices">
      <legend className="sr-only">{t('Preview screen')}</legend>
      <div className="banner-layout__segments" data-mode={device}>
        {deviceOptions.map(option => <label key={option.mode}>
          <input type="radio" className="sr-only" name={deviceSwitchId} value={option.mode}
            checked={device === option.mode} onChange={() => setDevice(option.mode)} />
          <span>{t(option.label)}</span>
        </label>)}
      </div>
    </fieldset>

    <div className="banner-layout__appearance">
      <fieldset className="banner-layout__content" data-device={device}>
        <legend>{t(device === 'desktop' ? 'Desktop banner content' : 'Mobile banner content')}</legend>
        <div className="banner-layout__segments" data-mode={contentMode}>
          {contentOptions.map(option => <label key={option.mode}>
            <input type="radio" className="sr-only" name={contentSwitchId} value={option.mode}
              checked={contentMode === option.mode}
              onChange={() => onChange({ [`${device}_content_mode`]: option.mode })} />
            <span>{t(option.label)}</span>
          </label>)}
        </div>
      </fieldset>
      <div className="banner-layout__color">
        <label>
          {t('Banner background')}
          <input type="color" value={banner.background_color ?? '#f1f1f1'} onChange={event => onChange({ background_color: event.target.value })} />
        </label>
        {banner.background_color && <button className="text-btn" type="button" onClick={() => onChange({ background_color: null })}>{t('Reset color')}</button>}
      </div>
    </div>

    <div className="banner-layout__sizes">
      <label className="field">
        <span>{t('Banner width')} · {width}%</span>
        <input type="range" min={minWidth} max={maxWidth} value={width} onChange={event => onChange({ [widthKey]: event.target.valueAsNumber })} />
      </label>
      <label className="field">
        <span>{t('Banner height')} · {height} px</span>
        <input type="range" min={minHeight} max={maxHeight} value={bounded(height, minHeight, maxHeight)} onChange={event => onChange({ [heightKey]: event.target.valueAsNumber })} />
      </label>
      {contentMode === 'both' && !textOverlay && <label className="field">
        <span>{t('Text {{text}}% · Media {{media}}%', { text: textShare, media: 100 - textShare })}</span>
        <input type="range" min={bannerTextShare.min} max={bannerTextShare.max} value={textShare}
          onChange={event => onChange({ [ratioKey]: event.target.valueAsNumber })} />
      </label>}
      <button className="text-btn" type="button" disabled={banner[widthKey] == null && banner[heightKey] == null && (textOverlay || banner[ratioKey] == null)}
        onClick={() => onChange({ [widthKey]: null, [heightKey]: null, ...(!textOverlay && { [ratioKey]: null }) })}>{t('Reset size')}</button>
    </div>

    {contentMode === 'both' && <label className="switch-field banner-layout__text-overlay">
      <ToggleSwitch checked={textOverlay} onChange={event => onChange({ [overlayKey]: event.target.checked })} />
      {t('Text over media')}
    </label>}
    {textOverlay && <div className="banner-layout__sizes">
      {textPositionOptions.map(({ axis, label }) => {
        const key = `${device}_text_${axis}_percent` as const
        const value = banner[key] ?? bannerTextPosition.default
        return <label className="field" key={axis}>
          <span>{t(label)} · {value}%</span>
          <input type="range" min={bannerTextPosition.min} max={bannerTextPosition.max} value={value}
            onChange={event => onChange({ [key]: event.target.valueAsNumber })} />
        </label>
      })}
    </div>}
    {textOverlay && <>
      <div className="banner-layout__text-appearance">
        <div className="banner-layout__color">
          <label>
            {t('Text color')}
            <input type="color" value={bannerOverlayTextColor(banner)} onChange={event => onChange({ text_overlay_color: event.target.value })} />
          </label>
          {banner.text_overlay_color && <button className="text-btn" type="button" onClick={() => onChange({ text_overlay_color: null })}>{t('Reset color')}</button>}
        </div>
        <div className="banner-layout__color">
          <label>
            {t('Text background color')}
            <input type="color" value={textBackgroundColor} onChange={event => onChange({ text_overlay_background_color: event.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>{t('Text background transparency')} · {textBackgroundTransparency}%</span>
          <input type="range" min={0} max={100} value={textBackgroundTransparency}
            onChange={event => {
              const transparency = event.target.valueAsNumber
              onChange({ text_overlay_background_transparency: transparency, text_overlay_background_enabled: transparency < 100 })
            }} />
        </label>
      </div>
      <div className="banner-layout__text-appearance">
        <div className="banner-layout__color">
          <label>
            {t('Text outline color')}
            <input type="color" value={textOutlineColor} onChange={event => onChange({ text_overlay_outline_color: event.target.value })} />
          </label>
        </div>
        <label className="field">
          <span>{t('Text outline width')} · {textOutlineWidth} px</span>
          <input type="range" min={0} max={bannerTextOutline.maxWidth} step={0.5} value={textOutlineWidth}
            onChange={event => onChange({ text_overlay_outline_width: event.target.valueAsNumber })} />
        </label>
        <label className="field">
          <span>{t('Text shadow blur')} · {textShadowBlur} px</span>
          <input type="range" min={0} max={bannerTextShadow.maxBlur} value={textShadowBlur}
            onChange={event => onChange({ text_overlay_shadow_blur: event.target.valueAsNumber })} />
        </label>
      </div>
    </>}
    {showMedia && <label className="switch-field banner-layout__media-fit">
      <ToggleSwitch checked={banner.show_full_media !== false} onChange={event => onChange({ show_full_media: event.target.checked })} />
      {t('Show images and videos in full')}
    </label>}
    {showMedia && <div className="banner-layout__slideshow">
      <label className="switch-field">
        <ToggleSwitch checked={autoplay} onChange={event => {
          onIntervalInputChange(null)
          onChange({ autoplay_slides: event.target.checked })
        }} />
        {t('Automatically advance banner slides')}
      </label>
      {autoplay && <form onSubmit={event => event.preventDefault()}>
        <label className="field">
          <span>{t('Image display time (seconds)')}</span>
          <input type="number" inputMode="numeric" required min={bannerSlideInterval.min} max={bannerSlideInterval.max} step={1}
            value={intervalInput ?? interval}
            onChange={event => {
              const input = event.currentTarget
              onIntervalInputChange(input.value)
              if (input.validity.valid) onChange({ slide_interval_seconds: input.valueAsNumber })
            }} />
        </label>
      </form>}
    </div>}
    <div className="banner-layout__frame" ref={frame} style={{ maxWidth: viewportWidth, height: metrics.height || 240 }}>
      <div className="banner-layout__canvas" ref={canvas} style={{
        width: viewportWidth, transform: `scale(${metrics.scale || 1})`,
        '--preview-scale': Math.max(metrics.scale, .1), '--banner-viewport': `${typographyWidth}px`,
      } as CSSProperties}>
        <div className="banner-layout__topbar">{storeName}</div>
        <div className="banner-layout__main">
          <StorefrontBanner banner={banner} contentMode={contentMode} device={device} storeName={storeName} language={i18n.resolvedLanguage === 'en' ? 'en' : 'uk'} headerRef={hero}>
            {showMedia && <div className={`storefront-hero__image${media ? '' : ' storefront-hero__image--site-icon'}`}>
              {media?.type === 'video'
                ? <video src={media.url} muted playsInline preload="metadata" />
                : <img src={media?.url ?? bannerIcon} alt="" />}
            </div>}
            <button type="button" className="banner-layout__handle" aria-label={t('Resize banner')}
              onPointerDown={startResize}
              onKeyDown={event => {
                if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
                  event.preventDefault()
                  onChange({ [widthKey]: bounded(width + (event.key === 'ArrowLeft' ? -1 : 1), minWidth, maxWidth) })
                }
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault()
                  onChange({ [heightKey]: bounded(height + (event.key === 'ArrowUp' ? -10 : 10), minHeight, maxHeight) })
                }
              }}>
              <span aria-hidden="true">↘</span>
            </button>
          </StorefrontBanner>
        </div>
      </div>
    </div>

    {slides.length > 1 && <div className="banner-layout__slides">
      <button type="button" className="text-btn" aria-label={t('Previous slide')} onClick={() => setSlide((slide % slides.length + slides.length - 1) % slides.length)}>‹</button>
      <span>{slide % slides.length + 1} / {slides.length}</span>
      <button type="button" className="text-btn" aria-label={t('Next slide')} onClick={() => setSlide((slide + 1) % slides.length)}>›</button>
    </div>}
  </fieldset>
}
