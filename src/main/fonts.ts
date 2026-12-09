import { execFile } from 'node:child_process'

// Every font installed on this computer (Windows). Asked from Windows itself the
// first time, then remembered until the app is closed.
let cache: string[] | null = null

export function listFonts(): Promise<string[]> {
  if (cache) return Promise.resolve(cache)
  if (process.platform !== 'win32') return Promise.resolve([])
  const script =
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; ' +
    'Add-Type -AssemblyName System.Drawing; ' +
    '(New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }'
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true, timeout: 20000, maxBuffer: 8 * 1024 * 1024, encoding: 'utf8' },
      (error, stdout) => {
        if (error) {
          console.warn('[fonts] could not list the fonts:', error.message)
          resolve([])
          return
        }
        const names = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
        cache = Array.from(new Set(names)).sort((a, b) => a.localeCompare(b))
        resolve(cache)
      }
    )
  })
}