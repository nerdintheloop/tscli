import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { FileSystemFunctionArguments } from './shared'

export default async ({ paths }: FileSystemFunctionArguments) => {
  if (paths) {
    const currentDirectoryPath = cwd()

    await Promise.all(paths.map((path) => rm(resolve(currentDirectoryPath, path), { force: true, recursive: true })))
  }
}
