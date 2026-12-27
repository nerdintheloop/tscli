import { getRuntime, hasDenoPermissions, parse, platform, resolve, Runtime, stat } from './shared.ts'

const getPathStats = async (path: string) => {
  const runtime = getRuntime()

  if (runtime === Runtime.Deno && !(await hasDenoPermissions({ read: [path] }))) return undefined

  try {
    return await stat(path)
  } catch (_) {
    return undefined
  }
}

export const getProjectExecutablePath = async (name: string, cliScriptPath: string) => {
  const cliDirectoryPath = parse(cliScriptPath).dir
  const possibleExecutablePaths: string[] = []
  const runtime = getRuntime()

  if (runtime !== Runtime.Deno || (await hasDenoPermissions({ read: [cliDirectoryPath] }))) {
    possibleExecutablePaths.push(resolve(cliDirectoryPath, name))

    if (platform === 'win32') possibleExecutablePaths.unshift(resolve(cliDirectoryPath, `${name}.cmd`), resolve(cliDirectoryPath, `${name}.exe`))
  }

  if (!nodeModulesExecutablesDirectoryPath) {
    let path = resolve(parse(cliScriptPath).dir, 'node_modules', '.bin')

    if (await isDirectoryPath(path)) nodeModulesExecutablesDirectoryPath = path
    else {
      path = resolve(parse(cliScriptPath).dir, '..', 'node_modules', '.bin')

      if (await isDirectoryPath(path)) nodeModulesExecutablesDirectoryPath = path
    }
  }

  if (nodeModulesExecutablesDirectoryPath) {
    possibleExecutablePaths.push(resolve(nodeModulesExecutablesDirectoryPath, name))

    if (platform === 'win32') possibleExecutablePaths.unshift(resolve(nodeModulesExecutablesDirectoryPath, `${name}.cmd`), resolve(nodeModulesExecutablesDirectoryPath, `${name}.exe`))
  }

  if (possibleExecutablePaths.length > 0) {
    for (const path of possibleExecutablePaths) {
      if (await isFilePath(path)) return path
    }
  }

  return undefined
}

export const isDirectoryPath = async (path: string) => (await getPathStats(path))?.isDirectory() ?? false

export const isFilePath = async (path: string) => (await getPathStats(path))?.isFile() ?? false

let nodeModulesExecutablesDirectoryPath: string | undefined
