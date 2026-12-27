import { AsyncLocalStorage } from 'node:async_hooks'
import { spawn, type SpawnOptions } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { constants, EOL } from 'node:os'
import { parse } from 'node:path'
import { argv } from 'node:process'
import { format, type CallSiteObject } from 'node:util'
import type { Context, ScriptLocation } from './types.ts'
export { Buffer } from 'node:buffer'
export { stat } from 'node:fs/promises'
export { relative, resolve, sep } from 'node:path'
export { env, exit, platform, ppid } from 'node:process'
export { pathToFileURL } from 'node:url'
export { getCallSites, parseArgs, type ParseArgsConfig, type ParseArgsOptionsConfig } from 'node:util'
export { argv, EOL, format, once, parse, readFile, SIGINT, spawn, type CallSiteObject, type SpawnOptions }
const { SIGINT } = constants.signals

enum ANSICode {
  Blue = 94,
  Bold = 1,
  Cyan = 96,
  Dim = 2,
  Green = 92,
  Italic = 3,
  Red = 91,
  RemoveBoldOrDim = 22,
  RemoveColor = 39,
  RemoveItalic = 23,
  Reset = 0,
  Yellow = 93
}

export enum ContextType {
  CLI = 'cli',
  CommandFunction = 'command-function',
  ChildProcess = 'child-process',
  Script = 'script'
}

export enum ExitCode {
  Failure = 1,
  UsageError = 2,
  PermissionDenied = 13,
  NotFound = 127,
  SignalOffset = 128
}

export enum Runtime {
  Bun = 'bun',
  Deno = 'deno',
  Node = 'node'
}

export enum Shell {
  Bash = 'bash',
  CommandPrompt = 'cmd',
  Fish = 'fish',
  Posix = 'sh',
  PowerShell = 'ps',
  Zsh = 'zsh'
}

export class RunError extends Error {
  private static readonly DEFAULT_MESSAGE = `Unhandled error`
  public columnIndex: number | undefined
  public context: Context
  public documentationPath: string | undefined
  public documentationSubject = 'tscli'
  public exitCode = ExitCode.Failure
  public lineIndex: number | undefined

  public constructor(message = RunError.DEFAULT_MESSAGE, lineIndex?: number, columnIndex?: number) {
    super()
    this.columnIndex = columnIndex
    this.context = runner.getStore() as Context
    this.lineIndex = lineIndex
    this.message = message
  }
}

const ANSI_ESCAPE = '\x1b'

export const COLLAPSE_WHITESPACE_REGEX = /\s+/g

export const DOCUMENTATION_URL = 'https://tscli.nerdintheloop.com'

export const ansi = (code: ANSICode) => `${ANSI_ESCAPE}[${code}m`

export const blue = (string: string) => `${ansi(ANSICode.Blue)}${string}${ansi(ANSICode.RemoveColor)}`

export const bold = (string: string) => `${ansi(ANSICode.Bold)}${string}${ansi(ANSICode.RemoveBoldOrDim)}`

export const capitalize = (string: string) => string.charAt(0).toUpperCase() + string.slice(1)

export const collapseWhitespace = (string: string) => string.trim().replace(COLLAPSE_WHITESPACE_REGEX, ' ')

export const cyan = (string: string) => `${ansi(ANSICode.Cyan)}${string}${ansi(ANSICode.RemoveColor)}`

export const dim = (string: string) => `${ansi(ANSICode.Dim)}${string}${ansi(ANSICode.RemoveBoldOrDim)}`

export const getRuntime = () => {
  _runtime ??= parse(argv[0]!).name as Runtime
  return _runtime
}

export const green = (string: string) => `${ansi(ANSICode.Green)}${string}${ansi(ANSICode.RemoveColor)}`

export const hasDenoPermissions = async (values: Record<string, string[]>) =>
  (
    await Promise.all(
      Object.entries(values).map(async ([name, values]) => {
        const descriptor = { name } as Deno.PermissionDescriptor

        if ((await Deno.permissions.query(descriptor)).state === 'granted') return true

        return (
          await Promise.all(
            values.map(async (value) => {
              const key = name === 'env' ? 'variable' : name === 'read' ? 'path' : 'command'
              const descriptor = { name, [key]: value } as Deno.PermissionDescriptor

              return (await Deno.permissions.query(descriptor)).state === 'granted'
            })
          )
        ).every((granted) => granted)
      })
    )
  ).every((granted) => !!granted)

export const indexOfLineAndColumnIndices = (source: string, lineIndex: number, columnIndex: number): number => {
  const lines = source.split(EOL)

  if (lineIndex < 0 || lineIndex >= lines.length) return -1

  if (columnIndex < 0 || columnIndex >= lines[lineIndex]!.length) return -1

  return lines.slice(0, lineIndex).join(EOL).length + columnIndex
}

export const isObject = (value: unknown) => typeof value === 'object' && value !== null && !Array.isArray(value)

export const italic = (string: string) => `${ansi(ANSICode.Italic)}${string}${ansi(ANSICode.RemoveItalic)}`

export const lineAndColumnIndicesOf = (source: string, at: number | string): { columnIndex: number; lineIndex: number } => {
  const startIndex = typeof at === 'number' ? at : source.indexOf(at)

  if (startIndex < 0) return { columnIndex: 0, lineIndex: 0 }

  const before = source.slice(0, startIndex)

  return { columnIndex: startIndex - before.lastIndexOf(EOL) - 1, lineIndex: before.split(EOL).length - 1 }
}

export const callSiteToScriptLocation = (callSite: CallSiteObject | NodeJS.CallSite) => {
  let location: ScriptLocation

  if ((callSite as NodeJS.CallSite).getThis) {
    const cs = callSite as NodeJS.CallSite

    location = { columnIndex: cs.getColumnNumber()! - 1, functionName: cs.getFunctionName()!, lineIndex: cs.getLineNumber()! - 1, scriptPath: cs.getScriptNameOrSourceURL() || '' }
  } else {
    const { columnNumber, functionName, lineNumber, scriptName } = callSite as CallSiteObject

    location = { columnIndex: columnNumber - 1, functionName, lineIndex: lineNumber - 1, scriptPath: scriptName }
  }

  if (location.functionName === 'starDefault' && getRuntime() === Runtime.Bun) location.functionName = 'default'

  if (location.scriptPath.startsWith('file://')) location.scriptPath = new URL(location.scriptPath).pathname

  return location
}

export const readTextFile = async (path: string) => (getRuntime() !== Runtime.Deno || (await hasDenoPermissions({ read: [path] })) ? await readFile(path, { encoding: 'utf8' }) : undefined)

export const red = (string: string) => `${ansi(ANSICode.Red)}${string}${ansi(ANSICode.RemoveColor)}`

export const runner = new AsyncLocalStorage<Context>()

export const spawnAsync = async (command: string, args: string[] = [], options: SpawnOptions = {}) => {
  const childProcess = spawn(command, args, options)
  let stderr = Buffer.alloc(0)
  let stdout = Buffer.alloc(0)

  if (options.stdio) {
    if (options.stdio[1] === 'pipe') childProcess.stdout!.on('data', (buffer: Buffer) => void (stdout = Buffer.concat([stdout, buffer])))
    if (options.stdio[2] === 'pipe') childProcess.stderr!.on('data', (buffer: Buffer) => void (stderr = Buffer.concat([stderr, buffer])))
  }

  const [exitCode, error] = await once(childProcess, 'close')

  return { error, exitCode, stderr, stdout } as { error: unknown; exitCode: number; stderr: Buffer; stdout: Buffer }
}

export const toBuffer = (value: unknown) => (value instanceof Buffer ? value : Buffer.from(typeof value === 'string' ? value : toString(value)))

export const toString = (value: unknown) => (typeof value === 'string' ? (value.trim() === '' ? `"${value}"` : value) : Buffer.isBuffer(value) ? value.toString() : format('%s', value))

export const url = (url: string) => `\x1b]8;;${url}\x1b\\${url}\x1b]8;;\x1b\\`

export const yellow = (string: string) => `${ansi(ANSICode.Yellow)}${string}${ansi(ANSICode.RemoveColor)}`

let _runtime: Runtime | undefined
