import type { ContentTranslations } from './contentTranslations'

export type BannerImage = { url: string; path: string; type?: 'image' | 'video'; productId?: string; productName?: string }

export const defaultBannerTitle = 'Defend yourself'
export const bannerTextOverlayBackground = { color: '#000000', transparency: 32 }
export const bannerTextOutline = { color: '#000000', maxWidth: 6 }
export const bannerTextShadow = { maxBlur: 24 }
export const bannerIcon = '/tatami-mark-transparent.png'
export const bannerSizeLimits = { minWidth: 50, maxWidth: 100, minHeight: 140, maxHeight: 1600 }
export const bannerTextShare = { min: 20, max: 80, default: 50 }
export const bannerTextPosition = { min: 0, max: 100, default: 50 }
export const bannerTextScale = { min: 30, default: 100 }
export const bannerMediaPosition = { min: 0, max: 100, default: 50 }
export const bannerSlideInterval = { min: 2, max: 60, default: 5 }
export type BannerDevice = 'desktop' | 'mobile'
export type BannerContentMode = 'text' | 'both' | 'media'
type LegacyBannerLayout = {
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

export type BannerCopy = { kicker: string; title: string; description: string }
type LegacyBannerCopy = Partial<Record<`${keyof BannerCopy}_${'uk' | 'en'}`, string>>

export type BannerTextLayout = {
  text_x_percent: number
  text_y_percent: number
  text_scale_percent: number
  text_rotation_degrees: number
}

export type BannerDeviceSettings = BannerTextLayout & {
  translations: ContentTranslations<BannerCopy>
  enabled: boolean
  images: BannerImage[]
  content_mode: BannerContentMode
  width_percent: number | null
  height_px: number | null
  text_percent: number | null
  text_overlay: boolean
  text_only_layout: BannerTextLayout
  background_color: string | null
  text_overlay_background_color: string | null
  text_overlay_background_transparency: number
  text_overlay_color: string | null
  text_overlay_outline_color: string | null
  text_overlay_outline_width: number
  text_overlay_shadow_blur: number
  show_full_media: boolean
  media_x_percent: number
  media_y_percent: number
  autoplay_slides: boolean
  slide_interval_seconds: number
}

export const defaultBannerAdvancedSettings: Omit<BannerDeviceSettings, 'translations' | 'enabled' | 'images'> = {
  content_mode: 'both',
  width_percent: null,
  height_px: null,
  text_percent: null,
  text_overlay: false,
  text_x_percent: bannerTextPosition.default,
  text_y_percent: bannerTextPosition.default,
  text_scale_percent: bannerTextScale.default,
  text_rotation_degrees: 0,
  text_only_layout: {
    text_x_percent: bannerTextPosition.min,
    text_y_percent: bannerTextPosition.default,
    text_scale_percent: bannerTextScale.default,
    text_rotation_degrees: 0,
  },
  background_color: null,
  text_overlay_background_color: null,
  text_overlay_background_transparency: bannerTextOverlayBackground.transparency,
  text_overlay_color: null,
  text_overlay_outline_color: null,
  text_overlay_outline_width: 0,
  text_overlay_shadow_blur: 0,
  show_full_media: false,
  media_x_percent: bannerMediaPosition.default,
  media_y_percent: bannerMediaPosition.default,
  autoplay_slides: true,
  slide_interval_seconds: bannerSlideInterval.default,
}

type OptionalStoredSetting = 'media_x_percent' | 'media_y_percent' | 'translations' | 'text_scale_percent' | 'text_rotation_degrees' | 'text_only_layout'
type StoredBannerDeviceSettings = Omit<BannerDeviceSettings, OptionalStoredSetting>
  & Partial<Pick<BannerDeviceSettings, OptionalStoredSetting>> & LegacyBannerCopy

export type Banner = Partial<LegacyBannerLayout> & LegacyBannerCopy & {
  store_id: string
  enabled: boolean
  content_mode?: BannerContentMode | null
  show_text: boolean
  show_desktop_text?: boolean | null
  show_mobile_text?: boolean | null
  image_url: string
  image_path: string
  images?: BannerImage[]
  desktop_settings?: StoredBannerDeviceSettings | null
  mobile_settings?: StoredBannerDeviceSettings | null
  settings_revision?: number
}

export function bannerDeviceForWidth(width: number): BannerDevice {
  return width <= 700 ? 'mobile' : 'desktop'
}

export function hasPositionedBannerText(banner: BannerDeviceSettings) {
  return banner.content_mode === 'text' || (banner.content_mode === 'both' && banner.text_overlay)
}

export function bannerTextLayout(banner: BannerDeviceSettings): BannerTextLayout {
  return banner.content_mode === 'text' ? banner.text_only_layout : banner
}

function legacyBannerTranslations(copy?: LegacyBannerCopy | null): ContentTranslations<BannerCopy> {
  return {
    en: { kicker: copy?.kicker_en ?? '', title: copy?.title_en ?? '', description: copy?.description_en ?? '' },
    uk: { kicker: copy?.kicker_uk ?? '', title: copy?.title_uk ?? '', description: copy?.description_uk ?? '' },
  }
}

export function withLegacyBannerCopy(settings: BannerDeviceSettings): StoredBannerDeviceSettings {
  const { en, uk } = settings.translations
  return {
    ...settings,
    kicker_en: en?.kicker ?? '', title_en: en?.title ?? '', description_en: en?.description ?? '',
    kicker_uk: uk?.kicker ?? '', title_uk: uk?.title ?? '', description_uk: uk?.description ?? '',
  }
}

export function bannerSettingsForDevice(banner: Banner | null | undefined, device: BannerDevice): BannerDeviceSettings {
  const defaults = defaultBannerAdvancedSettings
  const settings = banner?.[`${device}_settings`]
  if (settings) return {
    ...settings,
    translations: settings.translations ?? legacyBannerTranslations(settings),
    media_x_percent: settings.media_x_percent ?? defaults.media_x_percent,
    media_y_percent: settings.media_y_percent ?? defaults.media_y_percent,
    text_scale_percent: settings.text_scale_percent ?? defaults.text_scale_percent,
    text_rotation_degrees: settings.text_rotation_degrees ?? defaults.text_rotation_degrees,
    text_only_layout: settings.text_only_layout ?? defaults.text_only_layout,
  }

  const images = banner?.images?.filter(image => typeof image?.url === 'string' && image.url) ?? []
  return {
    enabled: banner?.enabled !== false,
    images: images.length ? images : banner?.image_url ? [{ url: banner.image_url, path: banner.image_path }] : [],
    translations: legacyBannerTranslations(banner),
    ...defaults,
    ...(banner?.custom_size_enabled && {
      content_mode: banner[`${device}_content_mode`] ?? banner.content_mode
        ?? ((banner[`show_${device}_text`] ?? banner.show_text) === false ? 'media' : defaults.content_mode),
      width_percent: banner[`${device}_width_percent`] ?? defaults.width_percent,
      height_px: banner[`${device}_height_px`] ?? defaults.height_px,
      text_percent: banner[`${device}_text_percent`] ?? defaults.text_percent,
      text_overlay: banner[`${device}_text_overlay`] ?? defaults.text_overlay,
      text_x_percent: banner[`${device}_text_x_percent`] ?? defaults.text_x_percent,
      text_y_percent: banner[`${device}_text_y_percent`] ?? defaults.text_y_percent,
      background_color: banner.background_color ?? defaults.background_color,
      text_overlay_background_color: banner.text_overlay_background_color ?? defaults.text_overlay_background_color,
      text_overlay_background_transparency: banner.text_overlay_background_enabled === false
        ? 100 : banner.text_overlay_background_transparency ?? defaults.text_overlay_background_transparency,
      text_overlay_color: banner.text_overlay_color ?? defaults.text_overlay_color,
      text_overlay_outline_color: banner.text_overlay_outline_color ?? defaults.text_overlay_outline_color,
      text_overlay_outline_width: banner.text_overlay_outline_width ?? defaults.text_overlay_outline_width,
      text_overlay_shadow_blur: banner.text_overlay_shadow_blur ?? defaults.text_overlay_shadow_blur,
      show_full_media: banner.show_full_media !== false,
      autoplay_slides: banner.autoplay_slides ?? defaults.autoplay_slides,
      slide_interval_seconds: banner.slide_interval_seconds ?? defaults.slide_interval_seconds,
    }),
  }
}

export function bannerTextColor(background: string) {
  const channels = [1, 3, 5].map(offset => {
    const channel = Number.parseInt(background.slice(offset, offset + 2), 16) / 255
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4
  })
  const luminance = .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2]
  return luminance > .179 ? '#000000' : '#ffffff'
}

export function bannerOverlayTextColor(banner: BannerDeviceSettings): string {
  if (banner.text_overlay_color) return banner.text_overlay_color
  if (banner.text_overlay_background_transparency > 50) return '#ffffff'
  return bannerTextColor(banner.text_overlay_background_color ?? bannerTextOverlayBackground.color)
}
