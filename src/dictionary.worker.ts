import { gunzipSync, strFromU8 } from 'fflate'
let entries: Record<string, string>
self.onmessage = async ({ data: word }: { data: string }) => {
  try {
    if (!entries)
      entries = JSON.parse(
        strFromU8(gunzipSync(new Uint8Array(await (await fetch('/webster.bin')).arrayBuffer()))),
      )
    const forms = [
      word,
      word.replace(/ies$/, 'y'),
      word.replace(/s$/, ''),
      word.replace(/(ed|ing)$/, ''),
      word.replace(/(ed|ing)$/, 'e'),
    ]
    const key = forms.find((w) => Object.hasOwn(entries, w))
    postMessage(key ? entries[key] : 'No entry in the offline English dictionary.')
  } catch {
    postMessage('Dictionary unavailable. Complete the offline download and try again.')
  }
}
