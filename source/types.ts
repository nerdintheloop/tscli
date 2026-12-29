export type ChildProcessContext = {
  type: 'child-process'
  command: ParsedCommand
  error?: unknown
  executablePath: string
  exitCode?: number
  output?: unknown
  path: Context[]
}

export type CLIConfiguration = {
  env?: Record<string, string>
  functions?: Record<string, CommandFunction>
  preserveEnv?: boolean
  processExit?: boolean
  runtime?: Runtime
  runtimeFlags?: string
}

export type CLIContext = {
  type: 'cli'
  abortController: AbortController
  commandDefinitions: Map<string, CommandDefinition>
  commandSequence: (CommandContext | CommandContext[])[]
  entrypoint: ScriptLocation
  executablePaths: Record<string, string>
  env: Record<string, string>
  path: Context[]
  preserveEnv: boolean
  processExit: boolean
  runtimeFlags?: string
  shellAliases?: string[]
  shellCommand?: string
  source: string
}

export type CLIDefinition = {
  commandDefinitions: Map<string, CommandDefinition>
  shellAliases?: string[]
}

export type CLIFlags = {
  help?: boolean
  shell?: boolean
}

export type CLIPromise = Promise<number> & {
  set: (configuration: CLIConfiguration) => Promise<number>
}

export type CommandContext = ChildProcessContext | CommandFunctionContext

export type CommandDefinition = {
  category?: string
  columnIndex: number
  description?: string
  function?: CommandFunction
  lineIndex: number
  options: Map<string, OptionArgumentDefinition>
  positionals?: Map<string, PositionalArgumentDefinition>
  rest?: RestArgumentDefinition
  shellAliases?: string[]
  source: string
}

export type CommandFunction = (args: CommandFunctionArguments, context: CommandFunctionContext) => void

export type CommandFunctionArguments<A = any> = Record<string, boolean | number | string | string[]> & A

export type CommandFunctionContext = {
  type: 'command-function'
  args: CommandFunctionArguments
  command: ParsedCommand
  definition: CommandDefinition
  error?: unknown
  exitCode?: number
  getHelp(): string
  output?: CommandOutputStreams | unknown
  path: Context[]
  printHelp(): void
  signal: AbortSignal
}

export type CommandOutputStreams = {
  stderr?: Buffer | string
  stdout?: Buffer | string
}

export type CommandSequenceContext = CLIContext | ScriptContext

export type Context = ChildProcessContext | CLIContext | CommandFunctionContext | ScriptContext

export type OptionArgumentDefinition = {
  description?: string
  short?: string
  type?: 'number' | 'string'
}

export type ParsedCommand = {
  args: string[]
  columnIndex?: number
  lineIndex?: number
  name: string
  source: string
}

export type PositionalArgumentDefinition = {
  name: string
  description?: string
  type?: 'number'
}

export type RestArgumentDefinition = {
  name: string
  description?: string
  type?: 'string'
}

export type Runtime = 'bun' | 'deno' | 'node'

export type ScriptCaptureArguments = {
  errors?: boolean
  input?: boolean
  output?: false | 'buffers' | 'json' | 'text'
}

export type ScriptContext = {
  type: 'script'
  captureErrors: boolean | 'first'
  captureInput: boolean
  captureOutput: boolean | 'buffers' | 'json' | 'text'
  commandSequence: (CommandContext | CommandContext[])[]
  entrypoint: ScriptLocation
  path: Context[]
  source: string
}

export type ScriptLocation = {
  columnIndex: number
  functionName: string
  lineIndex: number
  scriptPath: string
  scriptSource?: string | undefined
}

export type ScriptPromise = Promise<{ exitCode: number }> & {
  capture: {
    (): Promise<{ commands: Context[]; error?: unknown; exitCode: number }>
    (args: { input?: true }): Promise<{ commands: Context[]; error?: unknown; exitCode: number }>
    (args: { input?: true; output: false }): Promise<{ error?: unknown; exitCode: number }>
    (args: { input?: true; output: 'buffers' }): Promise<{ error?: unknown; exitCode: number; stderr: Buffer; stdout: Buffer }>
    <T>(args: { input?: true; output: 'json' }): Promise<{ error?: unknown; exitCode: number; json: T }>
    (args: { input?: true; output: 'text' }): Promise<{ error?: unknown; exitCode: number; stderr: string; stdout: string }>
    (args: { errors: false; input?: true }): Promise<{ commands: Context[]; exitCode: number }>
    (args: { errors: false; input?: true; output: false }): Promise<{ exitCode: number }>
    (args: { errors: false; input?: true; output: 'buffers' }): Promise<{ exitCode: number; stderr: Buffer; stdout: Buffer }>
    <T>(args: { errors: false; input?: true; output: 'json' }): Promise<{ exitCode: number; json: T }>
    (args: { errors: false; input?: true; output: 'text' }): Promise<{ exitCode: number; stderr: string; stdout: string }>
    (args: { errors: true; input?: true }): Promise<{ commands: Context[]; errors?: unknown[]; exitCode: number }>
    (args: { errors: true; input?: true; output: false }): Promise<{ errors?: unknown[]; exitCode: number }>
    (args: { errors: true; input?: true; output: 'buffers' }): Promise<{ errors?: unknown[]; exitCode: number; stderr: Buffer; stdout: Buffer }>
    <T>(args: { errors: true; input?: true; output: 'json' }): Promise<{ errors?: unknown[]; exitCode: number; json: T }>
    (args: { errors: true; input?: true; output: 'text' }): Promise<{ errors?: unknown[]; exitCode: number; stderr: string; stdout: string }>
  }
}

export type ScriptResult = {
  commands?: Context[]
  error?: unknown
  errors?: unknown[]
  exitCode: number
  json?: JSON
  stderr?: Buffer | string
  stdout?: Buffer | string
}

export type tscli = {
  (strings: TemplateStringsArray, ...values: unknown[]): CLIPromise
  $: (strings: TemplateStringsArray, ...values: unknown[]) => ScriptPromise
}
