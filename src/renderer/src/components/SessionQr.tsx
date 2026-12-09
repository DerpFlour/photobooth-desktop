import { useEffect, useState } from 'react'
import { useSettings } from '../state/settings'
import { QrCode } from './QrCode'

// How big the strip and the clip are drawn in a session's detail window. Both
// get the same size. Smaller when a QR code has to fit beside them.
export function detailBox(r: SessionRecord, withQr: boolean): { width: number; height: number } {
  const maxW = withQr ? 600 : 880
  const maxH = withQr ? 520 : 620
  const k = Math.min(maxW / (r.width || 1), maxH / (r.height || 1))
  return { width: Math.round((r.width || 1) * k), height: Math.round((r.height || 1) * k) }
}

// True when this session has an online link that can be shown as a QR code.
export const hasQr = (r: SessionRecord, cloudEnabled: boolean): boolean => cloudEnabled && !!r.cloud

// The download QR code of a saved session, with its upload status.
export function SessionQr({ record, size = 240 }: { record: SessionRecord; size?: number }): React.JSX.Element | null {
  const { settings } = useSettings()
  const [cloud, setCloud] = useState<CloudInfo | undefined>(record.cloud)

  useEffect(() => {
    setCloud(record.cloud)
    if (!settings.cloudEnabled || !record.cloud) return
    let alive = true
    let timer: number | undefined
    const poll = async (): Promise<void> => {
      try {
        const info = await window.api.cloudStatus(record.id)
        if (!alive) return
        if (info) setCloud(info)
        if (info && info.status !== 'ready') timer = window.setTimeout(poll, 3000)
      } catch (e) {
        console.error('[cloud] status check failed', e)
      }
    }
    void poll()
    return () => {
      alive = false
      if (timer !== undefined) window.clearTimeout(timer)
    }
  }, [record.id, record.cloud?.token, settings.cloudEnabled])

  if (!settings.cloudEnabled || !cloud) return null
  const text =
    cloud.status === 'ready' ? '✓ Scan to download' : cloud.status === 'uploading' ? 'Uploading…' : cloud.status === 'failed' ? 'Not uploaded yet (retrying)' : 'Getting ready…'
  return (
    <div className="qr-block" style={{ margin: 0 }}>
      <div className="qr-card" style={{ padding: 16, borderRadius: 24 }}>
        <QrCode value={cloud.url} size={size} />
      </div>
      <div className={`qr-status ${cloud.status === 'ready' ? 'ok' : 'wait'}`} style={{ fontSize: 26, marginTop: 10 }}>{text}</div>
    </div>
  )
}