// Extract the first definition for each headword from the plain-text edition.
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
const raw = readFileSync('work/webster.txt', 'utf8').replaceAll('\r', '')
if (!raw.includes('*** END OF THE PROJECT GUTENBERG')) throw new Error('Incomplete dictionary file')
const text = raw.split(/\*\*\* START.*?\*\*\*/)[1].split(/\*\*\* END/)[0]
const dictionary = Object.create(null)
const parts = text.split(/^([A-Z][A-Z' -]*(?:; [A-Z' -]+)*)\n/gm)
for (let i = 1; i < parts.length; i += 2) {
  const meaning = parts[i + 1]
    .match(/^(?:Defn: |1\. )(.*(?:\n[^\n]+)*)/m)?.[1]
    ?.replace(/\s+/g, ' ')
    .trim()
  if (!meaning) continue
  for (const key of parts[i].toLowerCase().split('; ')) dictionary[key.trim()] ??= meaning
}
console.log(Object.keys(dictionary).length + ' offline entries')
writeFileSync('public/webster.bin', gzipSync(JSON.stringify(dictionary)))
