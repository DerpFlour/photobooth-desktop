// The ways a guest can pay: cash, plus any number of QR options the admin sets up
// (GCash, Maya, MariBank, GoTyme, and whatever comes next).

export type QrOption = {
  id: string // letters and numbers only
  name: string
  qr: string // the QR picture (a file in the media folder); '' = not set up yet
  icon: string // an optional icon picture; '' = the emoji is used
  note: string // shown under the QR, for example the account name
  enabled: boolean
}

export type PayMethod = {
  id: string // 'cash' or the id of the QR option
  type: 'cash' | 'qr'
  name: string
  icon: string // a picture file, or '' for the emoji
  option?: QrOption
}

type OptionSource = { paymentQrOptions: string; paymentQrFile: string; paymentQrNote: string }
export type PaymentSettings = OptionSource & { payCashEnabled: boolean; payQrEnabled: boolean; paymentCashIcon: string }

const FILE = /^[\w.-]{1,80}$/
const str = (v: unknown, max = 80): string => (typeof v === 'string' ? v.slice(0, max) : '')
const file = (v: unknown): string => (typeof v === 'string' && FILE.test(v) ? v : '')

const COMMON = [
  ['gcash', 'GCash'],
  ['maya', 'Maya'],
  ['maribank', 'MariBank'],
  ['gotyme', 'GoTyme']
]

// The admin's QR options. Before any are saved: the single QR from before (if
// there was one), then the common ones, ready for a QR picture.
export function qrOptions(s: OptionSource): QrOption[] {
  try {
    if (s.paymentQrOptions) {
      const raw = JSON.parse(s.paymentQrOptions)
      if (Array.isArray(raw)) {
        const out: QrOption[] = []
        for (const o of raw) {
          if (!o || typeof o.id !== 'string' || !/^[a-z0-9]{1,20}$/i.test(o.id)) continue
          out.push({ id: o.id, name: str(o.name, 24) || 'QR', qr: file(o.qr), icon: file(o.icon), note: str(o.note), enabled: o.enabled !== false })
        }
        return out
      }
    }
  } catch {
    /* fall through to the starting list */
  }
  const seed: QrOption[] = []
  if (s.paymentQrFile) seed.push({ id: 'qr', name: 'QR payment', qr: s.paymentQrFile, icon: '', note: s.paymentQrNote, enabled: true })
  for (const [id, name] of COMMON) seed.push({ id, name, qr: '', icon: '', note: '', enabled: true })
  return seed
}

export const saveQrOptions = (list: QrOption[]): string => JSON.stringify(list)

// What the guest can pick: cash, and every QR option that is on and has its QR picture.
export function activeMethods(s: PaymentSettings): PayMethod[] {
  const methods: PayMethod[] = []
  if (s.payCashEnabled) methods.push({ id: 'cash', type: 'cash', name: 'Cash', icon: file(s.paymentCashIcon) })
  if (s.payQrEnabled) {
    for (const o of qrOptions(s)) if (o.enabled && o.qr) methods.push({ id: o.id, type: 'qr', name: o.name, icon: o.icon, option: o })
  }
  return methods
}