import { HELP_FLAG_LONG, HELP_FLAG_SHORT, HELP_OPTION_DESCRIPTION } from './help.ts'
import { bold, collapseWhitespace, EOL, ExitCode, format, RunError } from './shared.ts'
import type { CommandDefinition, OptionArgumentDefinition, PositionalArgumentDefinition, RestArgumentDefinition } from './types.ts'
import { type CLIDefinition } from './types.ts'
export type * from './types.ts'

enum RegexType {
  Command = 'command',
  Option = 'option',
  Positional = 'positional',
  Rest = 'rest',
  ShellCommands = 'shell commands'
}

const RegularExpressions = new Map([
  [RegexType.Command, /^\s*([A-Za-z0-9][A-Za-z0-9_-]*)(?:\s+([^#]*?))?\s*(?=#|$)/],
  [RegexType.Option, /^\s*--([a-z0-9]+(?:-[a-z0-9]+)*)(?:\s+-([a-zA-Z0-9])?)?(?:\s+(number|string))?(?:\s+(.+?))?\s*$/],
  [RegexType.Positional, /^\s*\.\s*([a-z0-9]+(?:-[a-z0-9]+)*)(?:\s+(number))?(?:\s+(.+?))?\s*$/],
  [RegexType.Rest, /^\s*\.{3}([a-z0-9]+(?:-[a-z0-9]+)*)(?:\s+(string))?(?:\s+(.+?))?\s*$/],
  [RegexType.ShellCommands, /^\s*@\s*([a-z0-9_-]+(?:\s+[a-z0-9_-]+)*)$/]
])

const REGULAR_TEST_ORDER = [RegexType.Option, RegexType.Positional, RegexType.Rest, RegexType.ShellCommands, RegexType.Command]

export class CLIDefinitionError extends RunError {
  public override documentationPath = 'cli-definition'
  public override documentationSubject = 'defining a CLI'
  public override exitCode = ExitCode.UsageError

  public constructor(message: string, lineIndex?: number, columnIndex?: number) {
    super(message, lineIndex, columnIndex)
  }
}

export class CLIDefinitionSyntaxError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = 'Syntax error in CLI definition'

  public constructor(lineIndex: number, columnIndex: number) {
    super(CLIDefinitionSyntaxError.MESSAGE_TEMPLATE, lineIndex, columnIndex)
  }
}

export class DuplicateCategoryNameError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = `The category name ${bold('%s')} is already in use`

  public constructor(category: string, lineIndex: number, columnIndex: number) {
    super(format(DuplicateCategoryNameError.MESSAGE_TEMPLATE, category), lineIndex, columnIndex)
  }
}

export class DuplicateCommandArgumentNameError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = `The argument name ${bold('%s')} is already in use`

  public constructor(argument: string, lineIndex: number, columnIndex: number) {
    super(format(DuplicateCommandArgumentNameError.MESSAGE_TEMPLATE, argument), lineIndex, columnIndex)
  }
}

export class DuplicateCommandNameError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = `The command name ${bold('%s')} is already in use`

  public constructor(name: string, lineIndex: number, columnIndex: number) {
    super(format(DuplicateCommandNameError.MESSAGE_TEMPLATE, name), lineIndex, columnIndex)
  }
}

export class DuplicateCommandShortFlagError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = `The short flag ${bold('%s')} already in use`

  public constructor(flag: string, lineIndex: number, columnIndex: number) {
    super(format(DuplicateCommandShortFlagError.MESSAGE_TEMPLATE, flag), lineIndex, columnIndex)
  }
}

export class NoCommandDefinedForArgumentError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = `No command defined before %s argument ${bold('%s')}`

  public constructor(command: string, argument: string, lineIndex: number, columnIndex: number) {
    super(format(NoCommandDefinedForArgumentError.MESSAGE_TEMPLATE, command, argument), lineIndex, columnIndex)
  }
}

export class NoCommandDefinedForCategoryError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = `Category ${bold('%s')} has no commands defined`

  public constructor(category: string, lineIndex: number, columnIndex: number) {
    super(format(NoCommandDefinedForCategoryError.MESSAGE_TEMPLATE, category), lineIndex, columnIndex)
  }
}

export class NoCommandDefinitionsError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = 'No commands defined'

  public constructor() {
    super(NoCommandDefinitionsError.MESSAGE_TEMPLATE)
  }
}

export class RestArgumentAlreadyDefinedError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = 'A rest argument has already been defined for this command'

  public constructor(lineIndex: number, columnIndex: number) {
    super(RestArgumentAlreadyDefinedError.MESSAGE_TEMPLATE, lineIndex, columnIndex)
  }
}

export class ShellAliasAlreadyAssignedError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = `The shell alias ${bold('%s')} has already been assigned`

  public constructor(alias: string, lineIndex: number, columnIndex: number) {
    super(format(ShellAliasAlreadyAssignedError.MESSAGE_TEMPLATE, alias), lineIndex, columnIndex)
  }
}

export class ShellAliasDuplicatedError extends CLIDefinitionError {
  private static readonly MESSAGE_TEMPLATE = `The shell alias ${bold('%s')} is duplicated`

  public constructor(alias: string, lineIndex: number, columnIndex: number) {
    super(format(ShellAliasDuplicatedError.MESSAGE_TEMPLATE, alias), lineIndex, columnIndex)
  }
}

export const parseCLIDefinition = (source: string): CLIDefinition => {
  if (source.trim() === '') throw new NoCommandDefinitionsError()

  const categoryCommandNames = new Map<string, string[]>()
  const categoryLineIndices: Record<string, number> = {}
  const commandDefinitions: Map<string, CommandDefinition> = new Map()
  const definitionLines = source.split(EOL)
  const shellCommands: string[] = []
  let cliShellCommands: string[] | undefined
  let currentCategory: string | undefined
  let currentCommandDefinition: CommandDefinition | undefined
  let currentCommandArgumentNames: string[] | undefined
  let currentCommandShortFlagCharacters: string[] | undefined

  for (const [lineIndex, lineSource] of definitionLines.entries()) {
    let line = collapseWhitespace(lineSource)

    if (line !== '') {
      if (line.includes('#')) line = line.slice(0, line.indexOf('#'))

      if (line !== '') {
        const columnIndex = lineSource.search(/\S/)
        const regexType = REGULAR_TEST_ORDER.find((name) => RegularExpressions.get(name)!.test(line))

        if (regexType) {
          const [name, ...values] = RegularExpressions.get(regexType)!.exec(line)!.slice(1) as [string, ...string[]]

          if (regexType === RegexType.Command) {
            if (commandDefinitions.has(name)) throw new DuplicateCommandNameError(name, lineIndex, columnIndex)

            const commandDefinition: CommandDefinition = { columnIndex, lineIndex, options: new Map(), source: lineSource }
            const [description] = values

            if (description) commandDefinition.description = description

            if (currentCategory) {
              categoryCommandNames.get(currentCategory)!.push(name)
              commandDefinition.category = currentCategory
            }

            commandDefinitions.set(name, commandDefinition)

            currentCommandDefinition = commandDefinition
            currentCommandArgumentNames = []
            currentCommandShortFlagCharacters = []
          } else if (currentCommandDefinition) {
            currentCommandDefinition.source += `${EOL}${lineSource}`

            if (regexType === RegexType.ShellCommands) {
              const aliases = name.split(' ')

              currentCommandDefinition.shellAliases ??= []

              for (const command of aliases) {
                if (currentCommandDefinition.shellAliases.includes(command)) {
                  let columnIndex = lineSource.indexOf(command)

                  if (lineSource.indexOf(command, columnIndex + 1) > -1) columnIndex = lineSource.indexOf(command, columnIndex + 1)

                  throw new ShellAliasDuplicatedError(command, lineIndex, columnIndex)
                } else if (shellCommands.includes(command)) throw new ShellAliasAlreadyAssignedError(command, lineIndex, columnIndex)

                currentCommandDefinition.shellAliases.push(command)

                shellCommands.push(command)
              }
            } else if (currentCommandArgumentNames!.includes(name)) throw new DuplicateCommandArgumentNameError(name, lineIndex, columnIndex)
            else {
              currentCommandArgumentNames!.push(name)

              switch (regexType) {
                case RegexType.Option: {
                  const definition: OptionArgumentDefinition = {}
                  const [short, type, description] = values

                  if (short && currentCommandShortFlagCharacters!.includes(short)) throw new DuplicateCommandShortFlagError(short, lineIndex, columnIndex)

                  if (short) definition.short = short
                  if (type) definition.type = type as 'number' | 'string'
                  if (description) definition.description = description

                  currentCommandShortFlagCharacters!.push(short!)
                  currentCommandDefinition.options ??= new Map()
                  currentCommandDefinition.options.set(name, definition)
                  break
                }

                case RegexType.Positional: {
                  const definition: PositionalArgumentDefinition = { name }
                  const [type, description] = values

                  if (type) definition.type = type as 'number'
                  if (description) definition.description = description

                  currentCommandDefinition.positionals ??= new Map()
                  currentCommandDefinition.positionals.set(name, definition as PositionalArgumentDefinition)
                  break
                }

                case RegexType.Rest: {
                  if (currentCommandDefinition.rest) throw new RestArgumentAlreadyDefinedError(lineIndex, columnIndex)

                  const definition: RestArgumentDefinition = { name }
                  const [type, description] = values

                  definition.name = name
                  if (type) definition.type = type as 'string'
                  if (description) definition.description = description

                  currentCommandDefinition.rest = definition as RestArgumentDefinition
                  break
                }
              }
            }
          } else {
            if (regexType === RegexType.ShellCommands && !currentCategory) {
              const commands = name.split(' ')

              cliShellCommands ??= []

              for (const command of commands) {
                if (cliShellCommands.includes(command)) {
                  let columnIndex = lineSource.indexOf(command)

                  if (lineSource.indexOf(command, columnIndex + 1) > -1) columnIndex = lineSource.indexOf(command, columnIndex + 1)

                  throw new ShellAliasDuplicatedError(command, lineIndex, columnIndex)
                }

                shellCommands.push(command)

                cliShellCommands.push(command)
              }
            } else throw new NoCommandDefinedForArgumentError(regexType, name, lineIndex, columnIndex)
          }
        } else if (line.endsWith(':')) {
          const category = collapseWhitespace(line.slice(0, line.lastIndexOf(':')))

          if (categoryCommandNames.has(category)) throw new DuplicateCategoryNameError(category, lineIndex, columnIndex)

          if (currentCategory && categoryCommandNames.get(currentCategory)!.length === 0)
            throw new NoCommandDefinedForCategoryError(currentCategory, categoryLineIndices[currentCategory]!, columnIndex)

          categoryCommandNames.set(category, [])
          categoryLineIndices[category] = lineIndex
          currentCategory = category
          currentCommandDefinition = currentCommandArgumentNames = currentCommandShortFlagCharacters = undefined
        } else throw new CLIDefinitionSyntaxError(lineIndex, columnIndex)
      }
    }
  }

  if (commandDefinitions.size === 0) throw new NoCommandDefinitionsError()
  else commandDefinitions.forEach((commandDefinition) => commandDefinition.options.set(HELP_FLAG_LONG, { description: HELP_OPTION_DESCRIPTION, short: HELP_FLAG_SHORT }))

  const definition: CLIDefinition = { commandDefinitions }

  if (cliShellCommands) definition.shellAliases = cliShellCommands

  return definition
}
