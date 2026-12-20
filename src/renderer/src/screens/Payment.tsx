import { useEffect } from 'react'
import { Button } from '../components/Button'
import { PayIcon } from '../components/PayIcon'
import { fileUrl } from '../config/assets'
import { getLayoutById } from '../config/layouts'
import { copiesPerSheet, formatMoney, orderPrice } from '../config/order'
import { activeMethods } from '../config/payment'
import { useNav } from '../state/nav'
import { useSession } from '../state/session'
import { useSettings } from '../state/settings'

// After the frame is chosen: how to pay (cash or one of the QR options), and how much.
export function Payment(): React.JSX.Element {
  const nav = useNav()
  const { settings } = useSettings()
  const { layoutId, order, payment, setPayment } = useSession()
  const layout = getLayoutById(layoutId)
  const per = copiesPerSheet(layout)
  const prints = Math.max(1, Math.round(order.copies / per))
  const price = orderPrice(layout, order, settings)
  const total = formatMoney(price.total, settings.currencySymbol)

  const methods = activeMethods(settings)
  const chosen = methods.find((m) => m.id === payment) ?? null

  // With only one way to pay, it is chosen already.
  useEffect(() => {
    if (!chosen && methods.length === 1) setPayment(methods[0].id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="screen">
      <h1 className="page-title">How would you like to pay?</h1>

      <div className="copies-wrap">
        <div className="copies-col" style={{ width: 600 }}>
          <div className="copies-card" style={{ textAlign: 'left' }}>
            <div className="copies-title">Your order</div>
            <div className="pay-line"><span>{layout?.name}</span></div>
            <div className="pay-line"><span>{prints} {prints === 1 ? 'Print' : 'Prints'}</span>{per > 1 && <span>{order.copies} strips</span>}</div>
            {order.magnets > 0 && (
              <div className="pay-line"><span>Magnet Add-on</span><span>{order.magnets} {order.magnets === 1 ? 'Magnet' : 'Magnets'}</span></div>
            )}
          </div>
          <div className="copies-total">
            <span>Total</span>
            <strong>{total}</strong>
          </div>
          <div className="pay-grid">
            {methods.map((m) => (
              <button key={m.id} className={`pay-method ${payment === m.id ? 'on' : ''}`} onClick={() => setPayment(m.id)}>
                <PayIcon icon={m.icon} emoji={m.type === 'cash' ? '💵' : '📱'} />
                {m.name}
              </button>
            ))}
          </div>
        </div>

        <div className="copies-col" style={{ width: 740, textAlign: 'center' }}>
          {chosen?.type === 'qr' && chosen.option && (
            <div className="copies-card">
              <div className="copies-title">Scan to pay {total} with {chosen.name}</div>
              <img className="pay-qr" src={fileUrl(`media/${chosen.option.qr}`)} alt={`${chosen.name} QR`} />
              {chosen.option.note && <div className="copies-note">{chosen.option.note}</div>}
              <div className="copies-note">Please show your payment to the staff.</div>
            </div>
          )}
          {chosen?.type === 'cash' && (
            <div className="copies-card">
              <div className="copies-title">Pay {total} in cash</div>
              <div style={{ display: 'flex', justifyContent: 'center', margin: '6px 0 10px' }}>
                <PayIcon icon={chosen.icon} emoji="💵" size={150} />
              </div>
              <div className="copies-note">{settings.paymentCashNote || 'Please pay the staff at the booth.'}</div>
            </div>
          )}
          {!chosen && <div className="copies-note" style={{ fontSize: 32 }}>Choose how you would like to pay.</div>}
        </div>
      </div>

      <div className="footer">
        <Button label="Back" variant="secondary" onClick={() => nav.go({ name: 'template' })} />
        <Button label="Start Photos" disabled={!chosen} onClick={() => nav.go({ name: 'capture' })} />
      </div>
    </div>
  )
}