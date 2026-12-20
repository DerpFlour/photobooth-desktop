import { fileUrl } from './config/assets'

// The booth's sound effects. Every sound has a built-in version made on the
// spot (no files needed). The admin can replace any of them with an MP3, WAV
// or OGG file, switch one off, switch all sounds off, or change the volume.

export type SoundEvent = 'click' | 'screen' | 'tick' | 'shutter' | 'popup' | 'loading' | 'done' | 'resize'

export const SOUND_EVENTS: { id: SoundEvent; label: string; hint: string }[] = [
  { id: 'click', label: 'Button tap', hint: 'Every time a button is pressed' },
  { id: 'screen', label: 'Screen change', hint: 'When the booth moves to the next screen' },
  { id: 'tick', label: 'Countdown beep', hint: 'Each number of the photo countdown' },
  { id: 'shutter', label: 'Shutter', hint: 'The moment a photo is taken' },
  { id: 'popup', label: 'Pop-up message', hint: 'When a message or question box appears' },
  { id: 'loading', label: 'Loading', hint: 'Repeats while the photos are being created' },
  { id: 'done', label: 'Photos ready', hint: 'When the strip is finished' },
  { id: 'resize', label: 'Sticker resize', hint: 'A tape-measure style tick while a sticker is made bigger or smaller' }
]

type Config = { enabled: boolean; volume: number; files: Record<string, string> }
let config: Config = { enabled: true, volume: 0.7, files: {} }
let ctx: AudioContext | null = null
let master: GainNode | null = null
const buffers = new Map<string, Promise<AudioBuffer | null>>()
const loops = new Map<SoundEvent, () => void>()

const FILE_NAME = /^sound-[a-z0-9]{1,20}-[0-9a-f]{8}\.(mp3|wav|ogg|m4a)$/i

// The admin's own sounds: event -> file name, or 'off'.
export function parseSoundFiles(json: string): Record<string, string> {
  const out: Record<string, string> = {}
  try {
    const raw = JSON.parse(json || '{}') as Record<string, unknown>
    for (const [event, value] of Object.entries(raw)) {
      if (typeof value === 'string' && (value === 'off' || FILE_NAME.test(value))) out[event] = value
    }
  } catch {
    /* ignore: the built-in sounds are used */
  }
  return out
}

export function configureSound(s: { soundEnabled: boolean; soundVolume: number; soundFiles: string }): void {
  config = {
    enabled: s.soundEnabled,
    volume: Math.min(1, Math.max(0, s.soundVolume / 100)),
    files: parseSoundFiles(s.soundFiles)
  }
  if (master) master.gain.value = config.volume
  if (!config.enabled) for (const stop of [...loops.values()]) stop()
}

function audio(): { c: AudioContext; out: GainNode } {
  if (!ctx) {
    ctx = new AudioContext()
    master = ctx.createGain()
    master.gain.value = config.volume
    master.connect(ctx.destination)
  }
  if (ctx.state === 'suspended') void ctx.resume()
  return { c: ctx, out: master as GainNode }
}

// --- the built-in sounds -----------------------------------------------------

function tone(c: AudioContext, out: AudioNode, freq: number, at: number, dur: number, type: OscillatorType, peak: number, endFreq?: number): void {
  const osc = c.createOscillator()
  const gain = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, at + dur)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  osc.connect(gain)
  gain.connect(out)
  osc.start(at)
  osc.stop(at + dur + 0.02)
}

function noise(c: AudioContext, out: AudioNode, at: number, dur: number, peak: number): void {
  const buffer = c.createBuffer(1, Math.max(1, Math.floor(c.sampleRate * dur)), c.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = c.createBufferSource()
  src.buffer = buffer
  const filter = c.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.value = 2200
  const gain = c.createGain()
  gain.gain.setValueAtTime(peak, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + dur)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(out)
  src.start(at)
}

const SYNTH: Record<SoundEvent, (c: AudioContext, out: AudioNode, t: number) => void> = {
  click: (c, o, t) => tone(c, o, 1400, t, 0.05, 'triangle', 0.25, 700),
  screen: (c, o, t) => {
    tone(c, o, 500, t, 0.12, 'sine', 0.25, 800)
    tone(c, o, 800, t + 0.08, 0.14, 'sine', 0.2, 1000)
  },
  tick: (c, o, t) => tone(c, o, 880, t, 0.12, 'sine', 0.35),
  shutter: (c, o, t) => {
    noise(c, o, t, 0.06, 0.5)
    tone(c, o, 2400, t, 0.03, 'square', 0.12)
    noise(c, o, t + 0.07, 0.05, 0.3)
  },
  popup: (c, o, t) => {
    tone(c, o, 880, t, 0.18, 'sine', 0.3)
    tone(c, o, 1320, t + 0.1, 0.28, 'sine', 0.25)
  },
  loading: (c, o, t) => [440, 554, 659, 554].forEach((f, i) => tone(c, o, f, t + i * 0.18, 0.22, 'sine', 0.12)),
  done: (c, o, t) => [523, 659, 784, 1047].forEach((f, i) => tone(c, o, f, t + i * 0.11, 0.28, 'triangle', 0.3)),
  // a short, dry tick, like the ratchet of a tape measure
  resize: (c, o, t) => {
    tone(c, o, 2800, t, 0.018, 'square', 0.14, 1700)
    noise(c, o, t, 0.012, 0.22)
  }
}

// --- the admin's own files -----------------------------------------------------

function loadBuffer(c: AudioContext, file: string): Promise<AudioBuffer | null> {
  let p = buffers.get(file)
  if (!p) {
    p = fetch(fileUrl(`media/${file}`))
      .then((r) => {
        if (!r.ok) throw new Error(`status ${r.status}`)
        return r.arrayBuffer()
      })
      .then((b) => c.decodeAudioData(b))
      .catch((e) => {
        console.warn('[sound] could not load', file, e)
        return null
      })
    buffers.set(file, p)
  }
  return p
}

async function playFile(c: AudioContext, out: AudioNode, file: string, loop: boolean, event: SoundEvent): Promise<(() => void) | null> {
  const buffer = await loadBuffer(c, file)
  if (!buffer) {
    SYNTH[event](c, out, c.currentTime) // the file can't be read: use the built-in sound
    return null
  }
  const src = c.createBufferSource()
  src.buffer = buffer
  src.loop = loop
  src.connect(out)
  src.start()
  return () => {
    try {
      src.stop()
    } catch {
      /* already stopped */
    }
  }
}

// --- playing ---------------------------------------------------------------------

export function playSound(event: SoundEvent): void {
  if (!config.enabled || config.volume <= 0) return
  const custom = config.files[event]
  if (custom === 'off') return
  try {
    const { c, out } = audio()
    if (custom) void playFile(c, out, custom, false, event)
    else SYNTH[event](c, out, c.currentTime)
  } catch (e) {
    console.warn('[sound] could not play', event, e)
  }
}

// Starts a sound that repeats until stopLoop() (the loading screen).
export function startLoop(event: SoundEvent): void {
  if (loops.has(event) || !config.enabled || config.volume <= 0) return
  const custom = config.files[event]
  if (custom === 'off') return
  try {
    const { c, out } = audio()
    if (custom) {
      let stopped = false
      let stopFile: (() => void) | null = null
      loops.set(event, () => {
        stopped = true
        stopFile?.()
        loops.delete(event)
      })
      void playFile(c, out, custom, true, event).then((stop) => {
        if (stopped) stop?.()
        else stopFile = stop
      })
      return
    }
    SYNTH[event](c, out, c.currentTime)
    const timer = window.setInterval(() => SYNTH[event](c, out, c.currentTime), 1400)
    loops.set(event, () => {
      window.clearInterval(timer)
      loops.delete(event)
    })
  } catch (e) {
    console.warn('[sound] could not loop', event, e)
  }
}

export function stopLoop(event: SoundEvent): void {
  loops.get(event)?.()
}