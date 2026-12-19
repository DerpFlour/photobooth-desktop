import { useState } from 'react'
import { parseSoundFiles, playSound, SOUND_EVENTS, SoundEvent } from '../audio'
import { useSettings } from '../state/settings'

// Admin > Settings > Sound: test, replace or switch off each sound.
export function SoundRows(): React.JSX.Element {
  const { settings, update } = useSettings()
  const [note, setNote] = useState('')
  const files = parseSoundFiles(settings.soundFiles)

  const save = (next: Record<string, string>): void => {
    void update({ soundFiles: Object.keys(next).length > 0 ? JSON.stringify(next) : '' })
  }
  const choose = async (event: SoundEvent): Promise<void> => {
    setNote('')
    const result = await window.api.mediaPick('sound', event)
    if (result.error) setNote(result.error)
    else if (result.file) save({ ...files, [event]: result.file })
  }
  const useDefault = async (event: SoundEvent): Promise<void> => {
    const old = files[event]
    const next = { ...files }
    delete next[event]
    save(next)
    if (old && old !== 'off') await window.api.mediaRemove(old)
  }
  const switchOff = async (event: SoundEvent): Promise<void> => {
    const old = files[event]
    save({ ...files, [event]: 'off' })
    if (old && old !== 'off') await window.api.mediaRemove(old)
  }

  return (
    <>
      {note && <div className="warn">{note}</div>}
      {SOUND_EVENTS.map((e) => {
        const value = files[e.id]
        const off = value === 'off'
        return (
          <div className="row" key={e.id}>
            <div className="row-text">
              <div className="row-label">{e.label}</div>
              <div className="row-hint">
                {e.hint} · {off ? 'Off' : value ? 'Your own file' : 'Built-in sound'}
              </div>
            </div>
            <button className="chip" disabled={off} onClick={() => playSound(e.id)}>▶ Test</button>
            <button className="chip" onClick={() => choose(e.id)}>Choose file…</button>
            {value && <button className="chip" onClick={() => useDefault(e.id)}>Default</button>}
            <button
              className={`switch ${off ? '' : 'on'}`}
              onClick={() => (off ? useDefault(e.id) : switchOff(e.id))}
              aria-label={`${e.label} on or off`}
            >
              <span />
            </button>
          </div>
        )
      })}
    </>
  )
}