import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../lib/api'
import { bannerDeviceForWidth, bannerIcon, bannerMediaPosition, bannerSizeLimits, bannerTextLayout, bannerTextPosition, bannerTextScale, hasPositionedBannerText, type BannerDevice, type BannerDeviceSettings, type BannerImage, type BannerTextLayout } from '../lib/banner'
import { StorefrontBanner } from './StorefrontBanner'

const viewports = { desktop: 1280, mobile: 390 }
const { minWidth, maxWidth, minHeight, maxHeight } = bannerSizeLimits

function readWindowSize() {
  return { width: document.documentElement.clientWidth, viewport: window.innerWidth }
}

function bounded(value: number, min: number, max: number) {
  return Math.round(Math.max(min, Math.min(max, value)))
}

type PositionTarget = 'text' | 'media'
type TextTransform = 'resize' | 'rotate'

function normalizeRotation(degrees: number) {
  return ((Math.round(degrees) + 180) % 360 + 360) % 360 - 180
}

function positionTravel(target: PositionTarget, control: HTMLButtonElement) {
  const container = control.parentElement
  if (target === 'text') {
    const position = container?.parentElement
    const overlay = position?.parentElement?.getBoundingClientRect()
    const text = position?.getBoundingClientRect()
    return overlay && text ? { x: Math.max(0, overlay.width - text.width), y: Math.max(0, overlay.height - text.height) } : null
  }

  const media = container?.querySelector<HTMLImageElement | HTMLVideoElement>('img, video')
  if (!media) return null
  const naturalWidth = media instanceof HTMLVideoElement ? media.videoWidth : media.naturalWidth
  const naturalHeight = media instanceof HTMLVideoElement ? media.videoHeight : media.naturalHeight
  if (!naturalWidth || !naturalHeight) return null

  const { width, height } = media.getBoundingClientRect()
  const scale = Math.max(width / naturalWidth, height / naturalHeight)
  // Increasing object-position moves the cropped media towards the opposite edge.
  return { x: width - naturalWidth * scale, y: height - naturalHeight * scale }
}

export function BannerPreview({ banner, device, storeId, storeName, language, files, busy, onChange }: {
  banner: BannerDeviceSettings
  device: BannerDevice
  storeId: string
  storeName: string
  language: string
  files: File[]
  busy: boolean
  onChange: (layout: Partial<BannerDeviceSettings>) => void
}) {
  const { t } = useTranslation()
  const [windowSize, setWindowSize] = useState(readWindowSize)
  const currentDevice = bannerDeviceForWidth(windowSize.width)
  const [slide, setSlide] = useState(0)
  const [localSlides, setLocalSlides] = useState<BannerImage[]>([])
  const [fallbackSlides, setFallbackSlides] = useState<BannerImage[]>([])
  const [metrics, setMetrics] = useState({ scale: 0, height: 0 })
  const [readoutTarget, setReadoutTarget] = useState<PositionTarget | null>(null)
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
  const canMoveMedia = Boolean(media) && !banner.show_full_media && !busy
  const canMoveText = hasPositionedBannerText(banner) && !busy
  const textLayout = bannerTextLayout(banner)
  const showReadout = readoutTarget === 'text' ? canMoveText : canMoveMedia
  const readPosition = (target: PositionTarget) => target === 'text'
    ? { x: textLayout.text_x_percent, y: textLayout.text_y_percent }
    : { x: banner.media_x_percent, y: banner.media_y_percent }
  const formatPosition = (target: PositionTarget) => t('Horizontal {{x}}% · Vertical {{y}}%', readPosition(target))

  useEffect(() => () => drag.current?.abort(), [busy, banner.content_mode])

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
    if (!frameElement || !canvasElement) return
    const measure = () => {
      const scale = frameElement.clientWidth / viewportWidth
      const height = canvasElement.offsetHeight * scale
      if (!scale) return
      setMetrics(current => current.scale === scale && current.height === height ? current : { scale, height })
    }
    const observer = new ResizeObserver(measure)
    observer.observe(frameElement)
    observer.observe(canvasElement)
    measure()
    return () => observer.disconnect()
  }, [viewportWidth])

  const dragWithPointer = (event: ReactPointerEvent<HTMLButtonElement>, update: (x: number, y: number) => void, target?: PositionTarget) => {
    if (event.button !== 0 || !event.isPrimary) return
    event.preventDefault()
    const { pointerId } = event
    drag.current?.abort()
    const request = new AbortController()
    drag.current = request
    const options = { signal: request.signal }
    window.addEventListener('pointermove', move => {
      if (move.pointerId === pointerId) update(move.clientX, move.clientY)
    }, options)
    const stop = (end: PointerEvent) => {
      if (end.pointerId === pointerId) request.abort()
    }
    window.addEventListener('pointerup', stop, options)
    window.addEventListener('pointercancel', stop, options)
    window.addEventListener('blur', () => request.abort(), options)
    if (target) {
      setReadoutTarget(target)
      request.signal.addEventListener('abort', () => setReadoutTarget(null), { once: true })
    }
  }

  const startResize = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const element = hero.current
    const available = element?.parentElement?.clientWidth
    const { scale } = metrics
    if (!element || !available || !scale) return
    const width = banner.width_percent ?? 100
    const height = banner.height_px ?? element.offsetHeight
    const { clientX, clientY } = event
    dragWithPointer(event, (x, y) => onChange({
      width_percent: bounded(width + (x - clientX) * 200 / (available * scale), minWidth, maxWidth),
      height_px: bounded(height + (y - clientY) / scale, minHeight, maxHeight),
    }))
  }

  const updateTextLayout = (patch: Partial<BannerTextLayout>) => {
    onChange(banner.content_mode === 'text' ? { text_only_layout: { ...textLayout, ...patch } } : patch)
  }

  const resizeText = (percent: number) => {
    updateTextLayout({ text_scale_percent: Math.max(bannerTextScale.min, Math.round(percent)) })
  }

  const rotateText = (degrees: number) => {
    updateTextLayout({ text_rotation_degrees: normalizeRotation(degrees) })
  }

  const startTextTransform = (action: TextTransform, event: ReactPointerEvent<HTMLButtonElement>) => {
    const rect = event.currentTarget.parentElement?.getBoundingClientRect()
    if (!rect) return
    const centerX = rect.left + rect.width / 2
    const centerY = rect.top + rect.height / 2
    const startX = event.clientX - centerX
    const startY = event.clientY - centerY

    if (action === 'rotate') {
      const startAngle = Math.atan2(startY, startX)
      const rotation = textLayout.text_rotation_degrees
      dragWithPointer(event, (x, y) => {
        const angle = Math.atan2(y - centerY, x - centerX)
        rotateText(rotation + (angle - startAngle) * 180 / Math.PI)
      }, 'text')
      return
    }

    const distanceSquared = startX ** 2 + startY ** 2
    if (distanceSquared < 1) return
    const scale = textLayout.text_scale_percent
    dragWithPointer(event, (x, y) => {
      const projection = (x - centerX) * startX + (y - centerY) * startY
      resizeText(scale * projection / distanceSquared)
    }, 'text')
  }

  const textTransformControl = (action: TextTransform) => {
    const resizing = action === 'resize'
    const label = t(resizing ? 'Resize banner text' : 'Rotate banner text')
    const value = resizing ? `${textLayout.text_scale_percent}%` : `${textLayout.text_rotation_degrees}°`
    return <button type="button" className={`banner-layout__text-handle banner-layout__text-handle--${action}`}
      aria-label={`${label} (${value})`} title={label} onPointerDown={event => startTextTransform(action, event)}
      onKeyDown={event => {
        const direction = event.key === 'ArrowLeft' || (resizing && event.key === 'ArrowUp') ? -1
          : event.key === 'ArrowRight' || (resizing && event.key === 'ArrowDown') ? 1 : 0
        if (!direction) return
        event.preventDefault()
        const step = direction * (event.shiftKey ? 10 : 1)
        if (resizing) resizeText(textLayout.text_scale_percent + step)
        else rotateText(textLayout.text_rotation_degrees + step)
      }}>
      <span aria-hidden="true">{resizing ? '↘' : '↻'}</span>
    </button>
  }

  const updatePosition = (target: PositionTarget, x: number, y: number) => {
    const { min, max } = target === 'text' ? bannerTextPosition : bannerMediaPosition
    const nextX = bounded(x, min, max)
    const nextY = bounded(y, min, max)
    if (target === 'text') updateTextLayout({ text_x_percent: nextX, text_y_percent: nextY })
    else onChange({ media_x_percent: nextX, media_y_percent: nextY })
  }

  const startPositionDrag = (target: PositionTarget, event: ReactPointerEvent<HTMLButtonElement>) => {
    const travel = positionTravel(target, event.currentTarget)
    if (!travel || (Math.abs(travel.x) < 1 && Math.abs(travel.y) < 1)) return
    const { clientX, clientY } = event
    const { x: startX, y: startY } = readPosition(target)
    dragWithPointer(event, (x, y) => {
      const dx = Math.abs(travel.x) >= 1 ? (x - clientX) * 100 / travel.x : 0
      const dy = Math.abs(travel.y) >= 1 ? (y - clientY) * 100 / travel.y : 0
      updatePosition(target, startX + dx, startY + dy)
    }, target)
  }

  const positionControl = (target: PositionTarget) => <button type="button"
    className={`banner-layout__position-control banner-layout__move-${target}`}
    aria-label={`${t(target === 'text' ? 'Drag to move banner text or use the arrow keys' : 'Drag to move banner media or use the arrow keys')}. ${formatPosition(target)}`}
    onPointerDown={event => startPositionDrag(target, event)}
    onKeyDown={event => {
      const x = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
      const y = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
      if (!x && !y) return
      const travel = positionTravel(target, event.currentTarget)
      if (!travel) return
      event.preventDefault()
      const step = event.shiftKey ? 10 : 1
      const start = readPosition(target)
      updatePosition(target, start.x + (Math.abs(travel.x) >= 1 ? x * Math.sign(travel.x) * step : 0),
        start.y + (Math.abs(travel.y) >= 1 ? y * Math.sign(travel.y) * step : 0))
    }} />

  return <div className="banner-settings__preview">
    <div className="banner-layout__frame" ref={frame} data-dragging-text={readoutTarget === 'text' || undefined}
      style={{ maxWidth: viewportWidth, height: metrics.height || 240 }}>
      <div className="banner-layout__canvas" ref={canvas} style={{
        width: viewportWidth, transform: `scale(${metrics.scale || 1})`,
        '--preview-scale': Math.max(metrics.scale, .1), '--banner-viewport': `${typographyWidth}px`,
      } as CSSProperties}>
        <div className="banner-layout__topbar">{storeName}</div>
        <div className="banner-layout__main">
          <StorefrontBanner banner={banner} device={device} storeName={storeName} language={language}
            headerRef={hero} textControls={canMoveText && <>
              {positionControl('text')}
              {textTransformControl('rotate')}
              {textTransformControl('resize')}
            </>}>
            {showMedia && <div className={`storefront-hero__image${media ? '' : ' storefront-hero__image--site-icon'}`}>
              {media?.type === 'video'
                ? <video src={media.url} muted playsInline preload="metadata" />
                : <img src={media?.url ?? bannerIcon} alt="" />}
              {canMoveMedia && positionControl('media')}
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
      {readoutTarget && showReadout && <div className="banner-layout__drag-readout" aria-hidden="true">
        <span>{formatPosition(readoutTarget)}</span>
        {readoutTarget === 'text' && <span>↘ {textLayout.text_scale_percent}% · ↻ {textLayout.text_rotation_degrees}°</span>}
      </div>}
    </div>

    {slides.length > 1 && <div className="banner-layout__slides">
      <button type="button" className="text-btn" disabled={busy} aria-label={t('Previous slide')} onClick={() => setSlide((slide % slides.length + slides.length - 1) % slides.length)}>‹</button>
      <span>{slide % slides.length + 1} / {slides.length}</span>
      <button type="button" className="text-btn" disabled={busy} aria-label={t('Next slide')} onClick={() => setSlide((slide + 1) % slides.length)}>›</button>
    </div>}
  </div>
}
