const AnsiCode = {
  Bold: 1,
  BrightBlue: 94,
  BrightCyan: 96,
  BrightGreen: 92,
  BrightRed: 91,
  BrightYellow: 93,
  RemoveBold: 22,
  RemoveColor: 39
} as const

type AnsiCode = (typeof AnsiCode)[keyof typeof AnsiCode]

export const Icon = {
  Error: '✘',
  Info: '•',
  Success: '✔',
  Wait: '⏳︎'
} as const

export type Icon = (typeof Icon)[keyof typeof Icon]

const ansi = (code: AnsiCode) => `\x1b[${code}m`

export const blue = (string: string) => `${ansi(AnsiCode.BrightBlue)}${string}${ansi(AnsiCode.RemoveColor)}`

export const bold = (string: string) => `${ansi(AnsiCode.Bold)}${string}${ansi(AnsiCode.RemoveBold)}`

export const green = (string: string) => `${ansi(AnsiCode.BrightGreen)}${string}${ansi(AnsiCode.RemoveColor)}`

export const red = (string: string) => `${ansi(AnsiCode.BrightRed)}${string}${ansi(AnsiCode.RemoveColor)}`

export const yellow = (string: string) => `${ansi(AnsiCode.BrightYellow)}${string}${ansi(AnsiCode.RemoveColor)}`
