import { LayoutConfig } from '../types'
import { activeMethods, PaymentSettings } from './payment'

// What a guest orders: how many copies in total (strips for a photo strip, otherwise
// prints) and how many PRINTS get a magnet (a strip print makes 2 magnet strips).
export type Order = { copies: number; magnets: number }

export type PaymentMethod = string // 'cash' or the id of a QR option (GCash, Maya...)

// A strip (2x6) is printed twice on one 4x6 sheet, then cut in half. Anything
// wider fills the whole sheet by itself.
export const copiesPerSheet = (layout: LayoutConfig | undefined): number =>
  layout && layout.canvas.width * 2 <= 1260 ? 2 : 1

export const defaultOrder = (layout: LayoutConfig | undefined): Order => ({ copies: copiesPerSheet(layout), magnets: 0 })

// "₱80" -> 80, "₱1,200 per set" -> 1200, "Free" -> 0
export function parseAmount(text: string | undefined): number {
  const m = /(\d+(?:\.\d+)?)/.exec((text ?? '').replace(/,/g, ''))
  return m ? Number(m[1]) : 0
}

// The price of the layout's first sheet: the number set by the admin, or the
// number written in its price label.
export const layoutAmount = (layout: LayoutConfig | undefined): number => layout?.amount ?? parseAmount(layout?.price)

export function formatMoney(amount: number, symbol: string): string {
  const text = Number.isInteger(amount) ? String(amount) : amount.toFixed(2)
  return `${symbol}${text}`
}

export type OrderPrice = {
  sheets: number // how many sheets of paper
  base: number // the first sheet
  extra: number // the extra sheets
  magnets: number // the magnets
  total: number
}

export function orderPrice(
  layout: LayoutConfig | undefined,
  order: Order,
  prices: { extraPrintPrice: number; magnetPrice: number }
): OrderPrice {
  const per = copiesPerSheet(layout)
  const sheets = Math.max(1, Math.ceil(order.copies / per))
  const base = layoutAmount(layout)
  const extra = (sheets - 1) * prices.extraPrintPrice
  const magnets = order.magnets * prices.magnetPrice
  return { sheets, base, extra, magnets, total: base + extra + magnets }
}


// Should the guest see the payment screen? Only when something has to be paid
// and there is a way to pay.
export function needsPayment(
  layout: LayoutConfig | undefined,
  order: Order,
  s: PaymentSettings & { askPayment: boolean; extraPrintPrice: number; magnetPrice: number }
): boolean {
  return s.askPayment && activeMethods(s).length > 0 && orderPrice(layout, order, s).total > 0
}