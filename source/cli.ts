import { configureCLI } from './cli-configuration.ts'
import { parseCLIDefinition } from './cli-definition.ts'
import { CommandExitedError, runCommandSequence } from './commands.ts'
import { composeRunErrorMessage, isAbortError } from './errors.ts'
import { composeCLIHelp, HELP_PARSE_ARGS_OPTION } from './help.ts'
import { argv, exit, ExitCode, parseArgs, RunError, runner, SIGINT, type ParseArgsOptionsConfig } from './shared.ts'
import { composeShellCommands } from './shell.ts'
import type { CLIConfiguration, CLIContext, CLIFlags } from './types.ts'
export type * from './types.ts'

const SHELL_PARSE_ARGS_OPTION: ParseArgsOptionsConfig = {
  shell: {
    type: 'boolean',
    short: 's'
  }
}

export class CLIFlagsError extends RunError {
  public override documentationPath = 'cli-flags'
  public override documentationSubject = 'CLI flags'
  public override exitCode = ExitCode.UsageError

  public constructor(message: string) {
    super(message)
  }
}

export const runCLI = async (context: CLIContext, configuration: CLIConfiguration | undefined, resolve: (exitCode: number) => void) => {
  const { abortController } = context
  const { signal } = abortController
  let exitCode = 0
  let runError: RunError | undefined

  await runner.run(context, async () => {
    try {
      const { commandDefinitions, shellAliases } = parseCLIDefinition(context.source)

      context.commandDefinitions = commandDefinitions

      if (shellAliases !== undefined) context.shellAliases = shellAliases

      if (configuration !== undefined) configureCLI(configuration, context)

      const [, , ...commandValues] = argv as [string, string, ...string[]]
      const flagValues = []

      if (commandValues.length > 0) {
        while (commandValues.length > 0 && commandValues[0]!.startsWith('_')) context.shellCommand = commandValues.shift()?.slice(1)!

        if (commandValues.length > 0) {
          while (commandValues.length > 0 && commandValues[0]!.startsWith('-')) flagValues.push(commandValues.shift()!)
        }
      }

      if (flagValues.length > 0) {
        let flags: CLIFlags

        try {
          flags = parseArgs({ args: flagValues, options: { ...HELP_PARSE_ARGS_OPTION, ...SHELL_PARSE_ARGS_OPTION }, strict: true }).values as Record<string, boolean>
        } catch (error) {
          throw new CLIFlagsError((error as Error).message)
        }

        return process.stdout.write(await (flags!.help ? composeCLIHelp : composeShellCommands)(context))
      }

      if (commandValues.length > 0) context.source = commandValues.map((value) => (value.includes(' ') || value.includes('\t') ? `'${value}'` : value)).join(' ')
      else return process.stdout.write(await composeCLIHelp(context))

      process.once('SIGINT', () => {
        if (!exitCode) exitCode = ExitCode.SignalOffset + SIGINT
        if (!signal.aborted) abortController.abort()
      })

      const { exitCode: commandSequenceExitCode, failed } = await runCommandSequence(context)

      if (!exitCode) exitCode = commandSequenceExitCode

      if (failed.length > 0) {
        const commandContext = failed[0]!
        const { error } = commandContext

        if (!(error && exitCode === ExitCode.SignalOffset + SIGINT && isAbortError(error))) {
          if (error instanceof RunError) runError = error
          else if (error) {
            runError = new RunError()
            runError.cause = error
            runError.context = commandContext
            if (error instanceof Error) runError.message = error.message
          } else runError = new CommandExitedError(commandContext.command.name, commandContext, exitCode)
        }
      }
    } catch (error) {
      if (!(exitCode === ExitCode.SignalOffset + SIGINT && isAbortError(error))) {
        if (!exitCode) exitCode = ExitCode.Failure

        if (error instanceof RunError) runError = error
        else {
          runError = new RunError()
          runError.cause = error
          if (error instanceof Error) runError.message = error.message
        }
      }
    }

    if (!signal.aborted) abortController.abort()

    if (runError) process.stderr.write(await composeRunErrorMessage(runError))
  })

  if (context.processExit) exit(exitCode)
  else resolve(exitCode)
}
