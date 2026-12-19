import { useState } from 'react'
import { fileUrl } from '../config/assets'
import { useSettings } from '../state/settings'
import { TextRow } from './SettingRows'

// Admin > Settings > Look & text: the screen guests see while their strip is made.
export function LoadingScreenRows(): React.JSX.Element {
  const { settings, update } = useSettings()
  const [note, setNote] = useState('')

  const choose = async (): Promise<void> => {
    setNote('')
    const result = await window.api.mediaPick('loading', 'gif')
    if (result.error) setNote(result.error)
    else if (result.file) void update({ loadingGif: result.file })
  }
  const useDefault = async (): Promise<void> => {
    const old = settings.loadingGif
    void update({ loadingGif: '' })
    if (old) await window.api.mediaRemove(old)
  }

  return (
    <>
      <h2 className="group-title">Loading screen</h2>
      <TextRow
        label="Loading screen text"
        hint="Shown while the photos are being created"
        value={settings.loadingText}
        placeholder="Creating your photo strip…"
        onSave={(v) => update({ loadingText: v || 'Creating your photo strip…' })}
      />
      <div className="row">
        <div className="row-text">
          <div className="row-label">Loading animation</div>
          <div className="row-hint">An animated GIF (up to 15 MB). {settings.loadingGif ? 'Using your GIF.' : 'Using the built-in bouncing dots.'}</div>
        </div>
        {settings.loadingGif && (
          <img src={fileUrl(`media/${settings.loadingGif}`)} alt="" style={{ height: 80, borderRadius: 12 }} />
        )}
        <button className="chip" onClick={choose}>Choose GIF…</button>
        {settings.loadingGif && <button className="chip" onClick={useDefault}>Default</button>}
      </div>
      {note && <div className="warn">{note}</div>}
    </>
  )
}