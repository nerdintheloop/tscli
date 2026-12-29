import { watch } from 'fs/promises'
import { EOL } from 'node:os'
import { tscli, type CommandFunctionContext, type CommandOutputStreams } from '../source/index.ts'
import { bold } from './shared.ts'

export const develop = async (_: {}, { signal }: CommandFunctionContext) => {
  await tscli.$`
    bun check source tasks
    bun fmt source tasks
  `.capture({ errors: true, output: false })

  const fileHashes: Record<string, string> = {}
  const watcher = watch('.', { recursive: true, signal })

  await tscli.$`log -w Watching source and tasks directories...`

  for await (const file of watcher) {
    const { filename } = file

    if (filename && (filename.endsWith('.json') || filename.endsWith('.toml') || filename.endsWith('.ts'))) {
      if (await Bun.file(filename).exists()) {
        if (!(fileHashes[filename] && fileHashes[filename] === (await getFileHash(filename)))) {
          await tscli.$`log -w Checking and formatting ${bold(filename)}...`

          const [check, format] = (await tscli.$`bun check ${filename} +. bun fmt ${filename}`.capture({ errors: true })).commands as [CommandFunctionContext, CommandFunctionContext]

          if (check.exitCode) {
            const fileErrors = (check.output as CommandOutputStreams)
              .stdout!.toString()
              .trim()
              .split(EOL)
              .filter((line) => line.startsWith(filename))

            if (fileErrors.length > 0) console.error(fileErrors.join(EOL))
          }

          if (!format.exitCode) await tscli.$`log -s "${(format.output as CommandOutputStreams).stderr!.toString().trim()}"`

          fileHashes[filename] = await getFileHash(filename)
        }
      } else if (fileHashes[filename]) delete fileHashes[filename]
    }
  }
}

const getFileHash = async (filePath: string) => (await tscli.$`xxhsum ${filePath}`.capture({ output: 'text' })).stdout.trim().split('  ')[0]!
