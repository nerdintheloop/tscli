import { cp as _cp } from 'node:fs/promises'
import { parse, resolve } from 'node:path'
import { cwd } from 'node:process'
import { isDirectory, type FileSystemFunctionArguments } from './shared'

export default async ({ paths }: FileSystemFunctionArguments) => {
  if (paths && paths.length > 1) {
    const currentDirectoryPath = cwd()
    const destinationPath = resolve(currentDirectoryPath, paths.pop()!)
    const destinationIsDirectory = await isDirectory(destinationPath)

    await Promise.all(
      paths.map(async (path) => {
        const sourcePath = resolve(currentDirectoryPath, path)
        const destinationFilePath = destinationIsDirectory ? resolve(destinationPath, parse(sourcePath).base) : destinationPath

        await _cp(sourcePath, destinationFilePath, { force: true, recursive: true })
      }),
    )
  }
}
