import { CommandExitedError, runCommandSequence } from './commands.ts'
import { composeRunErrorMessage, isAbortError } from './errors.ts'
import { bold, capitalize, ExitCode, format, isObject, RunError, runner, SIGINT, toBuffer, toString } from './shared.ts'
import type { CLIContext, CommandContext, CommandFunctionContext, CommandOutputStreams, ScriptCaptureArguments, ScriptContext, ScriptResult } from './types.ts'

export enum ScriptCaptureKey {
  Errors = 'errors',
  Input = 'input',
  Output = 'output'
}

export enum ScriptOutputType {
  Buffers = 'buffers',
  JSON = 'json',
  Text = 'text'
}

export class ScriptError extends RunError {
  public override documentationPath = 'scripts'
  public override documentationSubject = 'scripts'

  public constructor(message: string) {
    super(message)
  }
}

export class EmptyScriptError extends ScriptError {
  private static readonly MESSAGE = `Empty script`

  public constructor() {
    super(EmptyScriptError.MESSAGE)
  }
}

export class InvalidCaptureKeyError extends ScriptError {
  private static readonly MESSAGE_TEMPLATE = `Invalid script capturing value: ${bold('%s')}. Only ${bold('errors')}, ${bold('input')} and/or ${bold('output')} are expected.`
  public key: string

  public constructor(key: string) {
    super(format(InvalidCaptureKeyError.MESSAGE_TEMPLATE, key))
    this.key = key
  }
}

export class InvalidCaptureObjectError extends ScriptError {
  private static readonly MESSAGE = `Invalid script capturing value. An object containing values for ${bold('errors')}, ${bold('input')} and/or ${bold('output')} is expected.`

  public constructor() {
    super(InvalidCaptureObjectError.MESSAGE)
  }
}

export class InvalidCaptureValueError extends ScriptError {
  private static readonly MESSAGE_TEMPLATE = `Invalid script ${bold('%s')} capturing value`
  public key: string

  public constructor(key: string) {
    super(format(InvalidCaptureValueError.MESSAGE_TEMPLATE, key))

    this.key = key

    switch (key) {
      case 'errors':
      case 'input':
        this.message += `. A boolean value is expected.`
        break

      case 'output':
        this.message += `. Either 'buffers', 'json', 'text' or a boolean value is expected.`
        break
    }
  }
}

export class OrphanedScriptError extends ScriptError {
  private static readonly MESSAGE = `Scripts must be run inside of command functions`

  public constructor() {
    super(OrphanedScriptError.MESSAGE)
  }
}

export const runScript = async (context: ScriptContext, capture: boolean, captureArguments: ScriptCaptureArguments | undefined, resolve: (exitCode: ScriptResult) => void) => {
  const parentCommandContext = runner.getStore() as CommandFunctionContext | undefined
  let failedCommandContexts: CommandContext[] | undefined
  let result: ScriptResult = { exitCode: 0 }
  let uncapturedError: unknown

  await runner.run(context, async () => {
    try {
      if (!parentCommandContext) throw new OrphanedScriptError()

      context.path.push(...parentCommandContext.path)

      if (context.source.trim() === '') throw new EmptyScriptError()

      if (capture) {
        context.captureErrors = 'first'
        context.captureOutput = true
      }

      if (captureArguments !== undefined) {
        if (isObject(captureArguments)) {
          const scriptCaptureKeys = Object.values(ScriptCaptureKey)

          for (const [key, value] of Object.entries(captureArguments)) {
            if (scriptCaptureKeys.includes(key as ScriptCaptureKey)) {
              if (typeof value === 'boolean') context[`capture${capitalize(key)}` as 'captureErrors' | 'captureInput' | 'captureOutput'] = value
              else if (key === ScriptCaptureKey.Output && [ScriptOutputType.Buffers, ScriptOutputType.JSON, ScriptOutputType.Text].includes(value as ScriptOutputType)) context.captureOutput = value
              else throw new InvalidCaptureValueError(key)
            } else throw new InvalidCaptureKeyError(key)
          }
        } else throw new InvalidCaptureObjectError()
      }

      const { exitCode, failed } = await runCommandSequence(context)

      failedCommandContexts = failed
      if (!result.exitCode) result.exitCode = exitCode
    } catch (e) {
      if (e instanceof RunError) uncapturedError = e
      else if (context.captureErrors === true) {
        result.errors ??= []
        result.errors.push(e)
      } else if (context.captureErrors === 'first' && !result.error) result.error = e
      else uncapturedError = e
    }
  })

  if (uncapturedError && result.exitCode === ExitCode.SignalOffset + SIGINT && isAbortError(uncapturedError)) uncapturedError = undefined

  if (!uncapturedError && failedCommandContexts && failedCommandContexts.length > 0) {
    if (!result.exitCode) result.exitCode = failedCommandContexts[0]?.exitCode ?? ExitCode.Failure

    uncapturedError = failedCommandContexts.find(({ error }) => error instanceof RunError)?.error

    if (!uncapturedError) {
      if (context.captureErrors) {
        const errors = failedCommandContexts.filter(({ error }) => !!error).map(({ error }) => error)

        if (errors.length > 0) {
          if (context.captureErrors === true) {
            result.errors ??= []
            result.errors.push(...errors)
          } else {
            const [firstError, ...otherErrors] = errors

            if (result.error) uncapturedError = firstError
            else {
              result.error = firstError

              if (otherErrors.length > 0) uncapturedError = otherErrors[0]
            }

            if (uncapturedError) {
              const runError = new RunError()

              runError.cause = uncapturedError
              runError.context = failedCommandContexts.find((context) => context.error === uncapturedError)!
              if (uncapturedError instanceof Error) runError.message = uncapturedError.message

              uncapturedError = runError
            }
          }
        }
      } else {
        const firstFailedContext = failedCommandContexts[0]!
        let runError

        if (firstFailedContext.error) {
          runError = new RunError()
          runError.cause = firstFailedContext.error
          if (firstFailedContext.error instanceof Error) runError.message = firstFailedContext.error.message
        } else runError = new CommandExitedError(firstFailedContext.command.name, firstFailedContext, firstFailedContext.exitCode!)

        runError.context = firstFailedContext

        uncapturedError = runError
      }
    }
  }

  if (uncapturedError) {
    let runError = uncapturedError instanceof RunError ? uncapturedError : undefined

    if (!runError) {
      runError = new RunError()
      runError.context = context
      if (uncapturedError instanceof Error) runError.message = uncapturedError.message
    }

    process.stderr.write(await composeRunErrorMessage(runError))

    if (parentCommandContext) {
      const cliContext = context.path.at(-1) as CLIContext

      if (!cliContext.abortController.signal.aborted) cliContext.abortController.abort()
    }

    process.exit(result.exitCode || runError.exitCode)
  }

  const { captureOutput, commandSequence } = context

  if (captureOutput) {
    const commands = commandSequence.flat()

    if (captureOutput === true) result.commands = commands
    else {
      const stderr: unknown[] = []
      const stdout: unknown[] = []

      for (const { output } of commands) {
        if (output) {
          if (isObject(output) && (Object.hasOwn(output, 'stderr') || Object.hasOwn(output, 'stdout'))) {
            if (stderr) stderr.push((output as CommandOutputStreams).stderr)
            if (stdout) stdout.push((output as CommandOutputStreams).stdout)
          } else stdout.push(output)
        }
      }

      if (captureOutput === ScriptOutputType.Buffers) {
        result.stderr = Buffer.concat(stderr.map((item: unknown) => toBuffer(item)))
        result.stdout = Buffer.concat(stderr.map((item: unknown) => toBuffer(item)))
      } else {
        const stderrString = stderr.map((item) => toString(item)).join('')
        const stdoutStrings = stdout.map((item) => toString(item))

        if (captureOutput === ScriptOutputType.JSON) {
          let json: JSON | JSON[] = []

          for (const stdoutString of stdoutStrings) {
            try {
              json.push(JSON.parse(stdoutString))
            } catch (error) {
              process.stderr.write(toString(error))
              break
            }
          }

          if (json.length === 1) json = json[0]!

          result.json = json as JSON

          if (stderrString.length > 0) process.stderr.write(stderrString)
        } else if (captureOutput === ScriptOutputType.Text) {
          result.stderr = stderrString
          result.stdout = stdoutStrings.join('')
        }
      }
    }
  }

  if ((result.error || result.errors) && !result.exitCode) result.exitCode === ExitCode.Failure

  resolve(result)
}
