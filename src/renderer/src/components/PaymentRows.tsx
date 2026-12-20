import { useState } from 'react'
import { fileUrl } from '../config/assets'
import { qrOptions, QrOption, saveQrOptions } from '../config/payment'
import { useSettings } from '../state/settings'
import { PayIcon } from './PayIcon'
import { TextRow, ToggleRow } from './SettingRows'

// Admin > Settings > Copies & prices: how guests can pay.
export function PaymentRows(): React.JSX.Element {
  const { settings, update } = useSettings()
  const [note, setNote] = useState('')
  const options = qrOptions(settings)

  const save = (list: QrOption[]): void => {
    void update({ paymentQrOptions: saveQrOptions(list) })
  }
  const patch = (id: string, p: Partial<QrOption>): void => save(options.map((o) => (o.id === id ? { ...o, ...p } : o)))

  const pick = async (id: string, kind: 'qr' | 'icon'): Promise<void> => {
    setNote('')
    const result = await window.api.mediaPick(kind, id)
    if (result.error) setNote(result.error)
    else if (result.file) patch(id, { [kind]: result.file })
  }
  const clear = async (id: string, kind: 'qr' | 'icon'): Promise<void> => {
    const old = options.find((o) => o.id === id)?.[kind]
    patch(id, { [kind]: '' })
    if (old) await window.api.mediaRemove(old)
  }
  const add = (): void =>
    save([...options, { id: `opt${Date.now().toString(36)}`, name: 'New option', qr: '', icon: '', note: '', enabled: true }])
  const remove = async (id: string): Promise<void> => {
    const old = options.find((o) => o.id === id)
    save(options.filter((o) => o.id !== id))
    if (old?.qr) await window.api.mediaRemove(old.qr)
    if (old?.icon) await window.api.mediaRemove(old.icon)
  }
  const move = (id: string, direction: -1 | 1): void => {
    const list = [...options]
    const i = list.findIndex((o) => o.id === id)
    const j = i + direction
    if (i < 0 || j < 0 || j >= list.length) return
    ;[list[i], list[j]] = [list[j], list[i]]
    save(list)
  }
  const pickCashIcon = async (): Promise<void> => {
    setNote('')
    const result = await window.api.mediaPick('icon', 'cash')
    if (result.error) setNote(result.error)
    else if (result.file) void update({ paymentCashIcon: result.file })
  }
  const clearCashIcon = async (): Promise<void> => {
    const old = settings.paymentCashIcon
    void update({ paymentCashIcon: '' })
    if (old) await window.api.mediaRemove(old)
  }

  return (
    <>
      <h2 className="group-title">Payment</h2>
      <ToggleRow
        label="Ask how guests will pay"
        hint="Adds a payment screen after the frame is chosen. It only shows when the total is above 0"
        value={settings.askPayment}
        onChange={(v) => update({ askPayment: v })}
      />

      <h2 className="group-title">Cash</h2>
      <ToggleRow label="Cash" value={settings.payCashEnabled} onChange={(v) => update({ payCashEnabled: v })} />
      <TextRow
        label="Cash message"
        hint="Shown when a guest picks cash"
        value={settings.paymentCashNote}
        placeholder="Please pay the staff at the booth."
        onSave={(v) => update({ paymentCashNote: v })}
      />
      <div className="row">
        <div className="row-text">
          <div className="row-label">Cash icon (optional)</div>
          <div className="row-hint">A picture instead of the 💵 emoji. A square picture works best: it is shown in the same size box as every other icon.</div>
        </div>
        <PayIcon icon={settings.paymentCashIcon} emoji="💵" size={64} />
        <button className="chip" onClick={pickCashIcon}>{settings.paymentCashIcon ? 'Replace…' : 'Choose picture…'}</button>
        {settings.paymentCashIcon && <button className="chip" onClick={clearCashIcon}>Remove</button>}
      </div>

      <h2 className="group-title">QR payment options</h2>
      <ToggleRow label="QR payment" hint="Switch off to hide all the QR options below" value={settings.payQrEnabled} onChange={(v) => update({ payQrEnabled: v })} />
      <div className="row-hint" style={{ margin: '4px 0 10px', fontSize: 24 }}>
        An option only shows to guests when it is switched on and has its QR picture.
      </div>

      {options.map((o, i) => (
        <div key={o.id}>
          <div className="cm-group">{o.name}</div>
          <TextRow label="Name" value={o.name} placeholder="GCash" onSave={(v) => patch(o.id, { name: v.trim().slice(0, 24) || o.name })} />
          <ToggleRow label="Show this option" value={o.enabled} onChange={(v) => patch(o.id, { enabled: v })} />
          <div className="row">
            <div className="row-text">
              <div className="row-label">QR picture</div>
              <div className="row-hint">{o.qr ? 'Ready.' : 'Not set up yet: guests will not see this option.'}</div>
            </div>
            {o.qr && <img src={fileUrl(`media/${o.qr}`)} alt="" style={{ height: 90, borderRadius: 10, background: '#fff' }} />}
            <button className="chip" onClick={() => pick(o.id, 'qr')}>{o.qr ? 'Replace…' : 'Choose picture…'}</button>
            {o.qr && <button className="chip" onClick={() => clear(o.id, 'qr')}>Remove</button>}
          </div>
          <div className="row">
            <div className="row-text">
              <div className="row-label">Icon (optional)</div>
              <div className="row-hint">A picture instead of the 📱 emoji. Square works best. It is shown in the same size box as every other icon.</div>
            </div>
            <PayIcon icon={o.icon} emoji="📱" size={64} />
            <button className="chip" onClick={() => pick(o.id, 'icon')}>{o.icon ? 'Replace…' : 'Choose picture…'}</button>
            {o.icon && <button className="chip" onClick={() => clear(o.id, 'icon')}>Remove</button>}
          </div>
          <TextRow
            label="Note"
            hint="Shown under the QR, for example the account name and number"
            value={o.note}
            placeholder="0917 000 0000 · Juan D."
            onSave={(v) => patch(o.id, { note: v.slice(0, 80) })}
          />
          <div className="row">
            <div className="row-text"><div className="row-label">Order and delete</div></div>
            <button className="chip" disabled={i === 0} onClick={() => move(o.id, -1)}>▲ Up</button>
            <button className="chip" disabled={i === options.length - 1} onClick={() => move(o.id, 1)}>▼ Down</button>
            <button className="chip danger" onClick={() => remove(o.id)}>Delete</button>
          </div>
        </div>
      ))}
      <div className="row">
        <div className="row-text">
          <div className="row-label">Add a payment option</div>
          <div className="row-hint">For any other QR wallet or bank you want to offer</div>
        </div>
        <button className="chip" onClick={add}>＋ Add option</button>
      </div>
      {note && <div className="warn">{note}</div>}
    </>
  )
}