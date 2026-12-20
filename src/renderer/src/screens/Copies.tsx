import { Button } from '../components/Button'
import { LayoutPreview } from '../components/LayoutPreview'
import { getLayoutById } from '../config/layouts'
import { copiesPerSheet, formatMoney, orderPrice } from '../config/order'
import { useNav } from '../state/nav'
import { useSession } from '../state/session'
import { useSettings } from '../state/settings'

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

// After the layout: how many prints, and how many of them get a magnet.
export function Copies(): React.JSX.Element {
  const nav = useNav()
  const { settings } = useSettings()
  const { layoutId, order, setOrder } = useSession()
  const layout = getLayoutById(layoutId)
  const per = copiesPerSheet(layout) // strips on one print (2 for a photo strip, otherwise 1)
  const isStrip = per > 1
  const sym = settings.currencySymbol
  const prints = Math.max(1, Math.round(order.copies / per))
  const maxPrints = Math.max(1, settings.maxSheets)
  const price = orderPrice(layout, order, settings)

  // order.copies counts the strips (or prints) in total; order.magnets counts the prints that get a magnet.
  const setPrints = (n: number): void => {
    const next = clamp(n, 1, maxPrints)
    setOrder({ copies: next * per, magnets: Math.min(order.magnets, next) })
  }
  const setMagnets = (n: number): void => setOrder({ ...order, magnets: clamp(n, 0, prints) })

  const copiesTitle = settings.extraPrintPrice > 0 ? `Copies (+${formatMoney(settings.extraPrintPrice, sym)} additional)` : 'Copies'
  const magnetTitle = settings.magnetPrice > 0 ? `Magnet Add-on (+${formatMoney(settings.magnetPrice, sym)} per print)` : 'Magnet Add-on'
  const magnetText =
    order.magnets === 0
      ? 'No magnet added.'
      : isStrip
        ? `${order.magnets * per} magnet strips total.`
        : `${order.magnets} magnet ${order.magnets === 1 ? 'print' : 'prints'} total.`

  return (
    <div className="screen">
      <h1 className="page-title">How many copies?</h1>

      <div className="copies-wrap">
        {layout && (
          <div style={{ textAlign: 'center' }}>
            <LayoutPreview layout={layout} height={Math.min(480, Math.floor(600 / (layout.canvas.width / layout.canvas.height)))} />
            <h3 style={{ margin: '16px 0 0', fontSize: 34 }}>{layout.name}</h3>
          </div>
        )}

        <div className="copies-col">
          <div className="copies-card">
            <div className="copies-title">{copiesTitle}</div>
            <div className="stepper" style={{ justifyContent: 'center' }}>
              <button className="step-btn blue" aria-label="Fewer prints" disabled={prints <= 1} onClick={() => setPrints(prints - 1)}>−</button>
              <div className="step-value big">{prints} {prints === 1 ? 'Print' : 'Prints'}</div>
              <button className="step-btn blue" aria-label="More prints" disabled={prints >= maxPrints} onClick={() => setPrints(prints + 1)}>+</button>
            </div>
            {isStrip && <div className="copies-note">You get {per} strips per print. {order.copies} strips total</div>}
          </div>

          {settings.magnetEnabled && (
            <div className="copies-card">
              <div className="copies-title">{magnetTitle}</div>
              <div className="stepper" style={{ justifyContent: 'center' }}>
                <button className="step-btn blue" aria-label="Fewer magnets" disabled={order.magnets <= 0} onClick={() => setMagnets(order.magnets - 1)}>−</button>
                <div className="step-value big">{order.magnets} {order.magnets === 1 ? 'Magnet' : 'Magnets'}</div>
                <button className="step-btn blue" aria-label="More magnets" disabled={order.magnets >= prints} onClick={() => setMagnets(order.magnets + 1)}>+</button>
              </div>
              <div className="copies-note">{magnetText}</div>
            </div>
          )}

          {price.total > 0 && (
            <div className="copies-total">
              <span>Total</span>
              <strong>{formatMoney(price.total, sym)}</strong>
            </div>
          )}
        </div>
      </div>

      <div className="footer">
        <Button label="Back" variant="secondary" onClick={() => nav.go({ name: 'layout' })} />
        <Button label="Next" onClick={() => nav.go({ name: 'template' })} />
      </div>
    </div>
  )
}