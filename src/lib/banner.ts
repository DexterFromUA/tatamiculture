export type BannerImage = { url: string; path: string; type?: 'image' | 'video'; productId?: string; productName?: string }

export const defaultBannerTitle = 'Defend yourself'
export const bannerTextOverlayBackground = { color: '#000000', transparency: 32 }
export const bannerTextOutline = { color: '#000000', maxWidth: 6 }
export const bannerTextShadow = { maxBlur: 24 }
export const bannerIcon = '/tatami-mark-transparent.png'
export const bannerSizeLimits = { minWidth: 50, maxWidth: 100, minHeight: 140, maxHeight: 1600 }
export const bannerTextShare = { min: 20, max: 80, default: 50 }
export const bannerTextPosition = { min: 0, max: 100, default: 50 }
export const bannerSlideInterval = { min: 2, max: 60, default: 5 }
export type BannerDevice = 'desktop' | 'mobile'
export type BannerContentMode = 'text' | 'both' | 'media'
export type BannerLayout = {
  custom_size_enabled: boolean
  desktop_width_percent: number | null
  desktop_height_px: number | null
  mobile_width_percent: number | null
  mobile_height_px: number | null
  desktop_text_percent: number | null
  mobile_text_percent: number | null
  desktop_text_overlay: boolean
  mobile_text_overlay: boolean
  desktop_text_x_percent: number
  desktop_text_y_percent: number
  mobile_text_x_percent: number
  mobile_text_y_percent: number
  background_color: string | null
  text_overlay_background_enabled: boolean
  text_overlay_background_color: string | null
  text_overlay_background_transparency: number
  text_overlay_color: string | null
  text_overlay_outline_color: string | null
  text_overlay_outline_width: number
  text_overlay_shadow_blur: number
  show_full_media: boolean
  desktop_content_mode: BannerContentMode | null
  mobile_content_mode: BannerContentMode | null
  autoplay_slides: boolean
  slide_interval_seconds: number
}

export type Banner = Partial<BannerLayout> & {
  store_id: string
  enabled: boolean
  content_mode?: BannerContentMode | null
  show_text: boolean
  show_desktop_text?: boolean | null
  show_mobile_text?: boolean | null
  image_url: string
  image_path: string
  images?: BannerImage[]
  kicker_uk: string
  kicker_en: string
  title_uk: string
  title_en: string
  description_uk: string
  description_en: string
}

export function bannerDeviceForWidth(width: number): BannerDevice {
  return width <= 700 ? 'mobile' : 'desktop'
}

export function bannerContentMode(banner: Banner | null | undefined, device: BannerDevice): BannerContentMode {
  if (!banner?.custom_size_enabled) return 'both'
  const showText = banner?.[`show_${device}_text`] ?? banner?.show_text ?? true
  return banner?.[`${device}_content_mode`] ?? banner?.content_mode ?? (showText ? 'both' : 'media')
}

export function bannerTextBackgroundTransparency(banner: Banner | null | undefined): number {
  if (banner?.text_overlay_background_enabled === false) return 100
  return banner?.text_overlay_background_transparency ?? bannerTextOverlayBackground.transparency
}

export function bannerTextColor(background: string) {
  const channels = [1, 3, 5].map(offset => {
    const channel = Number.parseInt(background.slice(offset, offset + 2), 16) / 255
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
  })
  const luminance = .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]
  return luminance > .179 ? '#000000' : '#ffffff'
}

export function bannerOverlayTextColor(banner: Banner | null | undefined): string {
  if (banner?.text_overlay_color) return banner.text_overlay_color
  if (bannerTextBackgroundTransparency(banner) > 50) return '#ffffff'
  return bannerTextColor(banner?.text_overlay_background_color ?? bannerTextOverlayBackground.color)
}

export function bannerImages(banner?: Banner | null): BannerImage[] {
  const images = banner?.images?.filter(image => typeof image?.url === 'string' && image.url) ?? []
  if (images.length) return images
  return banner?.image_url ? [{ url: banner.image_url, path: banner.image_path }] : []
}
