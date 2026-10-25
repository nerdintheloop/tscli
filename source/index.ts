import { runCLI } from './cli.ts'
import { createCLIContext, createScriptContext } from './contexts.ts'
import { runScript } from './scripts.ts'
import { callSiteToScriptLocation, getCallSites } from './shared.ts'
import type { CLIConfiguration, CLIPromise, ScriptCaptureArguments, ScriptPromise } from './types.ts'
export * from './types.ts'

const tscli = (strings: TemplateStringsArray, ...values: unknown[]) => {
  const context = createCLIContext(getCallSites()[1]!, String.raw(strings, ...values))
  const { promise, resolve } = Promise.withResolvers()
  let configuration: CLIConfiguration | undefined

  Error.prepareStackTrace = (_, callSites: NodeJS.CallSite[]) => callSites.map(callSiteToScriptLocation)

  queueMicrotask(async () => await runCLI(context, configuration, resolve))

  return Object.assign(promise, {
    set: (c: CLIConfiguration) => {
      configuration = c
      return promise
    }
  }) as CLIPromise
}

tscli.$ = (strings: TemplateStringsArray, ...values: unknown[]) => {
  const context = createScriptContext(getCallSites()[1]!, String.raw(strings, ...values))
  const { promise, resolve } = Promise.withResolvers()
  let capture = false
  let captureArguments: ScriptCaptureArguments | undefined

  queueMicrotask(async () => await runScript(context, capture, captureArguments, resolve))

  return Object.assign(promise, {
    capture: (c?: ScriptCaptureArguments) => {
      capture = true
      captureArguments = c
      return promise
    }
  }) as ScriptPromise
}

export { tscli }
