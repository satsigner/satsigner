import fs from 'node:fs'
import path from 'node:path'
import { writeOut } from './lib.mjs'

export function extractLightning({ ts, appDir, outDir }) {
  const read = file => fs.readFileSync(path.join(appDir, file), 'utf8')
  const constants = read('constants/lightning.ts').split('\n')
    .filter(line => line.startsWith('export const LIGHTNING_BUBBLE_CHART_'))
    .join('\n')
  const layout = read('utils/lightningChannelsBubbleLayout.ts')
  const source = ts.createSourceFile('layout.ts', layout, ts.ScriptTarget.Latest)
  const body = source.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(source)).join('\n')
  const js = ts.transpileModule(`${constants}\n${body}`.replace(/^export /gm, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, removeComments: true }
  }).outputText
  writeOut(path.join(outDir, 'lightning.js'), `/* GENERATED from apps/mobile/constants/lightning.ts and utils/lightningChannelsBubbleLayout.ts */\n${js}`)
}
