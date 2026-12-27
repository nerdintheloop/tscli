import { bold, capitalize, env, ExitCode, format, getRuntime, hasDenoPermissions, isObject, RunError, Runtime } from './shared.ts'
import type { CLIConfiguration, CLIContext, CommandFunction } from './types.ts'
export type * from './types.ts'

const CONFIGURATION_KEYS = ['env', 'functions', 'preserveEnv', 'processExit', 'runtime', 'runtimeFlags']

export class CLIConfigurationError extends RunError {
  public override documentationPath = 'cli-configuration'
  public override documentationSubject = 'configuring a CLI'
  public override exitCode = ExitCode.UsageError

  public constructor(message: string) {
    super(message)
  }
}

export class EmptyConfigurationFunctionNameError extends CLIConfigurationError {
  private static readonly MESSAGE = `An empty string is not a valid command function name`

  public constructor() {
    super(EmptyConfigurationFunctionNameError.MESSAGE)
  }
}

export class IncorrectRuntimeError extends CLIConfigurationError {
  private static readonly MESSAGE_TEMPLATE = `${bold('%s')} is required. To use ${bold('%s')} instead, change or remove the runtime configuration value.`

  public constructor(requiredRuntime: string, currentRuntime: string) {
    super(format(IncorrectRuntimeError.MESSAGE_TEMPLATE, requiredRuntime, currentRuntime))
  }
}

export class InvalidConfigurationFunctionError extends CLIConfigurationError {
  private static readonly MESSAGE_TEMPLATE = `A function is required for the ${bold('%s')} command`

  public constructor(name: string) {
    super(format(InvalidConfigurationFunctionError.MESSAGE_TEMPLATE, name))
    this.name = name
  }
}

export class InvalidConfigurationFunctionNameError extends CLIConfigurationError {
  private static readonly MESSAGE_TEMPLATE = `There is no command or category named ${bold('%s')}`

  public constructor(name: string) {
    super(format(InvalidConfigurationFunctionNameError.MESSAGE_TEMPLATE, name))
    this.name = name
  }
}

export class InvalidConfigurationKeyError extends CLIConfigurationError {
  private static readonly MESSAGE_TEMPLATE = `Invalid configuration value: ${bold('%s')}`
  public key: string

  public constructor(key: string) {
    super(format(InvalidConfigurationKeyError.MESSAGE_TEMPLATE, key))
    this.key = key
  }
}

export class InvalidConfigurationObjectError extends CLIConfigurationError {
  private static readonly MESSAGE = `Invalid configuration value`

  public constructor() {
    super(InvalidConfigurationObjectError.MESSAGE)
  }
}

export class InvalidConfigurationValueError extends CLIConfigurationError {
  private static readonly MESSAGE_TEMPLATE = `Invalid ${bold('%s')} configuration value`
  public key: string

  public constructor(key: string) {
    super(format(InvalidConfigurationValueError.MESSAGE_TEMPLATE, key))

    this.key = key

    switch (key) {
      case 'env':
        this.message += `. An object containing environment variable strings is expected.`
        break

      case 'functions':
        this.message += `. An object containing functions is expected.`
        break

      case 'preserveEnv':
      case 'processExit':
        this.message += `. A boolean value is expected.`
        break

      case 'runtime':
        this.message += `. Specify ${bold('bun')}, ${bold('deno')} or ${bold('node')}.`
        break

      case 'runtimeFlags':
        this.message += `. A string of ${bold(getRuntime())} runtime flags is expected.`
        break
    }
  }
}

export const configureCLI = async (configuration: unknown, context: CLIContext) => {
  const currentRuntime = getRuntime()

  if (configuration !== undefined) {
    if (isObject(configuration)) {
      const invalidKey = Object.keys(configuration as {}).find((key) => !CONFIGURATION_KEYS.includes(key))

      if (invalidKey) throw new InvalidConfigurationKeyError(invalidKey)

      const { env, functions, preserveEnv, processExit, runtime, runtimeFlags } = configuration as CLIConfiguration

      if (env !== undefined) {
        if (isObject(env) && Object.values(env).every((value) => typeof value === 'string')) context.env = env
        else throw new InvalidConfigurationValueError('env')
      }

      if (functions !== undefined) {
        if (isObject(functions)) {
          const { commandDefinitions } = context
          const categoryNames = [...new Set([...commandDefinitions.values()].map(({ category }) => category).filter((category) => !!category))]
          let defaultFunction: CommandFunction | undefined

          for (let [name, value] of Object.entries(functions)) {
            name = name.trim()

            if (name === '') throw new EmptyConfigurationFunctionNameError()
            else if (name === '*') defaultFunction = value
            else if (typeof value === 'function') {
              const commandDefinition = commandDefinitions.get(name)

              if (commandDefinition) commandDefinition.function = value
              else if (categoryNames.includes(name)) {
                commandDefinitions.forEach((commandDefinition) => {
                  if (commandDefinition.category === name && !commandDefinition.function) commandDefinition.function = value
                })
              } else throw new InvalidConfigurationFunctionNameError(name)
            } else throw new InvalidConfigurationFunctionError(name)
          }

          if (defaultFunction) {
            commandDefinitions.forEach((commandDefinition) => {
              if (!commandDefinition.function) commandDefinition.function = defaultFunction
            })
          }
        } else throw new InvalidConfigurationValueError('functions')
      }

      if (preserveEnv !== undefined) {
        if (typeof preserveEnv === 'boolean') context.preserveEnv = preserveEnv
        else throw new InvalidConfigurationValueError('preserveEnv')
      }

      if (processExit !== undefined) {
        if (typeof processExit === 'boolean') context.processExit = processExit
        else throw new InvalidConfigurationValueError('processExit')
      }

      if (runtime !== undefined) {
        if (typeof runtime === 'string' && Object.values(Runtime).includes(runtime as Runtime)) {
          if (currentRuntime !== runtime) throw new IncorrectRuntimeError(capitalize(runtime), capitalize(currentRuntime))
        } else throw new InvalidConfigurationValueError('runtime')
      }

      if (runtimeFlags !== undefined) {
        if (typeof runtimeFlags === 'string') context.runtimeFlags = runtimeFlags
        else throw new InvalidConfigurationValueError('runtimeFlags')
      }
    } else throw new InvalidConfigurationObjectError()
  }

  if (!context.env['PATH'] && (currentRuntime !== Runtime.Deno || (await hasDenoPermissions({ env: ['PATH'] })))) context.env['PATH'] = env['PATH']!

  if (context.preserveEnv) context.env = { ...(env as Record<string, string>), ...context.env }
}
