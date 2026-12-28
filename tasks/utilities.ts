import { cp as _cp, mkdir as _mkdir, rm } from 'node:fs/promises'
import { EOL } from 'node:os'
import { parse, resolve } from 'node:path'
import { chdir, cwd } from 'node:process'
import { format } from 'node:util'
import { type CommandFunctionContext } from '../source/index.ts'
import { blue, green, Icon, red, yellow } from './shared.ts'

type CDCommandArguments = {
  path?: string
}

type FileSystemFunctionArguments = {
  paths?: string[]
}

type LogTaskFunctionArguments = {
  error?: boolean
  message: string
  success?: boolean
  wait?: boolean
}

const LOG_LABEL = 'tscli'

export const cd = async ({ path }: CDCommandArguments, context: CommandFunctionContext) => {
  if (!path) {
    context.printHelp()
    return 1
  }

  // TODO: Project restriction and error handling
  chdir(resolve(cwd(), path))
}

export const cp = async ({ paths }: FileSystemFunctionArguments, context) => {
  if (paths && paths.length > 1) {
    const currentDirectoryPath = cwd()
    const destinationPath = resolve(currentDirectoryPath, paths.pop()!)
    const destinationIsDirectory = await isDirectory(destinationPath)

    await Promise.all(
      paths.map(async (path) => {
        const sourcePath = resolve(currentDirectoryPath, path)
        const destinationFilePath = destinationIsDirectory ? resolve(destinationPath, parse(sourcePath).base) : destinationPath

        await _cp(sourcePath, destinationFilePath, {
          force: true,
          recursive: true
        })
      })
    )
  }
}

const isDirectory = async (path: string): Promise<boolean> => {
  try {
    return (await Bun.file(path).stat()).isDirectory()
  } catch {
    return false
  }
}

export const log = ({ error, message, success, wait }: LogTaskFunctionArguments) => {
  const icon = error ? Icon.Error : success ? Icon.Success : wait ? Icon.Wait : Icon.Info
  let prefix = (error ? red : success ? green : wait ? yellow : blue)(`${icon} ${LOG_LABEL} `)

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

  process[error ? 'stderr' : 'stdout'].write(output)
}

export const mkdir = async ({ paths }: FileSystemFunctionArguments) => {
  if (paths) {
    const currentDirectoryPath = cwd()

    await Promise.all(paths.map((path) => _mkdir(resolve(currentDirectoryPath, path), { recursive: true })))
  }
}

export const rmdir = async ({ paths }: FileSystemFunctionArguments) => {
  if (paths) {
    const currentDirectoryPath = cwd()

    await Promise.all(
      paths.map((path) =>
        rm(resolve(currentDirectoryPath, path), {
          force: true,
          recursive: true
        })
      )
    )
  }
}
