import { resolve } from 'node:path'
import { chdir } from 'node:process'
import { tscli } from '../source/index.ts'
import { build } from './build.ts'
import { develop } from './develop.ts'
import { publish } from './publish.ts'
import { green, Icon, red, yellow } from './shared.ts'
import { cd, cp, log, mkdir, rmdir } from './utilities.ts'

chdir(resolve(import.meta.dirname, '..'))

await tscli`
@ tscli

command1

Main:

  build Build the tscli npm package

  publish Publish the tscli npm package
    . token The npm publish token

  develop Watch for file changes and check/format saved files

Utilities:

  cd Change the current working directory
    . path The absolute or relative directory path

  cp Copy files and directories
    ...paths The source path(s) and destination path

  log Log a message with an icon and label
    --error -e Write to stderr and uses the error icon: ${red(Icon.Error)}
    --success -s Use the success icon: ${green(Icon.Success)}
    --wait -w Use the wait icon: ${yellow(Icon.Wait)}
    ...message string The log message

  mkdir Create directories
    ...paths The directory paths

  rmdir Remove directories without files
    ...paths The directory paths

`.set({
  functions: { build, cd, cp, develop, log, mkdir, publish, rmdir },
  runtime: 'bun'
})
