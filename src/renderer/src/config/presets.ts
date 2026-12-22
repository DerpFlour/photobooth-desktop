// Presets: one saved "setup" per event. A preset remembers the look of each layout
// (text, fonts, colors, images, prices, frame color), which layouts and frames are
// switched on, the home screen text, theme colors, loading screen and payment options.
// The shapes of the layouts (and the frame pictures) are shared by every preset.

export const PRESET_SETTING_KEYS = [
  'brandName', 'brandInstructions', 'brandButton',
  'theme', 'themeCustom',
  'loadingGif', 'loadingText',
  'extraPrintPrice', 'magnetEnabled', 'magnetPrice',
  'paymentQrOptions', 'paymentCashNote', 'paymentCashIcon',
  'homeNameFont', 'homeNameSize', 'homeNameColor', 'homeNameGap', 'homeRule',
  'homeInstrFont', 'homeInstrSize', 'homeInstrColor', 'homeInstrGap',
  'homeBtnFont', 'homeBtnSize', 'homeBtnColor', 'homeBtnGap',
  'homeGhostFont', 'homeGhostSize', 'homeGhostColor', 'homeOffsetY'
] as const

export type PresetSettings = Record<(typeof PRESET_SETTING_KEYS)[number], string | number | boolean>

// What a brand-new, empty preset starts with.
export const PRESET_SETTING_DEFAULTS: PresetSettings = {
  brandName: 'Click',
  brandInstructions: 'Choose a layout, strike a pose, and take your photos home.',
  brandButton: 'Take pictures',
  theme: 'calm',
  themeCustom: '',
  loadingGif: '',
  loadingText: 'Creating your photo strip…',
  extraPrintPrice: 0,
  magnetEnabled: true,
  magnetPrice: 0,
  paymentQrOptions: '',
  paymentCashNote: 'Please pay the staff at the booth.',
  paymentCashIcon: ''
}

export const emptyPresetData = (): PresetData => ({
  layoutStyles: {},
  layoutEnabled: {},
  layoutOrder: [],
  templateEnabled: {},
  pricesEnabled: false,
  settings: { ...PRESET_SETTING_DEFAULTS }
})

// What the booth is using right now, as a preset.
export function snapshotPreset(content: ContentFile, settings: AppSettings): PresetData {
  const picked: Record<string, string | number | boolean> = {}
  for (const key of PRESET_SETTING_KEYS) picked[key] = settings[key]
  return {
    layoutStyles: content.layoutStyles,
    layoutEnabled: content.layoutEnabled,
    layoutOrder: content.layoutOrder,
    templateEnabled: content.templateEnabled,
    pricesEnabled: content.pricesEnabled,
    settings: picked
  }
}

// The content with a preset's layouts and frames put into use.
export function withPresetContent(content: ContentFile, id: string, data: PresetData, presets: LayoutPreset[]): ContentFile {
  return {
    ...content,
    presets,
    activePreset: id,
    layoutStyles: data.layoutStyles,
    layoutEnabled: data.layoutEnabled,
    layoutOrder: data.layoutOrder,
    templateEnabled: data.templateEnabled,
    pricesEnabled: data.pricesEnabled
  }
}

// The settings a preset puts into use (only the ones it knows about).
export function presetSettingsPatch(data: PresetData): Partial<AppSettings> {
  const patch: Record<string, string | number | boolean> = {}
  for (const key of PRESET_SETTING_KEYS) {
    const value = data.settings[key]
    patch[key] = value === undefined ? PRESET_SETTING_DEFAULTS[key] : value
  }
  return patch as Partial<AppSettings>
}