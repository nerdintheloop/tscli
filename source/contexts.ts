import { parseCommandFunctionArguments } from './commands'
import { composeCommandHelp } from './help'
import { callSiteToScriptLocation, ContextType, type CallSiteObject } from './shared'
import type { ChildProcessContext, CLIContext, CommandFunctionContext, CommandSequenceContext, ParsedCommand, ScriptContext } from './types'

export const createCLIContext = (callSite: CallSiteObject, source: string) => {
  const context: CLIContext = {
    type: ContextType.CLI,
    abortController: new AbortController(),
    commandDefinitions: new Map(),
    commandSequence: [],
    entrypoint: callSiteToScriptLocation(callSite),
    env: {},
    executablePaths: {},
    path: [],
    preserveEnv: false,
    processExit: true,
    source
  }

  context.path.unshift(context)

  return context
}

export const createChildProcessContext = (command: ParsedCommand, parentContext: CommandSequenceContext, cliContext: CLIContext): ChildProcessContext => {
  const context: ChildProcessContext = {
    type: ContextType.ChildProcess,
    command,
    executablePath: cliContext.executablePaths[command.name]!,
    path: [...parentContext.path]
  }

  context.path.unshift(context)

  return context
}

export const createCommandContext = (command: ParsedCommand, parentContext: CommandSequenceContext, cliContext: CLIContext, ancestorCommandNames: string[]) =>
  (cliContext.commandDefinitions.has(command.name) && !ancestorCommandNames.includes(command.name) ? createCommandFunctionContext : createChildProcessContext)(command, parentContext, cliContext)

export const createCommandFunctionContext = (command: ParsedCommand, parentContext: CommandSequenceContext, cliContext: CLIContext): CommandFunctionContext => {
  const { args, name } = command
  const definition = cliContext.commandDefinitions.get(name)!
  const context: CommandFunctionContext = {
    type: ContextType.CommandFunction,
    args: parseCommandFunctionArguments(args, definition),
    command,
    definition,
    getHelp: () => composeCommandHelp(context),
    path: [...parentContext.path],
    printHelp: () => process.stdout.write(composeCommandHelp(context)),
    signal: cliContext.abortController.signal
  }

  if (context.args.help === false) delete context.args.help

  context.path.unshift(context)

  return context
}

export const createScriptContext = (callSite: CallSiteObject, source: string) => {
  const context: ScriptContext = {
    type: ContextType.Script,
    captureErrors: false,
    captureInput: false,
    captureOutput: false,
    commandSequence: [],
    entrypoint: callSiteToScriptLocation(callSite),
    path: [],
    source
  }

  context.path.unshift(context)

  return context
}
