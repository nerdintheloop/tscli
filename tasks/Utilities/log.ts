import type { CommandFunctionContext } from '@nerdintheloop/tscli'
import { EOL } from 'node:os'
import { format } from 'node:path'

export type LogTaskFunctionArguments = {
  error?: boolean
  message: string
  success?: boolean
  wait?: boolean
}

export const AnsiCode = {
  Bold: 1,
  Dim: 2,
  BrightBlue: 94,
  BrightCyan: 96,
  BrightGreen: 92,
  BrightRed: 91,
  BrightYellow: 93,
  RemoveBoldDim: 22,
  RemoveColor: 39,
} as const

export type AnsiCode = (typeof AnsiCode)[keyof typeof AnsiCode]

export const LogMessageIcon = {
  Error: '✘',
  Info: '•',
  Success: '✔',
  Wait: '⏳︎',
} as const

export type LogMessageIcon = (typeof LogMessageIcon)[keyof typeof LogMessageIcon]

const ansi = (code: AnsiCode) => `\x1b[${code}m`

export const blue = (string: string) => `${ansi(AnsiCode.BrightBlue)}${string}${ansi(AnsiCode.RemoveColor)}`

export const bold = (string: string) => `${ansi(AnsiCode.Bold)}${string}${ansi(AnsiCode.RemoveBoldDim)}`

export const cyan = (string: string) => `${ansi(AnsiCode.BrightCyan)}${string}${ansi(AnsiCode.RemoveColor)}`

export const dim = (string: string) => `${ansi(AnsiCode.Dim)}${string}${ansi(AnsiCode.RemoveBoldDim)}`

export const green = (string: string) => `${ansi(AnsiCode.BrightGreen)}${string}${ansi(AnsiCode.RemoveColor)}`

export const red = (string: string) => `${ansi(AnsiCode.BrightRed)}${string}${ansi(AnsiCode.RemoveColor)}`

export const yellow = (string: string) => `${ansi(AnsiCode.BrightYellow)}${string}${ansi(AnsiCode.RemoveColor)}`

export default ({ error, message, success, wait }: LogTaskFunctionArguments, { script }: CommandFunctionContext) => {
  const icon = error ? LogMessageIcon.Error : success ? LogMessageIcon.Success : wait ? LogMessageIcon.Wait : LogMessageIcon.Info
  let prefix = (error ? red : success ? green : wait ? yellow : blue)(`${icon} pod `)

  message ||= ''

  if (typeof message !== 'string') message = format(message)

  const output = `${
    prefix
      ? (message as string)
          .split(EOL)
          .map((line) => `${prefix}${line}`)
          .join(EOL)
      : message
  }${EOL}`

  if (script?.capture.output) return script?.capture.output === 'buffers' ? { stdout: Buffer.from(output) } : output

  process[error ? 'stderr' : 'stdout'].write(output)
}
