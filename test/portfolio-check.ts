/**
 * Portfolio save names, and signing a file that already carries a signature.
 *   npx tsx test/portfolio-check.ts [signed.pdf outDir]
 */
import { readFileSync, writeFileSync } from 'fs'
import { suggestedSavePath } from '../src/renderer/src/pdf/portfolio'
import { bakeAndSave } from '../src/renderer/src/pdf/save'
import type { DocModel } from '../src/renderer/src/pdf/types'

const eq = (a: string, b: string): void => {
  if (a !== b) throw new Error(`got ${a}, expected ${b}`)
}

async function main(): Promise<void> {
  eq(suggestedSavePath('B.pdf', 'C:\\Jobs\\A.pdf'), 'C:\\Jobs\\B.pdf')
  eq(suggestedSavePath('a.pdf', 'C:\\Jobs\\A.pdf'), 'C:\\Jobs\\a (copy).pdf')
  eq(suggestedSavePath('A.pdf', 'A.pdf'), 'A (copy).pdf')
  const [src, out] = process.argv.slice(2)
  if (src) {
    const b = readFileSync(src)
    const model = {
      fileName: 'x.pdf',
      leaves: [{ id: 'L', srcPage: 1, rotation: 0 }],
      annotations: [
        { id: 't', leafId: 'L', type: 'text', a: { x: 135, y: 330 }, b: { x: 185, y: 350 }, text: 'BL', fontSize: 12, color: '#1d4ed8' }
      ],
      images: {},
      calibrations: {}
    } as unknown as DocModel
    for (const flatten of [false, true]) {
      const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer
      writeFileSync(`${out}/signed-${flatten ? 'flat' : 'plain'}.pdf`, await bakeAndSave(buf, model, { flatten }))
    }
  }
  console.log('OK')
}

void main()
