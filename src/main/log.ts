import { app } from 'electron'
import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

export const logsDir = (): string => join(app.getPath('userData'), 'logs')
const MAX_BYTES = 1_000_000

// Adds a line to the log file. Logging must never be able to crash the booth.
export function writeLog(level: string, message: string): void {
  try {
    mkdirSync(logsDir(), { recursive: true })
    const file = join(logsDir(), 'booth.log')
    // Keep the log small: when it passes about 1 MB, start a fresh one.
    if (existsSync(file) && statSync(file).size > MAX_BYTES) renameSync(file, join(logsDir(), 'booth.old.log'))
    appendFileSync(file, `${new Date().toISOString()} [${level}] ${message}\n`)
  } catch {
    // ignore
  }
}

const format = (value: unknown): string => {
  if (value instanceof Error) return `${value.message}\n${value.stack ?? ''}`
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

// Also copies every console warning and error (from the main program) into the log.
export function hookConsole(): void {
  for (const level of ['warn', 'error'] as const) {
    const original = console[level].bind(console)
    console[level] = (...args: unknown[]): void => {
      writeLog(level.toUpperCase(), args.map(format).join(' '))
      original(...args)
    }
  }
}