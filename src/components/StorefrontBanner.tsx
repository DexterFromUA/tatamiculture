import type { CSSProperties, ReactNode, Ref } from 'react'
import { bannerOverlayTextColor, bannerTextBackgroundTransparency, bannerTextColor, bannerTextOutline, bannerTextOverlayBackground, bannerTextPosition, bannerTextShare, defaultBannerTitle, type Banner, type BannerContentMode, type BannerDevice } from '../lib/banner'

export function StorefrontBanner({ banner, contentMode, device, storeName, language, children, headerRef }: {
  banner?: Banner | null
  contentMode: BannerContentMode
  device: BannerDevice
  storeName: string
  language: 'uk' | 'en'
  children: ReactNode
  headerRef?: Ref<HTMLElement>
}) {
  const kicker = banner?.[`kicker_${language}`]?.trim()
  const title = banner?.[`title_${language}`]?.trim()
  const description = banner?.[`description_${language}`]?.trim()
  const layout = banner?.custom_size_enabled ? banner : undefined
  const background = layout?.background_color
  const showFullMedia = layout !== undefined && layout.show_full_media !== false
  const desktopText = layout?.desktop_text_percent ?? bannerTextShare.default
  const mobileText = layout?.mobile_text_percent ?? bannerTextShare.default
  const mobileMedia = 100 - mobileText
  const overlay = contentMode === 'both' && layout?.[`${device}_text_overlay`] === true
  const overlayBackground = layout?.text_overlay_background_color ?? bannerTextOverlayBackground.color
  const overlayOpacity = 100 - bannerTextBackgroundTransparency(layout)
  const outlineColor = layout?.text_overlay_outline_color ?? bannerTextOutline.color
  const outlineWidth = layout?.text_overlay_outline_width ?? 0
  const shadowBlur = layout?.text_overlay_shadow_blur ?? 0
  const textX = layout?.[`${device}_text_x_percent`] ?? bannerTextPosition.default
  const textY = layout?.[`${device}_text_y_percent`] ?? bannerTextPosition.default
  const style = {
    '--banner-desktop-width': layout?.desktop_width_percent == null ? undefined : `${layout.desktop_width_percent}%`,
    '--banner-mobile-width': layout?.mobile_width_percent == null ? undefined : `${layout.mobile_width_percent}%`,
    '--banner-desktop-height': layout?.desktop_height_px == null ? undefined : `${layout.desktop_height_px}px`,
    '--banner-mobile-height': layout?.mobile_height_px == null ? undefined : `${layout.mobile_height_px}px`,
    '--banner-desktop-text-width': `${desktopText}%`,
    '--banner-mobile-text-track': `${mobileText}fr`,
    '--banner-mobile-media-track': `${mobileMedia}fr`,
    '--banner-mobile-media-share': mobileMedia / 100,
    '--banner-background': background ?? undefined,
    '--banner-ink': background ? bannerTextColor(background) : undefined,
    '--banner-media-fit': showFullMedia ? 'contain' : 'cover',
    '--banner-slide-start-scale': showFullMedia ? .96 : 1.06,
    '--banner-text-left': overlay ? `${textX}fr` : undefined,
    '--banner-text-right': overlay ? `${bannerTextPosition.max - textX}fr` : undefined,
    '--banner-text-top': overlay ? `${textY}fr` : undefined,
    '--banner-text-bottom': overlay ? `${bannerTextPosition.max - textY}fr` : undefined,
    '--banner-text-x': overlay ? textX / bannerTextPosition.max : undefined,
    '--banner-text-y': overlay ? textY / bannerTextPosition.max : undefined,
    '--banner-overlay-background': overlay ? `color-mix(in srgb, ${overlayBackground} ${overlayOpacity}%, transparent)` : undefined,
    '--banner-overlay-ink': overlay ? bannerOverlayTextColor(layout) : undefined,
    '--banner-overlay-stroke': overlay && outlineWidth > 0 ? `${outlineWidth}px ${outlineColor}` : undefined,
    '--banner-overlay-shadow': overlay && shadowBlur > 0 ? `0 0 ${shadowBlur}px #000` : undefined,
  } as CSSProperties

  const copy = contentMode !== 'media' && <div className="storefront-hero__copy">
    {kicker && <span className="storefront-kicker">{kicker}</span>}
    <h1><span className="storefront-hero__brand">{storeName}</span><span lang={title ? undefined : 'en'}> / {title || defaultBannerTitle}</span></h1>
    {description && <p>{description}</p>}
  </div>

  return <header ref={headerRef} className="storefront-hero" style={style}
    data-device={device} data-content-mode={contentMode} data-text-overlay={overlay || undefined}>
    {overlay ? <div className="storefront-hero__overlay">{copy}</div> : copy}
    {children}
  </header>
}
