export {}

declare global {
  // Every booth setting. The main process owns the values (see settings.ts);
  // screens receive the full object, so they never need the defaults.
  interface AppSettings {
    // capture
    countdownSeconds: number
    previewAfterShotMs: number
    cameraDeviceId: string // '' = the default camera
    cameraWidth: number
    cameraHeight: number
    mirrorPreview: boolean // live preview looks like a mirror (selfie style)
    mirrorPhotos: boolean // saved photos match the preview
    // behind-the-scenes clip
    gifEnabled: boolean
    gifFps: number
    gifWidth: number
    gifHoldSeconds: number
    gifMaxMB: number
    // online sharing
    cloudEnabled: boolean
    cloudBaseUrl: string
    cloudBoothKey: string // the screens only ever see '********' or ''
    cloudRetentionDays: number
    // branding (the look of the booth)
    brandName: string
    brandInstructions: string
    brandButton: string
    theme: string // 'calm' | 'sky' | 'rose'
    themeCustom: string // the admin's own theme colors (JSON); '' = the theme's own colors
    // sound and the loading screen
    soundEnabled: boolean
    soundVolume: number // 0-100
    soundFiles: string // the admin's own sounds (JSON: event -> file, or 'off'); '' = the built-in sounds
    loadingGif: string // the admin's loading animation (a file in the media folder); '' = the built-in one
    loadingText: string // the line on the loading screen    
      // home screen styling
    homeNameFont: string
    homeNameSize: number
    homeNameColor: string
    homeNameGap: number
    homeRule: boolean
    homeInstrFont: string
    homeInstrSize: number
    homeInstrColor: string
    homeInstrGap: number
    homeBtnFont: string
    homeBtnSize: number
    homeBtnColor: string
    homeBtnGap: number
    homeGhostFont: string
    homeGhostSize: number
    homeGhostColor: string
    homeOffsetY: number
    // copies, magnets and prices
    askCopies: boolean // false = skip the "how many copies" screen
    currencySymbol: string
    extraPrintPrice: number // each extra print (for a strip: each extra sheet of 2 strips)
    magnetEnabled: boolean
    magnetPrice: number // each magnet
    maxSheets: number // the most sheets a guest can order
    // payment
    askPayment: boolean // false = no payment screen
    payCashEnabled: boolean
    payQrEnabled: boolean
    paymentQrFile: string // the QR picture (a file in the media folder); '' = none
    paymentQrNote: string // shown under the QR, for example the account name
    paymentCashNote: string // shown when the guest pays cash
    paymentQrOptions: string // the QR options (JSON: GCash, Maya...); '' = the starting list
    paymentCashIcon: string // an optional picture for cash (a file in the media folder)
    homeStrips: string // 'samples' | 'recent'
    // printing
    printEnabled: boolean
    printerName: string // '' = the Windows default printer
    printPaper: string // '4r' | '5x7' | 'a6' | 'a4' | 'letter'
    printCopies: number // sheets per press of the Print button
    printFillSheet: boolean // fill the sheet with copies of the strip
    printMarginMm: number // white border (0 = edge to edge)
    printMaxPerSession: number // 0 = unlimited
    printUseDriverPaper: boolean // let the printer choose the paper size
    // this computer
    keepAwake: boolean
    autoStart: boolean
    kioskLock: boolean
    // export
    exportFormat: 'jpeg' | 'png'
    exportQuality: number
    exportScale: number
    // kiosk
    fullscreen: boolean
    displayId: number // 0 = not chosen yet
    idleTimeoutSeconds: number // 0 = never
    idleWarningSeconds: number
    adminPin: string
    // home screen
    showRecentOnHome: boolean
    homeGalleryCount: number
    // storage
    keepOriginalPhotos: boolean
    autoPrune: boolean
    retentionDays: number
    maxSessions: number
    minFreeSpaceMB: number
  }

  // The online-sharing state of one session.
  interface CloudInfo {
    token: string // the guest's secret link token
    base: string // the website this session is sent to
    url: string // the link inside the QR code
    status: 'pending' | 'uploading' | 'ready' | 'failed'
    rev: number // goes up each time the session is saved again
    attempts: number
    error?: string
    nextTry?: number // when to retry after a failure
    expiresAt?: string
  }

  interface CloudQueue {
    waiting: number
    failed: number
  }

  interface CloudTestResult {
    ok: boolean
    message: string
  }

  interface CustomLayout {
    id: string // always starts with "custom-"
    name: string
    canvasW: number
    canvasH: number
    columns: number
    rows: number
    margin: number // space at the left and right edges
    columnGap: number // the "middle border": space between photos side by side
    rowGap: number // space between photos above and below each other
    header: number // space above the photos
    footer: number // space below the photos
    cornerRadius: number // 0 = square photo corners
    labelText: string // the name written on the strip ('' = nothing)
    labelFont: string
    labelSize: number
    labelBold: boolean
    labelPosition: 'top' | 'bottom'
    labelColor?: string // undefined = the template's own text color
  }

  // Everything a preset remembers (see config/presets.ts).
  interface PresetData {
    layoutStyles: Record<string, LayoutStyle>
    layoutEnabled: Record<string, boolean>
    layoutOrder: string[]
    templateEnabled: Record<string, boolean>
    pricesEnabled: boolean
    settings: Record<string, string | number | boolean>
  }

  interface LayoutPreset {
    id: string
    name: string
    data: PresetData // saved when you switch away; the booth's live values are the top-level fields of ContentFile
  }

  interface CustomTemplate {
    id: string // always starts with "frame-"
    name: string
    layoutId: string // the one layout this frame was made for, or "all" for a universal color frame
    category: string // the group it appears under on the guest screen
    file: string // the stored picture (empty for a universal color frame)
    backgroundColor: string
    slotColor: string
    textColor: string
    footerText?: string // text for layouts that have none of their own (color frames)
    borderWidth?: number // a border around the whole strip (color frames), in print pixels
    borderColor?: string
  }

    // A picture (logo, event title) placed on a layout.
  interface LayoutImage {
    file: string // the stored PNG (in the frames folder)
    x: number // center, in % of the paper width
    y: number // center, in % of the paper height
    size: number // width, in % of the paper width
    rotation: number // degrees
  }

  // How one layout looks: set by the admin.
  interface LayoutStyle {
    frameColor?: string // adds a plain "Custom color" frame for this layout
    images?: LayoutImage[] // logos / titles on the strip
    boxColor?: string // numbered boxes on the layout screen (default brand blue)
    price?: string // any text, for example "₱80"
    amount?: number // the price as a number, to add up totals (undefined = use the number in the label)
    priceColor?: string // the price text color
    pillColor?: string // the rounded label behind the price
    borderWidth?: number // colored border around each photo, in print pixels
    borderColor?: string
  }

  interface ContentFile {
    customLayouts: CustomLayout[]
    customTemplates: CustomTemplate[]
    layoutEnabled: Record<string, boolean> // id -> on/off (missing = on)
    templateEnabled: Record<string, boolean> // id -> on/off (missing = its default)
    templateCategories: Record<string, string[]> // id -> every category it appears under (missing = its own)
    categoryOrder: string[] // the order of the category buttons guests see
    layoutOrder: string[] // the order guests see the layouts in (missing ones come last)
    layoutStyles: Record<string, LayoutStyle> // layout id -> its look (box color, price, photo border)
    pricesEnabled: boolean // true = guests see each layout's price label
    presets: LayoutPreset[] // every preset
    activePreset: string // the id of the preset in use
    stickersEnabled: boolean // false = guests get no Stickers menu
    stickerCategories: Record<string, string[]> // sticker id -> the categories it is in (missing = none)
    stickerCategoryList: string[] // every sticker category, in the order guests see them (can include empty ones)
    stickerCategoryHidden: string[] // sticker categories guests do not see
  }

  interface AppInfo {
    version: string
    packaged: boolean // true in the installed app, false in "npm run dev"
    dataPath: string
    logsPath: string
    autoStartActive: boolean
    fullscreen: boolean
    displays: { id: number; label: string; width: number; height: number; scale: number; primary: boolean; current: boolean }[]
  }

  interface PrinterEntry {
    name: string // the system name Windows uses
    displayName: string
    description: string
    isDefault: boolean
  }

  interface PrintRequest {
    image: ArrayBuffer // the finished print sheet (JPEG)
    widthMm: number
    heightMm: number
    copies: number
  }

  interface PrintResult {
    ok: boolean
    message: string
    printer?: string
  }
  // One saved guest session. Paths are relative to the app's data folder.
  interface SessionRecord {
    id: string
    createdAt: number // milliseconds since 1970
    layoutId: string
    templateId: string
    stripPath: string
    thumbPath?: string // old sessions only; no longer used (the strip is shown)
    gifPath?: string // the behind-the-scenes clip, if there is one
    cloud?: CloudInfo // online sharing, if it is switched on
    width: number
    height: number
    bytes: number // total size of all this session's files
    photoCount: number
    originalsKept: boolean
    copies?: number // strips or prints ordered
    magnets?: number // magnets ordered
    amount?: number // the total price at the time
    payment?: 'cash' | 'qr' // how the guest said they would pay
    paid?: boolean // ticked by the admin
    paidAt?: number
    paymentName?: string // for example "GCash"
    paymentRef?: string // a reference picture (for example a payment screenshot)
  }

  // What the screen sends to be saved.
  interface SessionSaveInput {
    id: string
    layoutId: string
    templateId: string
    width: number
    height: number
    photoCount: number
    ext: 'jpg' | 'png'
    strip: ArrayBuffer
    gif?: ArrayBuffer // the behind-the-scenes clip
    originals: ArrayBuffer[] // full-size photos (empty unless "keep originals" is on)
    copies?: number
    magnets?: number
    amount?: number
    payment?: 'cash' | 'qr'
    paymentName?: string
  }

  interface StorageSummary {
    sessionCount: number
    usedBytes: number
    freeBytes: number
    diskBytes: number
  }

  // What the screens can ask the main process to do.
  interface PhotoboothApi {
    getSettings(): Promise<AppSettings>
    updateSettings(patch: Partial<AppSettings>): Promise<AppSettings>
    toggleFullscreen(): Promise<boolean>
    nextDisplay(): Promise<void>
    quit(): Promise<void>
    saveSession(input: SessionSaveInput): Promise<SessionRecord>
    listSessions(limit: number): Promise<SessionRecord[]>
    deleteSession(id: string): Promise<{ remote: 'none' | 'deleted' | 'failed' }>
    deleteAllSessions(): Promise<void>
    removeClip(id: string): Promise<SessionRecord | null>
    storageSummary(): Promise<StorageSummary>
    pruneStorage(): Promise<number>
    ensureStorage(): Promise<{ ok: boolean; freeMB: number }>
    openSessionsFolder(): Promise<void>
    showInFolder(relativePath: string): Promise<void>
    cloudShare(id: string): Promise<CloudInfo | null>
    cloudStatus(id: string): Promise<CloudInfo | null>
    cloudTest(): Promise<CloudTestResult>
    cloudQueue(): Promise<CloudQueue>
    cloudRetry(): Promise<void>
    listPrinters(): Promise<PrinterEntry[]>
    printSheet(request: PrintRequest): Promise<PrintResult>
    readSessionFile(relativePath: string): Promise<ArrayBuffer>
    saveSheetFile(id: string, image: ArrayBuffer): Promise<void>
    contentGet(): Promise<ContentFile>
    contentSet(content: ContentFile): Promise<ContentFile>
    contentPickPng(): Promise<{ name: string; bytes: ArrayBuffer } | null>
    contentStoreFrame(bytes: ArrayBuffer): Promise<string>
    contentSaveGuide(name: string, bytes: ArrayBuffer): Promise<string>
    appInfo(): Promise<AppInfo>
    appLog(level: string, message: string): Promise<void>
    appOpenFolder(kind: 'data' | 'logs'): Promise<void>
    appRestart(): Promise<void>
    appExit(): Promise<void>
    appExportSessions(): Promise<{ ok: boolean; message: string }>
    exportAllSessions(): Promise<{ ok: boolean; message: string }>
    listFonts(): Promise<string[]>
    mediaPick(kind: 'sound' | 'loading' | 'qr' | 'icon', key: string): Promise<{ file: string | null; error?: string }>
    mediaRemove(file: string): Promise<void>
    sessionSetPaid(id: string, paid: boolean): Promise<SessionRecord | null>
    sessionAttachRef(id: string): Promise<{ record: SessionRecord | null; error?: string }>
    sessionRemoveRef(id: string): Promise<SessionRecord | null>
    importSessions(uploadOnline: boolean): Promise<{ ok: boolean; message: string }>
  }

  interface Window {
    api: PhotoboothApi
  }
}