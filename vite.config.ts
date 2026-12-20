import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { headers } from './vercel.json'

// Share the same policy across preview, Vercel, Cloudflare Pages and Netlify.
const common = headers.find((rule) => rule.source === '/(.*)')!.headers
const responseHeaders = Object.fromEntries(common.map(({ key, value }) => [key, value]))
const staticHeaders = headers
  .map(({ source, headers }) =>
    [
      source === '/(.*)' ? '/*' : source,
      ...headers.map(({ key, value }) => '  ' + key + ': ' + value),
    ].join('\n'),
  )
  .join('\n\n')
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
      transformIndexHtml() {
        // A fallback for hosts without custom HTTP headers. Framing requires an HTTP header.
        const policy = responseHeaders['Content-Security-Policy'].replace(/; frame-ancestors [^;]+/, '')
        return [
          {
            tag: 'meta',
            attrs: { 'http-equiv': 'Content-Security-Policy', content: policy },
            injectTo: 'head-prepend',
          },
        ]
      },
      closeBundle() {
        const files = readdirSync('dist', { recursive: true, withFileTypes: true })
          .filter((f) => f.isFile() && !['sw.js', '_headers'].includes(f.name))
          .map((f) => (f.parentPath + '/' + f.name).replaceAll('\\', '/').replace(/^.*?dist\//, '/'))
        const hash = createHash('sha256').update(staticHeaders)
        writeFileSync('dist/_headers', staticHeaders + '\n')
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
  preview: { headers: responseHeaders },
  build: { target: 'es2022' },
})
