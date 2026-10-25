import { ExitCode, Runtime, type SpawnOptions, getRuntime, platform, spawnAsync } from './shared.ts'
import type { ChildProcessContext } from './types.ts'

export type ChildProcessOutput = {
  error?: unknown
  exitCode: number
  stderr?: Buffer
  stdout?: Buffer
}

export const runChildProcess = (context: ChildProcessContext, captureInput: boolean, captureOutput: boolean, env: Record<string, string>, signal: AbortSignal) => {
  const runtime = getRuntime()
  const runChildProcessFunction = runtime === Runtime.Bun ? runChildProcessBun : runtime === Runtime.Deno ? runChildProcessDeno : runChildProcessNode

  return runChildProcessFunction(context, captureInput, captureOutput, env, signal)
}

export const runChildProcessBun = async (context: ChildProcessContext, captureInput: boolean, captureOutput: boolean, env: Record<string, string>, signal: AbortSignal) => {
  const { command, executablePath } = context
  const childProcess = Bun.spawn({
    cmd: [executablePath, ...command.args],
    env,
    onExit: (_, __, ___, error) => {
      if (error) output.error = error
    },
    signal,
    stdio: [captureInput ? 'inherit' : null, captureOutput ? 'pipe' : 'inherit', captureOutput ? 'pipe' : 'inherit']
  })
  const output: ChildProcessOutput = { exitCode: 0 }

  if (captureOutput) {
    const [stderr, stdout] = await Promise.all([Bun.readableStreamToArrayBuffer(childProcess.stderr!), Bun.readableStreamToArrayBuffer(childProcess.stdout!)])

    output.stderr = Buffer.from(stderr)
    output.stdout = Buffer.from(stdout)
  }

  await childProcess.exited

  output.exitCode = childProcess.exitCode ?? ExitCode.Failure

  return output
}

export const runChildProcessDeno = async (context: ChildProcessContext, captureInput: boolean, captureOutput: boolean, env: Record<string, string>, signal: AbortSignal) => {
  const { command, executablePath } = context
  const output: ChildProcessOutput = { exitCode: 0 }
  const denoCommand = new Deno.Command(executablePath, {
    args: command.args,
    clearEnv: true,
    env,
    signal,
    stderr: captureOutput ? 'piped' : 'inherit',
    stdin: captureInput ? 'inherit' : 'null',
    stdout: captureOutput ? 'piped' : 'inherit'
  })

  if (captureOutput) {
    const { code, stderr, stdout } = await denoCommand.output()

    output.exitCode = code
    output.stderr = Buffer.from(stderr)
    output.stdout = Buffer.from(stdout)
  } else output.exitCode = (await denoCommand.spawn().output()).code

  return output
}

export const runChildProcessNode = async (context: ChildProcessContext, captureInput: boolean, captureOutput: boolean, env: Record<string, string>, signal: AbortSignal) => {
  const { command, executablePath } = context
  const options: SpawnOptions = { env, signal, stdio: [captureInput ? 'inherit' : null, captureOutput ? 'pipe' : 'inherit', captureOutput ? 'pipe' : 'inherit'] }

  if (platform === 'win32') options.windowsHide = true

  const { error, exitCode, stderr, stdout } = await spawnAsync(executablePath, command.args, options)
  const output: ChildProcessOutput = { exitCode }

  if (error) output.error = error

  if (captureOutput) {
    output.stderr = stderr
    output.stdout = stdout
  }

  return output
}
