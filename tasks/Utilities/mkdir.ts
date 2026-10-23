import { mkdir as _mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import { cwd } from 'node:process'
import { type FileSystemFunctionArguments } from './shared'

export default async ({ paths }: FileSystemFunctionArguments) => {
  if (paths) {
    const currentDirectoryPath = cwd()

    await Promise.all(paths.map((path) => _mkdir(resolve(currentDirectoryPath, path), { recursive: true })))
  }
}
