import {
  CLIConfigurationError,
  EmptyConfigurationFunctionNameError,
  IncorrectRuntimeError,
  InvalidConfigurationFunctionError,
  InvalidConfigurationFunctionNameError,
  InvalidConfigurationKeyError,
  InvalidConfigurationValueError
} from './cli-configuration.ts'
import { CommandError, InvalidCommandNameError } from './commands.ts'
import { InvalidCaptureKeyError, InvalidCaptureObjectError, InvalidCaptureValueError, ScriptError } from './scripts.ts'
import {
  blue,
  bold,
  ContextType,
  cyan,
  dim,
  DOCUMENTATION_URL,
  EOL,
  getRuntime,
  indexOfLineAndColumnIndices,
  italic,
  lineAndColumnIndicesOf,
  parse,
  readTextFile,
  red,
  relative,
  RunError,
  yellow
} from './shared.ts'
import type { CommandFunctionContext, CommandSequenceContext, ScriptContext, ScriptLocation } from './types.ts'

type ErrorWithCode = Error & { code: string }

const ABORT_ERROR_CODE = 'ABORT_ERR'

const composeErrorLocationPath = (location: ScriptLocation, index = 0) => {
  const { columnIndex, functionName, lineIndex, scriptPath } = location
  const functionNameColor = index === 0 ? bold : dim

  return `${dim('at')} ${functionNameColor(italic(functionName))} ${dim('(')}${cyan(scriptPath)}${dim(':')}${yellow(String(lineIndex + 1))}${dim(':')}${yellow(String(columnIndex + 1))}${dim(')')}`
}

export const composeExternalErrorMessage = (error: Error) => {
  const { stack } = error
  let output: string

  if (stack) {
    const type = stack.slice(0, stack.indexOf(':') + 1)
    output = stack
      .split(EOL)
      .map((line, index) => (index === 0 ? line.replace(type, bold(red(type))) : dim(italic(line))))
      .join(EOL)
  } else output = error.toString()

  return output + EOL
}

export const composeRunErrorMessage = async (error: RunError) => {
  const { cause, context, documentationPath, documentationSubject, message } = error
  const { path } = context
  const cliContext = path.find(({ type }) => type === ContextType.CLI) as CommandSequenceContext
  const scriptContexts = path.filter(({ type }) => type === ContextType.Script) as ScriptContext[]
  const locations: ScriptLocation[] = []
  const sections: string[] = []
  let header = `${bold(red('Error:'))} ${message}`

  if (error instanceof InvalidConfigurationValueError || error instanceof InvalidCaptureValueError) {
    const { key } = error

    if (error instanceof InvalidConfigurationValueError) {
      switch (key) {
        case 'env':
          header += `. An object containing environment variable strings is expected.`
          break

        case 'functions':
          header += `. An object containing functions is expected.`
          break

        case 'preserveEnv':
        case 'processExit':
          header += `. A boolean value is expected.`
          break

        case 'runtime':
          header += `. Specify ${bold('bun')}, ${bold('deno')} or ${bold('node')}.`
          break

        case 'runtimeFlags':
          header += `. A string of ${bold(getRuntime())} runtime flags is expected.`
          break
      }
    } else {
      switch (key) {
        case 'errors':
        case 'input':
          header += `. A boolean value is expected.`
          break

        case 'output':
          header += `. Either 'buffers', 'json', 'text' or a boolean value is expected.`
          break
      }
    }
  }

  for (const scriptContext of scriptContexts) {
    const { entrypoint } = scriptContext
    let location = { ...entrypoint, functionName: 'tscli.$', scriptSource: await readTextFile(entrypoint.scriptPath) }

    if (location.scriptSource) {
      if (error.columnIndex !== undefined && error.lineIndex !== undefined) {
        location.columnIndex = error.columnIndex
        location.lineIndex += error.lineIndex
      } else {
        const contextIndex = path.indexOf(scriptContext)

        if (error instanceof ScriptError) {
          if (error instanceof InvalidCaptureKeyError || error instanceof InvalidCaptureObjectError || error instanceof InvalidCaptureValueError) {
            let { columnIndex, lineIndex, scriptSource } = location
            let scriptIndex = scriptSource.indexOf('.capture(', indexOfLineAndColumnIndices(scriptSource, lineIndex, columnIndex))

            if (error instanceof InvalidCaptureKeyError || error instanceof InvalidCaptureValueError) {
              const { key } = error
              let scriptKeyIndex = [`${key}:`, `'${key}':`, `"${key}":`].map((string) => scriptSource.indexOf(string, scriptIndex)).find((index) => index > -1)

              if (scriptKeyIndex) scriptIndex = scriptKeyIndex
            }

            location = { ...location, ...lineAndColumnIndicesOf(scriptSource, scriptIndex) }
          }
        } else {
          let commandName: string | undefined

          if (contextIndex > 0) commandName = (path[contextIndex - 1] as CommandFunctionContext).command.name
          else if (error instanceof CommandError) commandName = error.command

          if (commandName) {
            const { command } = scriptContext.commandSequence.flat().find((context) => context.command.name === commandName)!

            location.columnIndex = command.columnIndex
            location.lineIndex += command.lineIndex
          }
        }
      }
    }

    locations.push(location)
  }

  if (cliContext) {
    const { entrypoint } = cliContext
    let location = { ...entrypoint, functionName: 'tscli', scriptSource: await readTextFile(entrypoint.scriptPath) }

    if (location.scriptSource) {
      if (error.columnIndex !== undefined && error.lineIndex !== undefined) {
        location.columnIndex = error.columnIndex
        location.lineIndex += error.lineIndex
      } else {
        const contextIndex = path.indexOf(cliContext)

        if (error instanceof CLIConfigurationError) {
          let { columnIndex, lineIndex, scriptSource } = location
          let scriptIndex = scriptSource.indexOf('.set(', indexOfLineAndColumnIndices(scriptSource, lineIndex, columnIndex))

          if (error instanceof EmptyConfigurationFunctionNameError || error instanceof InvalidConfigurationFunctionError || error instanceof InvalidConfigurationFunctionNameError) {
            const scriptFunctionsIndex = [`functions:`, `'functions':`, `"functions":`].map((string) => scriptSource.indexOf(string, scriptIndex)).find((index) => index > -1)

            if (scriptFunctionsIndex) {
              scriptIndex = scriptFunctionsIndex

              if (error instanceof InvalidConfigurationFunctionError || error instanceof InvalidConfigurationFunctionNameError) {
                const { name } = InvalidConfigurationFunctionNameError
                const scriptFunctionNameIndex = [`${name}:`, `'${name}':`, `"${name}":`].map((string) => scriptSource.indexOf(string, scriptIndex)).find((index) => index > -1)

                if (scriptFunctionNameIndex) scriptIndex = scriptFunctionNameIndex
              }
            }
          } else if (error instanceof IncorrectRuntimeError || error instanceof InvalidConfigurationKeyError || error instanceof InvalidConfigurationValueError) {
            const key = error instanceof IncorrectRuntimeError ? 'runtime' : error.key
            const scriptKeyIndex = [`${key}:`, `'${key}':`, `"${key}":`].map((string) => scriptSource.indexOf(string, scriptIndex)).find((index) => index > -1)

            if (scriptKeyIndex) scriptIndex = scriptKeyIndex
          }

          location = { ...location, ...lineAndColumnIndicesOf(scriptSource, scriptIndex) }
        } else if (contextIndex > 0 && (scriptContexts.length > 0 || !(error instanceof InvalidCommandNameError))) {
          const commandDefinition = (path[contextIndex - 1] as CommandFunctionContext).definition

          if (commandDefinition) {
            location.columnIndex = commandDefinition.columnIndex
            location.lineIndex += commandDefinition.lineIndex
          }
        }
      }
    }

    locations.push(location)
  }

  if (cause instanceof Error && cause.stack && Array.isArray(cause.stack) && cause.stack.length > 0) {
    locations.unshift({ ...cause.stack[0], scriptSource: await readTextFile(cause.stack[0].scriptPath) })
  }

  sections.push(`${header}${EOL}${locations.map((location, index) => `      ${composeErrorLocationPath(location, index)}`).join(EOL)}`)

  const snippetLocations = locations.filter(({ scriptSource }) => !!scriptSource)

  if (snippetLocations.length > 0) {
    const cliDirectoryPath = parse(snippetLocations.at(-1)?.scriptPath!).dir

    for (const { lineIndex, scriptPath, scriptSource } of snippetLocations) {
      const lines = []
      const sourceLines = scriptSource!.split(EOL)
      let beginLineIndex = Math.max(lineIndex - 4, 0)
      let endLineIndex = Math.min(lineIndex + 4, sourceLines.length - 1)

      if (snippetLocations.length > 0) lines.push(cyan(`${relative(cliDirectoryPath, scriptPath)}:`))

      while (sourceLines[beginLineIndex]!.trim() === '') beginLineIndex++
      while (sourceLines[endLineIndex]!.trim() === '') endLineIndex--

      const lineNumberColumnWidth = String(endLineIndex).length

      for (let i = beginLineIndex; i <= endLineIndex; i++) {
        const lineNumberLabel = String(i + 1).padEnd(lineNumberColumnWidth)

        lines.push(` ${bold(i === lineIndex ? red(lineNumberLabel) : lineNumberLabel)} | ${(i === lineIndex ? red : dim)(sourceLines[i]!)}`)
      }

      sections.push(lines.join(EOL))
    }
  }

  sections.push(`Learn more about ${documentationSubject} at ${blue(`${DOCUMENTATION_URL}${documentationPath ? `/${documentationPath}` : ''}`)}`)

  return `${sections.join(EOL.repeat(2))}${EOL}`
}

export const isAbortError = (error: unknown) => error instanceof Error && (error as ErrorWithCode).code === ABORT_ERROR_CODE
