import { bold, collapseWhitespace, dim, EOL, getRuntime, italic, parse, platform, Runtime, Shell, url, type ParseArgsOptionsConfig } from './shared.ts'
import { determineWindowsShell } from './shell.ts'
import type { CLIContext, CommandDefinition, CommandFunctionContext } from './types.ts'

export const DEFAULT_DESCRIPTION = 'No description provided'

export const HELP_OPTION_DESCRIPTION = 'Prints this usage information'

export const HELP_FLAG_LONG = 'help'

export const HELP_FLAG_SHORT = 'h'

export const HELP_PARSE_ARGS_OPTION: ParseArgsOptionsConfig = {
  [HELP_FLAG_LONG]: {
    type: 'boolean',
    short: HELP_FLAG_SHORT
  }
}

export const INDENT_SPACE_COUNT = 2

export const composeCLIHelp = async ({ commandDefinitions, entrypoint, shellCommand }: CLIContext) => {
  const runtime = getRuntime()
  const { scriptPath } = entrypoint

  return [composeCLIHelpHeader(runtime, scriptPath, shellCommand), composeCLIHelpCommands(commandDefinitions), await composeCLIHelpFooter(runtime, scriptPath, shellCommand)].join(EOL.repeat(2)) + EOL
}

const composeCLIHelpCommands = (definitions: Map<string, CommandDefinition>) => {
  const categories = new Set(
    definitions
      .values()
      .map(({ category }) => category)
      .filter((category) => !!category)
  )
  const descriptionsColumn = (categories.size > 0 ? INDENT_SPACE_COUNT : 0) + Math.max(...definitions.keys().map((name) => name.length)) + INDENT_SPACE_COUNT * 2
  const sections: string[] = []

  if (categories.size > 0) {
    for (const category of categories) {
      const lines = [`${bold(`${category}:`)}`, '']

      for (const [name, { description }] of definitions.entries().filter(([, command]) => command.category === category)) {
        lines.push(`  ${bold(name)}${wrapDescription(description || DEFAULT_DESCRIPTION, descriptionsColumn, INDENT_SPACE_COUNT + name.length)}`)
      }

      sections.push(lines.join(EOL))
    }

    const uncategorizedCommandDefinitions = [...definitions.entries().filter(([, { category }]) => !category)]

    if (uncategorizedCommandDefinitions.length > 0) {
      const lines = [`${bold('Other:')}`, '']

      for (const [name, { description }] of uncategorizedCommandDefinitions) {
        lines.push(`  ${bold(name)}${wrapDescription(description || DEFAULT_DESCRIPTION, descriptionsColumn, INDENT_SPACE_COUNT + name.length)}`)
      }

      sections.push(lines.join(EOL))
    }
  } else {
    const lines = []

    for (const [name, { description }] of definitions) {
      lines.push(`  ${bold(name)}${wrapDescription(description || DEFAULT_DESCRIPTION, descriptionsColumn, INDENT_SPACE_COUNT + name.length)}`)
    }

    sections.push(lines.join(EOL))
  }

  return sections.join(EOL.repeat(2))
}

const composeCLIHelpHeader = (runtime: Runtime, scriptPath: string, shellCommand?: string) => {
  let runtimeCommand: string

  if (shellCommand) runtimeCommand = `${bold(shellCommand)}`
  else {
    runtimeCommand = `${bold(runtime)} `

    if (runtime === Runtime.Deno) runtimeCommand += `${dim('[...permissions]')} `

    if (runtime === Runtime.Node) runtimeCommand += scriptPath
    else {
      const { name, dir } = parse(scriptPath)

      runtimeCommand += `${dir}${name === 'index' ? '' : name}`
    }
  }

  return `${bold('Usage:')} ${runtimeCommand} ${bold('<command>')} [...args] ${dim(italic(`[ +[.] <command> [...args] ... ]`))}`
}

const composeCLIHelpFooter = async (runtime: Runtime, scriptPath: string, shellCommand?: string) => {
  const lines: string[] = []
  const shell = platform === 'win32' ? await determineWindowsShell(getRuntime()) : Shell.Posix
  let runtimeCommand: string

  if (shellCommand) runtimeCommand = `${bold(shellCommand)}`
  else {
    runtimeCommand = `${bold(runtime)} `

    if (runtime === Runtime.Node) runtimeCommand += scriptPath
    else {
      const { name, dir } = parse(scriptPath)

      runtimeCommand += `${dir}${name === 'index' ? '' : name}`
    }
  }

  if (shell !== Shell.CommandPrompt) lines.push(`Shell setup:   ${shell === Shell.PowerShell ? `${runtimeCommand} | Invoke-Expression` : `${bold('eval')} "$(${runtimeCommand} ${bold('--shell')})"`}`)

  lines.push(`Command help:  ${runtimeCommand} ${bold('<command> --help')}`, `Learn more:    ${bold(url('https://tscli.nerdintheloop.com'))}`)

  return lines.join(EOL)
}

export const composeCommandHelp = (context: CommandFunctionContext) => {
  const { command, definition, path } = context
  const { entrypoint, shellCommand } = path.at(-1) as CLIContext
  const { description, options, positionals, rest, shellAliases } = definition
  const argumentValues = [...options].map(([long, { short }]) => (short ? `-${short}  --${long}` : `--${long}`))

  if (positionals) argumentValues.push(...positionals.keys())
  if (rest) argumentValues.push(`...${rest.name}`)

  const firstColumnWidth = Math.max(...argumentValues.map((value) => value.length))
  const descriptionsColumn = INDENT_SPACE_COUNT + firstColumnWidth + INDENT_SPACE_COUNT * 2
  let tsCommand: string

  // Header
  if (shellCommand) {
    tsCommand = bold(shellCommand)

    if (!(shellAliases && shellAliases.includes(shellCommand))) tsCommand += ` ${bold(command.name)}`
  } else {
    const runtime = getRuntime()

    tsCommand = entrypoint.scriptPath

    if (runtime === Runtime.Deno) tsCommand = `${dim('[...permissions]')} ${tsCommand}`

    tsCommand = `${bold(runtime)} ${tsCommand}`
  }

  tsCommand += ` [...options]`

  if (positionals) {
    for (const name of positionals.keys()) tsCommand += ` ${name}`
  }

  if (rest) tsCommand += ` ...${rest.name}`

  let output = `${bold('Usage:')} ${tsCommand}`

  // Description
  output += `${EOL.repeat(2)}${description || DEFAULT_DESCRIPTION}`

  // Options
  output += `${EOL.repeat(2)}${bold('Options:')}${EOL.repeat(2)}`

  for (const { description } of options.values()) {
    const args = argumentValues.shift()!

    output += `  ${args}${wrapDescription(description || DEFAULT_DESCRIPTION, descriptionsColumn, INDENT_SPACE_COUNT + args.length)}${EOL}`
  }

  // Values
  if (argumentValues.length > 0) {
    output += `${EOL}${bold('Values:')}${EOL.repeat(2)}`

    if (positionals) {
      for (const { description } of positionals.values()) {
        const arg = argumentValues.shift()!

        output += `  ${arg}${wrapDescription(description || DEFAULT_DESCRIPTION, descriptionsColumn, INDENT_SPACE_COUNT + arg.length)}${EOL}`
      }
    }

    if (argumentValues.length > 0) {
      const arg = argumentValues.shift()!

      output += `  ${arg}${wrapDescription(rest?.description || DEFAULT_DESCRIPTION, descriptionsColumn, INDENT_SPACE_COUNT + arg.length)}${EOL}`
    }
  }

  output += EOL

  return output
}

export const wrapDescription = (description: string, column = 0, firstLineAtColumn = 0) => {
  const string = collapseWhitespace(description)
  const maximumLineLength = process.stdout.columns - column
  let output = ''

  if (string.length <= maximumLineLength) {
    if (column > 0) output += ' '.repeat(column - firstLineAtColumn)
    output += string
  } else {
    let lineCount = 0
    let stringEndCursor = 0

    while (stringEndCursor < string.length) {
      let stringStartCursor = stringEndCursor

      if (string.charAt(stringStartCursor) === ' ') stringStartCursor++

      stringEndCursor = stringStartCursor + (lineCount === 0 ? maximumLineLength - firstLineAtColumn : maximumLineLength)

      if (stringEndCursor > string.length) stringEndCursor = string.length
      else if (stringEndCursor < string.length) {
        while (string.charAt(stringEndCursor) !== ' ' && stringEndCursor > stringStartCursor) stringEndCursor--
      }

      if (stringEndCursor > stringStartCursor) {
        if (column > 0) output += ' '.repeat(lineCount === 0 ? column - firstLineAtColumn : column)

        output += string.slice(stringStartCursor, stringEndCursor)

        if (stringEndCursor < string.length) output += EOL
      }

      lineCount++
    }
  }

  return output
}
