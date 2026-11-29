import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { bannerOverlayTextColor, bannerSizeLimits, bannerSlideInterval, bannerTextOutline, bannerTextOverlayBackground, bannerTextPosition, bannerTextShadow, bannerTextShare, type BannerDevice, type BannerDeviceSettings } from '../lib/banner'
import { ToggleSwitch } from './ToggleSwitch'

const { minWidth, maxWidth, minHeight, maxHeight } = bannerSizeLimits
const contentOptions = [
  { mode: 'text', label: 'Text only' },
  { mode: 'both', label: 'Text and media' },
  { mode: 'media', label: 'Media only' },
] as const
const textPositionOptions = [
  { axis: 'x', label: 'Horizontal text position' },
  { axis: 'y', label: 'Vertical text position' },
] as const

export function BannerLayoutSettings({ banner, device, previewHeight, busy, intervalInput, onIntervalInputChange, onReset, onChange }: {
  banner: BannerDeviceSettings
  device: BannerDevice
  previewHeight: number
  busy: boolean
  intervalInput: string | null
  onIntervalInputChange: (value: string | null) => void
  onReset: () => void
  onChange: (layout: Partial<BannerDeviceSettings>) => void
}) {
  const { t } = useTranslation()
  const contentSwitchId = useId()
  const width = banner.width_percent ?? 100
  const height = banner.height_px ?? previewHeight
  const textShare = banner.text_percent ?? bannerTextShare.default
  const contentMode = banner.content_mode
  const textOverlay = contentMode === 'both' && banner.text_overlay
  const showMedia = contentMode !== 'text'
  const textBackgroundColor = banner.text_overlay_background_color ?? bannerTextOverlayBackground.color
  const textBackgroundTransparency = banner.text_overlay_background_transparency
  const textOutlineColor = banner.text_overlay_outline_color ?? bannerTextOutline.color
  const textOutlineWidth = banner.text_overlay_outline_width
  const textShadowBlur = banner.text_overlay_shadow_blur
  const autoplay = banner.autoplay_slides

  return <fieldset className="banner-layout" disabled={busy}>
    <div className="banner-layout__appearance">
      <fieldset className="banner-layout__content" data-device={device}>
        <legend>{t(device === 'desktop' ? 'Desktop banner content' : 'Mobile banner content')}</legend>
        <div className="banner-layout__segments" data-mode={contentMode}>
          {contentOptions.map(option => <label key={option.mode}>
            <input type="radio" className="sr-only" name={contentSwitchId} value={option.mode}
              checked={contentMode === option.mode}
              onChange={() => onChange({ content_mode: option.mode })} />
            <span>{t(option.label)}</span>
          </label>)}
        </div>
      </fieldset>
      <div className="banner-layout__color">
        <label>
          {t('Banner background')}
          <input type="color" value={banner.background_color ?? '#f1f1f1'} onChange={event => onChange({ background_color: event.target.value })} />
        </label>
      </div>
    </div>

    <div className="banner-layout__sizes">
      <label className="field">
        <span>{t('Banner width')} · {width}%</span>
        <input type="range" min={minWidth} max={maxWidth} value={width} onChange={event => onChange({ width_percent: event.target.valueAsNumber })} />
      </label>
      <label className="field">
        <span>{t('Banner height')} · {height} px</span>
        <input type="range" min={minHeight} max={maxHeight} value={Math.min(maxHeight, Math.max(minHeight, height))} onChange={event => onChange({ height_px: event.target.valueAsNumber })} />
      </label>
      {contentMode === 'both' && !textOverlay && <label className="field">
        <span>{t('Text {{text}}% · Media {{media}}%', { text: textShare, media: 100 - textShare })}</span>
        <input type="range" min={bannerTextShare.min} max={bannerTextShare.max} value={textShare}
          onChange={event => onChange({ text_percent: event.target.valueAsNumber })} />
      </label>}
    </div>

    {contentMode === 'both' && <label className="switch-field banner-layout__text-overlay">
      <ToggleSwitch checked={textOverlay} onChange={event => onChange({ text_overlay: event.target.checked })} />
      {t('Text over media')}
    </label>}
    {textOverlay && <div className="banner-layout__sizes">
      {textPositionOptions.map(({ axis, label }) => {
        const key = `text_${axis}_percent` as const
        const value = banner[key]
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
            onChange={event => onChange({ text_overlay_background_transparency: event.target.valueAsNumber })} />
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
      <ToggleSwitch checked={banner.show_full_media} onChange={event => onChange({ show_full_media: event.target.checked })} />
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
            value={intervalInput ?? banner.slide_interval_seconds}
            onChange={event => {
              const input = event.currentTarget
              onIntervalInputChange(input.value)
              if (input.validity.valid) onChange({ slide_interval_seconds: input.valueAsNumber })
            }} />
        </label>
      </form>}
    </div>}
    <button className="text-btn banner-layout__reset" type="button" onClick={onReset}>{t('Reset settings')}</button>
  </fieldset>
}
