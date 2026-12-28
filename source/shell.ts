import { env, EOL, getRuntime, hasDenoPermissions, parse, platform, ppid, Runtime, Shell, spawnAsync } from './shared.ts'
import type { CLIContext } from './types.ts'

const composeBashCommands = (cliCommand: string, cliAliases: string[], commandAliases: Record<string, string[]>, scriptCommand: string, completionValues: string[]) =>
  [composePosixCommands(cliCommand, cliAliases, commandAliases, scriptCommand), `complete -W '${completionValues.join(' ')}' ${[cliCommand, ...cliAliases].join(' ')}`].join(EOL)

const composeFishCommands = (cliCommand: string, cliAliases: string[], commandAliases: Record<string, string[]>, scriptCommand: string, completionValues: string[]) =>
  [
    `function ${cliCommand}; ${scriptCommand} $argv; end`,
    ...cliAliases.map((cliAlias) => `function ${cliAlias} --wraps ${cliCommand}; ${cliCommand} _${cliAlias} $argv; end`),
    ...Object.entries(commandAliases)
      .map(([command, commandAliases]) => commandAliases.map((commandAlias) => `function ${commandAlias}; ${cliCommand} _${commandAlias} ${command} $argv; end`))
      .flat(),
    `complete -c ${cliCommand} -f -a '${completionValues.join(' ')}'`
  ].join(EOL)

const composePosixCommandAliases = (cliCommand: string, commandAliases: Record<string, string[]>) =>
  Object.entries(commandAliases)
    .map(([command, commandAliases]) => commandAliases.map((commandAlias) => `alias ${commandAlias}='${cliCommand} _${commandAlias} ${command}'`))
    .flat()
    .join(EOL)

const composePosixCommands = (cliCommand: string, cliAliases: string[], commandAliases: Record<string, string[]>, scriptCommand: string) => {
  return [`alias ${cliCommand}='${scriptCommand}'`, ...cliAliases.map((cliAlias) => `alias ${cliAlias}='${cliCommand} _${cliAlias}'`), composePosixCommandAliases(cliCommand, commandAliases)].join(EOL)
}

const composePowerShellCommands = (cliCommand: string, cliAliases: string[], commandAliases: Record<string, string[]>, scriptCommand: string, completionValues: string[]) =>
  [
    `function ${cliCommand} { param([Parameter(Position=0)][ArgumentCompletions('${completionValues.join("','")}')][string]$Task); ${scriptCommand} @args }`,
    ...cliAliases.map((cliAlias) => `function ${cliAlias} { param([Parameter(Position=0)][ArgumentCompletions('${completionValues.join("','")}')][string]$Task); ${cliCommand} _${cliAlias} @args }`),
    ...Object.entries(commandAliases)
      .map(([command, commandAliases]) => commandAliases.map((commandAlias) => `function ${commandAlias} { ${cliCommand} _${commandAlias} ${command} @args }`))
      .flat()
  ].join(EOL)

export const composeShellCommands = async ({ commandDefinitions, entrypoint, runtimeFlags, shellAliases }: CLIContext) => {
  const [cliCommand, ...cliAliases] = (shellAliases ?? [parse(parse(entrypoint.scriptPath).dir).name]) as [string, ...string[]]
  const commandAliases: Record<string, string[]> = Object.fromEntries(
    commandDefinitions
      .entries()
      .toArray()
      .sort(([a], [b]) => (a > b ? -1 : 1))
      .filter(([, { shellAliases }]) => !!shellAliases)
      .map(([command, { shellAliases }]) => [command, shellAliases!])
  )
  const completionValues: string[] = commandDefinitions.keys().toArray().sort()
  const runtime = getRuntime()
  const scriptCommand: string = `${runtime}${runtimeFlags ? ` ${runtimeFlags}` : ''} ${entrypoint.scriptPath} _${cliCommand}`
  const shell = platform === 'win32' ? await determineWindowsShell(runtime) : await determinePosixShell(runtime)
  let aliases = ''

  switch (shell) {
    case Shell.Bash:
      aliases = composeBashCommands(cliCommand, cliAliases, commandAliases, scriptCommand, completionValues)
      break

    case Shell.Fish:
      aliases = composeFishCommands(cliCommand, cliAliases, commandAliases, scriptCommand, completionValues)
      break

    case Shell.Posix:
      aliases = composePosixCommands(cliCommand, cliAliases, commandAliases, scriptCommand)
      break

    case Shell.PowerShell:
      aliases = composePowerShellCommands(cliCommand, cliAliases, commandAliases, scriptCommand, completionValues)
      break

    case Shell.Zsh:
      aliases = composeZshCommands(cliCommand, cliAliases, commandAliases, scriptCommand, completionValues)
      break
  }

  return aliases + EOL
}

const composeZshCommands = (cliCommand: string, cliAliases: string[], commandAliases: Record<string, string[]>, scriptCommand: string, completionValues: string[]) =>
  [
    'autoload -Uz compinit',
    'compinit',
    `function ${cliCommand} { ${scriptCommand} "$@" }`,
    ...cliAliases.map((cliAlias) => `function ${cliAlias} { ${cliCommand} _${cliAlias} "$@" }`),
    composePosixCommandAliases(cliCommand, commandAliases),
    `_${cliCommand}() { _arguments '1:command:(${completionValues.join(' ')})' }`,
    `compdef _${cliCommand} ${[cliCommand, ...cliAliases].join(' ')}`
  ].join(EOL)

export const determinePosixShell = async (runtime: Runtime) => {
  if (runtime !== Runtime.Deno || (await hasDenoPermissions({ env: ['PATH'], run: ['ps'] }))) {
    const shellCommand = (await spawnAsync('ps', ['-p', String(ppid), '-o', 'args='], { env: { PATH: env['PATH'] }, stdio: ['ignore', 'pipe', 'ignore'] })).stdout.toString().trim()

    if ([Shell.Bash, Shell.Fish, Shell.Zsh].includes(shellCommand as Shell)) return shellCommand as Shell
  }

  return Shell.Posix
}

export const determineWindowsShell = async (runtime: Runtime) => {
  if (runtime === Runtime.Deno) {
    if ((await hasDenoPermissions({ env: ['PSModulePath'] })) && env['PSModulePath']) return Shell.PowerShell
    if ((await hasDenoPermissions({ env: ['SHELL'] })) && env['SHELL'] && env['SHELL'].includes('bash')) return Shell.Bash
    if ((await hasDenoPermissions({ env: ['MSYSTEM'] })) && env['MSYSTEM']) return Shell.Bash
  } else {
    if (env['MSYSTEM'] || (env['SHELL'] && env['SHELL'].includes(Shell.Bash))) return Shell.Bash
    if (env['PSModulePath']) return Shell.PowerShell
  }

  return Shell.CommandPrompt
}
