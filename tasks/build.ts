import { build as bundle, file, write } from 'bun'
import { tscli } from '../source/index.ts'

export const build = async () => {
  await tscli.$`
    rmdir build
    mkdir build
    cp LICENSE README.md build
  `

  const packageJSON = Object.assign(await file('./package.json').json(), { import: './index.js', types: './index.d.ts' })

  delete packageJSON.devDependencies

  await Promise.all([
    bundle({ entrypoints: ['source/index.ts'], minify: true, outdir: 'build', target: 'node' }),
    write('build/package.json', JSON.stringify(packageJSON, null, '  ')),
    write('build/index.d.ts', (await file('source/types.ts').text()).replace('type tscli =', 'const tscli:'))
  ])

  await tscli.$`log -s Version ${packageJSON.version} build complete`
}
