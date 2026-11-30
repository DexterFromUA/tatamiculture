import type { CSSProperties, ReactNode, Ref } from 'react'
import { localizedText } from '../lib/contentTranslations'
import { bannerOverlayTextColor, bannerTextColor, bannerTextLayout, bannerTextOutline, bannerTextOverlayBackground, bannerTextPosition, bannerTextShare, defaultBannerTitle, hasPositionedBannerText, type BannerDevice, type BannerDeviceSettings } from '../lib/banner'

export function StorefrontBanner({ banner, device, storeName, language, children, headerRef, textControls }: {
  banner: BannerDeviceSettings
  device: BannerDevice
  storeName: string
  language: string
  children: ReactNode
  headerRef?: Ref<HTMLElement>
  textControls?: ReactNode
}) {
  const kicker = localizedText(banner.translations, 'kicker', language).trim()
  const title = localizedText(banner.translations, 'title', language).trim()
  const description = localizedText(banner.translations, 'description', language).trim()
  const background = banner.background_color
  const contentMode = banner.content_mode
  const textShare = banner.text_percent ?? bannerTextShare.default
  const mediaShare = 100 - textShare
  const overlay = contentMode === 'both' && banner.text_overlay
  const positionedText = hasPositionedBannerText(banner)
  const textLayout = bannerTextLayout(banner)
  const overlayBackground = banner.text_overlay_background_color ?? bannerTextOverlayBackground.color
  const overlayOpacity = 100 - banner.text_overlay_background_transparency
  const outlineColor = banner.text_overlay_outline_color ?? bannerTextOutline.color
  const outlineWidth = banner.text_overlay_outline_width
  const shadowBlur = banner.text_overlay_shadow_blur
  const textX = textLayout.text_x_percent
  const textY = textLayout.text_y_percent
  const style = {
    '--banner-width': banner.width_percent == null ? undefined : `${banner.width_percent}%`,
    '--banner-height': banner.height_px == null ? undefined : `${banner.height_px}px`,
    '--banner-desktop-text-width': `${textShare}%`,
    '--banner-mobile-text-track': `${textShare}fr`,
    '--banner-mobile-media-track': `${mediaShare}fr`,
    '--banner-mobile-media-share': mediaShare / 100,
    '--banner-background': background ?? undefined,
    '--banner-ink': background ? bannerTextColor(background) : undefined,
    '--banner-media-fit': banner.show_full_media ? 'contain' : 'cover',
    '--banner-media-position': banner.show_full_media ? undefined : `${banner.media_x_percent}% ${banner.media_y_percent}%`,
    '--banner-slide-start-scale': banner.show_full_media ? .96 : 1.06,
    '--banner-text-left': positionedText ? `${textX}fr` : undefined,
    '--banner-text-right': positionedText ? `${bannerTextPosition.max - textX}fr` : undefined,
    '--banner-text-top': positionedText ? `${textY}fr` : undefined,
    '--banner-text-bottom': positionedText ? `${bannerTextPosition.max - textY}fr` : undefined,
    '--banner-text-x': positionedText ? textX / bannerTextPosition.max : undefined,
    '--banner-text-y': positionedText ? textY / bannerTextPosition.max : undefined,
    '--banner-overlay-scale': positionedText ? textLayout.text_scale_percent / 100 : undefined,
    '--banner-overlay-rotation': positionedText ? `${textLayout.text_rotation_degrees}deg` : undefined,
    '--banner-overlay-background': overlay ? `color-mix(in srgb, ${overlayBackground} ${overlayOpacity}%, transparent)` : undefined,
    '--banner-overlay-ink': overlay ? bannerOverlayTextColor(banner) : undefined,
    '--banner-overlay-stroke': overlay && outlineWidth > 0 ? `${outlineWidth}px ${outlineColor}` : undefined,
    '--banner-overlay-shadow': overlay && shadowBlur > 0 ? `0 0 ${shadowBlur}px #000` : undefined,
  } as CSSProperties

  const copy = contentMode !== 'media' && <div className="storefront-hero__copy">
    {kicker && <span className="storefront-kicker">{kicker}</span>}
    <h1><span className="storefront-hero__brand">{storeName}</span><span lang={title ? undefined : 'en'}> / {title || defaultBannerTitle}</span></h1>
    {description && <p>{description}</p>}
    {positionedText && textControls}
  </div>

  return <header ref={headerRef} className="storefront-hero" style={style}
    data-device={device} data-content-mode={contentMode} data-text-overlay={overlay || undefined}
    data-positioned-text={positionedText || undefined}
    data-text-rotated={(positionedText && textLayout.text_rotation_degrees !== 0) || undefined}
    data-fill-media={!banner.show_full_media || undefined}>
    {positionedText ? <div className="storefront-hero__overlay">
      <div className="storefront-hero__overlay-position">{copy}</div>
    </div> : copy}
    {children}
  </header>
}
