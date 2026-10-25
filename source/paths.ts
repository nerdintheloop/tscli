import { env, getRuntime, hasDenoPermissions, platform, resolve, Runtime, spawnAsync, stat } from './shared.ts'

export const firstExistingFilePath = async (...filePaths: string[]) => {
  for (const filePath of filePaths) {
    if (await isExistingFilePath(filePath)) return filePath
  }

  return undefined
}

export const getExecutablePath = async (name: string, executablePaths: Record<string, string>): Promise<string | undefined> => {
  const runtime = getRuntime()

  if (runtime === Runtime.Deno && !(await hasDenoPermissions({ run: [name] }))) throw `Deno permissions required to run ${name}`

  let executablePath = executablePaths[name]

  if (!executablePath) {
    const getProjectExecutablePath = runtime === Runtime.Deno ? getProjectExecutablePathDeno : getProjectExecutablePathDefault

    executablePath = await getProjectExecutablePath(name)

    if (executablePath) executablePaths[name] = executablePath
  }

  if (!executablePath) {
    const resolveExecutablePath = runtime === Runtime.Bun ? resolveExecutablePathBun : runtime === Runtime.Deno ? resolveExecutablePathDeno : resolveExecutablePathNode

    executablePath = await resolveExecutablePath(name)

    if (executablePath) executablePaths[name] = executablePath
  }

  return executablePath
}

export const getPathStats = async (path: string) => {
  try {
    return await stat(path)
  } catch (_) {
    return undefined
  }
}

export const getProjectDirectoryPath = (runtime: Runtime) => (runtime === Runtime.Deno ? getProjectDirectoryPathDeno : getProjectDirectoryPathDefault)()

export const getProjectDirectoryPathDefault = async () => {
  let directoryPath = new URL('.', import.meta.url).pathname

  while (directoryPath !== '/') {
    if ((await getPathStats(resolve(directoryPath, 'node_modules')))?.isDirectory() || (await getPathStats(resolve(directoryPath, 'package.json')))?.isFile()) return directoryPath
    directoryPath = resolve(directoryPath, '..')
  }

  return undefined
}

export const getProjectDirectoryPathDeno = async () => {
  let directoryPath = new URL('.', import.meta.url).pathname

  while (directoryPath !== '/') {
    if (!(await hasDenoPermissions({ read: [directoryPath] }))) throw 'Fuck off.'

    if ((await getPathStats(resolve(directoryPath, 'node_modules')))?.isDirectory() || (await getPathStats(resolve(directoryPath, 'package.json')))?.isFile()) return directoryPath

    directoryPath = resolve(directoryPath, '..')
  }

  return undefined
}

export const getProjectExecutablePath = (name: string, runtime: Runtime) => (runtime === Runtime.Deno ? getProjectExecutablePathDeno : getProjectExecutablePathDefault)(name)

export const getProjectExecutablePathDefault = async (name: string) => {
  const projectDirectoryPath = await getProjectDirectoryPathDefault()

  if (projectDirectoryPath) {
    const executablesDirectoryPath = resolve(projectDirectoryPath, 'node_modules', '.bin')
    const possibleExecutablePaths = [resolve(executablesDirectoryPath, name)]

    if (platform === 'win32') possibleExecutablePaths.unshift(resolve(executablesDirectoryPath, `${name}.cmd`), resolve(executablesDirectoryPath, `${name}.exe`))

    return firstExistingFilePath(...possibleExecutablePaths)
  }

  return undefined
}

export const getProjectExecutablePathDeno = async (name: string) => {
  const projectDirectoryPath = await getProjectDirectoryPathDeno()

  if (projectDirectoryPath) {
    const executablesDirectoryPath = resolve(projectDirectoryPath, 'node_modules', '.bin')
    const possibleExecutablePaths = [resolve(executablesDirectoryPath, name)]

    if (platform === 'win32') possibleExecutablePaths.unshift(resolve(executablesDirectoryPath, `${name}.cmd`), resolve(executablesDirectoryPath, `${name}.exe`))

    return firstExistingFilePath(...possibleExecutablePaths)
  }

  return undefined
}

export const isExistingFilePath = async (path: string) => (await getPathStats(path))?.isFile() ?? false

export const isProjectDirectoryPath = async (path: string, runtime: string) =>
  (runtime === Runtime.Deno && (await isExistingFilePath(resolve(path, 'deno.json')))) || (await isExistingFilePath(resolve(path, 'package.json')))

export const resolveExecutablePathBun = (name: string) => Bun.which(name) ?? undefined

export const resolveExecutablePathDeno = (name: string) => {
  // if ((await Deno.permissions.query({ command: name, name: 'run' })).state !== 'granted') return { error: `Deno run permissions are required for ${bold(name)}`, exitCode: ExitCode.PermissionDenied }

  try {
    return resolveExecutablePathNode(name)
  } catch (_) {
    return undefined
  }
}

export const resolveExecutablePathNode = async (name: string) =>
  (await spawnAsync('command', ['-v', name], { env: { PATH: env['PATH'] }, shell: true, stdio: ['ignore', 'pipe', 'ignore'] })).stdout.toString().trim()
