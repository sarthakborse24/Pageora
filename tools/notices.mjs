import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs'
const packages = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
const notices = ['Pageora · Third-party software notices']
for (const [folder, pkg] of Object.entries(packages)) {
  if (!folder || pkg.dev || !existsSync(folder)) continue
  const name = folder.split('node_modules/').at(-1)
  const file = readdirSync(folder).find((filename) => /^licen[sc]e(\.(txt|md))?$/i.test(filename))
  notices.push(
    name +
      ' ' +
      pkg.version +
      ' · ' +
      pkg.license +
      '\n' +
      (file ? readFileSync(folder + '/' + file, 'utf8') : 'https://www.npmjs.com/package/' + name),
  )
}
writeFileSync('public/notices.txt', notices.join('\n\n------------------------------\n\n'))
