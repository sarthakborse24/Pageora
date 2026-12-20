import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const targets = {
  'pdfjs-dist/cmaps': 'cmaps',
  'pdfjs-dist/wasm': 'wasm',
  'pdfjs-dist/standard_fonts': 'fonts',
  'tesseract.js/dist/worker.min.js': 'ocr.js',
  'tesseract.js-core/tesseract-core.wasm.js': 'core.js',
  '@tesseract.js-data/osd/4.0.0/osd.traineddata.gz': 'osd.traineddata.gz',
}
mkdirSync('public/engine', { recursive: true })
for (const [src, dest] of Object.entries(targets))
  cpSync('node_modules/' + src, 'public/engine/' + dest, { recursive: true })
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'offline-library',
      apply: 'build',
      closeBundle() {
        const files = readdirSync('dist', { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile() && f.name !== 'sw.js')
          .map((f) => (f.parentPath + '/' + f.name).replaceAll('\\', '/').replace(/^.*?dist\//, '/'))
        const hash = createHash('sha256')
        for (const f of files) hash.update(f).update(readFileSync('dist' + f))
        const source = readFileSync('tools/sw.js', 'utf8')
        writeFileSync(
          'dist/sw.js',
          'const assets=' +
            JSON.stringify(files) +
            ', version="pageora-' +
            hash.update(source).digest('hex').slice(0, 12) +
            '";\n' +
            source,
        )
      },
    },
  ],
  build: { target: 'es2022' },
})
