import { runChildProcess } from './child-processes.ts'
import { createCommandContext } from './contexts.ts'
import { composeCommandHelp } from './help.ts'
import { getProjectExecutablePath } from './paths.ts'
import { bold, ContextType, env, EOL, ExitCode, format, getRuntime, hasDenoPermissions, parseArgs, RunError, runner, Runtime, spawnAsync } from './shared.ts'
// prettier-ignore
import type { ChildProcessContext, CLIContext, CommandContext, CommandDefinition, CommandFunctionArguments, CommandFunctionContext, CommandSequenceContext, OptionArgumentDefinition, ParsedCommand, ScriptContext } from './types.ts'

export type CommandSequenceResult = {
  exitCode: number
  failed: CommandContext[]
}

export class CommandError extends RunError {
  public override documentationPath = 'commands'
  public override documentationSubject = 'commands'
  public command: string

  public constructor(message: string, command: string, context?: CommandContext) {
    super(message)
    this.command = command
    if (context) this.context = context
  }
}

export class CommandExitedError extends CommandError {
  private static readonly MESSAGE_TEMPLATE = `The ${bold('%s')} command exited with exit code %s`

  public constructor(command: string, context: CommandContext, exitCode: number) {
    super(format(CommandExitedError.MESSAGE_TEMPLATE, command, String(exitCode)), command, context)
    this.exitCode = exitCode
  }
}

export class InvalidCommandNameError extends CommandError {
  private static readonly MESSAGE_TEMPLATE = `No command or executable named ${bold('%s')} could be resolved`

  public constructor(command: string, context: CommandContext) {
    super(format(InvalidCommandNameError.MESSAGE_TEMPLATE, command), command, context)
  }
}

export class NoCommandFunctionProvidedError extends CommandError {
  private static readonly MESSAGE_TEMPLATE = `No function provided for the ${bold('%s')} command`

  public constructor(command: string, context: CommandFunctionContext) {
    super(format(NoCommandFunctionProvidedError.MESSAGE_TEMPLATE, command), command, context)
  }
}

export class NoDenoRunPermissionsError extends CommandError {
  private static readonly MESSAGE_TEMPLATE = `Deno permissions required to run ${bold('%s')}`

  public constructor(command: string, context: ChildProcessContext) {
    super(format(NoDenoRunPermissionsError.MESSAGE_TEMPLATE, command), command, context)
  }
}

export const parseCommand = (source: string): [string, ...string[]] => {
  const flushValue = () => {
    if (value) {
      values.push(value)
      value = ''
    }
  }
  let quote: string | undefined
  let value = ''
  let values: string[] = []

  for (let i = 0; i < source.length; i++) {
    const character = source[i]

    if (quote) {
      if (character === quote) {
        flushValue()
        quote = undefined
      } else value += character
    } else if (character === '"' || character === "'") {
      flushValue()
      quote = character
    } else if (character === ' ' || character === '\t') flushValue()
    else value += character
  }

  flushValue()

  return values as [string, ...string[]]
}

export const parseCommandFunctionArgumentDefinitions = (flags: Map<string, OptionArgumentDefinition>) =>
  [...flags].reduce((options, [long, { short, type }]) => {
    const option: Record<string, string> = { type: type && ['number', 'string'].includes(type) ? 'string' : 'boolean' }

    if (short) option['short'] = short

    return Object.assign(options, { [long]: option })
  }, {})

export const parseCommandFunctionArguments = (args: string[], definition: CommandDefinition) => {
  const options = definition.options ? parseCommandFunctionArgumentDefinitions(definition.options) : {}
  const { values, positionals } = parseArgs({ args, options, strict: false })
  const restArgumentName = definition.rest ? definition.rest.name : '_'
  const restArgumentType = definition.rest && definition.rest.type ? definition.rest.type : 'array'
  const commandFunctionArguments: CommandFunctionArguments = {}

  if (definition.options) {
    for (const [long, { type }] of definition.options.entries()) {
      const value = values[long]

      if (type && ['number', 'string'].includes(type)) {
        if (typeof value === 'string') commandFunctionArguments[long] = type === 'number' ? Number(value) : value
      } else commandFunctionArguments[long] = !!value
    }
  }

  if (definition.positionals) {
    for (const [name, { type }] of definition.positionals.entries()) {
      if (positionals.length > 0) {
        const value = positionals.shift() as string

        commandFunctionArguments[name] = type === 'number' ? Number(value) : value
      }
    }
  }

  if (positionals.length > 0) commandFunctionArguments[restArgumentName] = restArgumentType === 'string' ? positionals.join(' ') : positionals
  else if (definition.rest && restArgumentType === 'string') commandFunctionArguments[restArgumentName] = ''

  return commandFunctionArguments
}

export const parseCommandSequence = (source: string, isScript = false) => {
  const flushCommand = () => {
    const commandSource = command.trim()

    if (commandSource && commandStart) {
      const [name, ...args] = parseCommand(commandSource)
      let parsedCommand: ParsedCommand = { args, name, source: commandSource }

      if (isScript) parsedCommand = { ...commandStart, ...parsedCommand }

      if (concurrent) concurrent.push(parsedCommand)
      else sequence.push(parsedCommand)
    }

    command = ''
    commandStart = undefined
  }
  const sequence: (ParsedCommand | ParsedCommand[])[] = []
  let command = ''
  let commandStart: { columnIndex: number; lineIndex: number } | undefined
  let comment = false
  let concurrent: ParsedCommand[] | undefined
  let lineIndex = 0
  let columnIndex = 0

  for (let i = 0; i < source.length; i++) {
    const character = source[i]

    if (comment) {
      if (character === EOL) comment = false
    } else if (character === '#') {
      comment = true
      flushCommand()
    } else if (character === '+' || character === EOL) {
      if (character === '+' && source[i + 1] === '.') {
        concurrent ??= []
        flushCommand()
        i++
        columnIndex++
      } else {
        flushCommand()

        if (concurrent) {
          if (concurrent.length > 0) sequence.push(concurrent)
          concurrent = undefined
        }
      }
    } else {
      if (!command.trim() && character?.trim()) commandStart = { columnIndex, lineIndex }

      command += character
    }

    if (character === EOL) {
      lineIndex++
      columnIndex = 0
    } else columnIndex++
  }

  flushCommand()

  if (concurrent?.length) sequence.push(concurrent)

  return sequence
}

export const runCommand = async (context: CommandContext): Promise<CommandContext> => {
  await runner.run(context, async () => {
    const cliContext = context.path.at(-1) as CLIContext
    const parentContext = context.path[1] as CommandSequenceContext

    try {
      if (context.type === ContextType.ChildProcess) {
        const { error, exitCode, stderr, stdout } = await runChildProcess(
          context,
          parentContext.type === ContextType.Script ? (parentContext as ScriptContext).captureInput : false,
          parentContext.type === ContextType.Script ? !!(parentContext as ScriptContext).captureOutput : false,
          cliContext.env,
          cliContext.abortController.signal
        )

        if (error !== undefined) context.error = error
        if (exitCode !== undefined) context.exitCode = exitCode
        if (stderr || stdout) {
          context.output = {}
          if (stderr) (context.output as { stderr: Buffer }).stderr = stderr
          if (stdout) (context.output as { stdout: Buffer }).stdout = stdout
        }
      } else {
        if (context.args.help) {
          const help = await composeCommandHelp(context)

          if (parentContext.type === ContextType.Script && parentContext.captureOutput) context.output = help
          else process.stderr.write(help)
        } else {
          const commandFunctionOutput = await (context as CommandFunctionContext).definition!.function!(context.args, context as CommandFunctionContext)

          if (commandFunctionOutput !== undefined) {
            if (Number.isInteger(commandFunctionOutput)) context.exitCode = commandFunctionOutput
            else context.output = commandFunctionOutput
          }
        }
      }
    } catch (error) {
      context.error = error
      if (!context.exitCode) context.exitCode = ExitCode.Failure
    }
  })

  if (context.exitCode === undefined) context.exitCode = 0

  return context
}

export const runCommandSequence = async (context: CommandSequenceContext): Promise<CommandSequenceResult> => {
  const { path, source, type } = context
  const ancestorCommandFunctionContexts = (type === ContextType.Script ? path.filter(({ type }) => type === ContextType.CommandFunction) : []) as CommandFunctionContext[]
  const ancestorCommandNames = ancestorCommandFunctionContexts.map(({ command }) => command.name)
  const captureErrors = type === ContextType.Script ? context.captureErrors : false
  const cliContext = path.at(-1) as CLIContext
  const parsedCommands = parseCommandSequence(source, context.type === ContextType.Script)
  const runtime = getRuntime()
  const { commandSequence } = context
  const { executablePaths } = cliContext
  const { signal } = cliContext.abortController
  const failed: CommandContext[] = []
  let exitCode = 0

  for (const item of parsedCommands) {
    if (Array.isArray(item)) commandSequence.push(...(await Promise.all(item.map((command) => createCommandContext(command, context, cliContext, ancestorCommandNames)))))
    else commandSequence.push(await createCommandContext(item, context, cliContext, ancestorCommandNames))
  }

  const allCommands = commandSequence.flat()

  for (const commandContext of allCommands) {
    const { name } = commandContext.command

    if (commandContext.type === ContextType.ChildProcess) {
      if (!commandContext.executablePath) {
        if (executablePaths[name]) commandContext.executablePath = executablePaths[name]
        else {
          const projectExecutablePath = await getProjectExecutablePath(name, cliContext.entrypoint.scriptPath)

          if (projectExecutablePath) {
            if (runtime === Runtime.Deno && !(await hasDenoPermissions({ run: [projectExecutablePath] }))) throw new NoDenoRunPermissionsError(projectExecutablePath, commandContext)
            else executablePaths[name] = commandContext.executablePath = projectExecutablePath
          } else {
            let systemExecutablePath: string | undefined

            switch (runtime) {
              case Runtime.Bun:
                systemExecutablePath = Bun.which(name) ?? undefined
                break

              case Runtime.Deno:
                if (await hasDenoPermissions({ run: ['which'] })) {
                  try {
                    const path = Buffer.from((await new Deno.Command('which', { args: [name], stderr: 'null', stdin: 'null', stdout: 'piped' }).output()).stdout)
                      .toString()
                      .trim()

                    if (path) {
                      if (!(await hasDenoPermissions({ run: [path] }))) throw new NoDenoRunPermissionsError(name, commandContext)

                      systemExecutablePath = path
                    }
                  } catch (_) {
                    systemExecutablePath = name
                  }
                } else {
                  systemExecutablePath = name
                }
                break

              case Runtime.Node:
                try {
                  const path = (await spawnAsync('which', [name], { env: { PATH: env['PATH'] }, stdio: ['ignore', 'pipe', 'ignore'] })).stdout.toString().trim()

                  if (path) systemExecutablePath = path
                } catch (_) {}
                break
            }

            if (systemExecutablePath) executablePaths[name] = commandContext.executablePath = systemExecutablePath
            else throw new InvalidCommandNameError(name, commandContext)
          }
        }
      }
    } else {
      const commandDefinition = cliContext.commandDefinitions.get(name)!

      if (!commandDefinition.function) throw new NoCommandFunctionProvidedError(name, commandContext)
    }
  }

  for (const item of commandSequence) {
    if (signal.aborted) break

    if (Array.isArray(item)) {
      const concurrentCommandContexts = await Promise.all(item.map((context) => runCommand(context)))

      failed.push(...concurrentCommandContexts.filter(({ error, exitCode }) => !!error || !!exitCode))
    } else {
      const context = await runCommand(item)

      if (context.error || context.exitCode) failed.push(context)
    }

    if (failed.length > 0 && captureErrors !== true) break
  }

  if (failed.length > 0) exitCode = failed[0]!.exitCode || ExitCode.Failure

  return { exitCode, failed }
}
