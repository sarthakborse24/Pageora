import { preview } from 'vite'
export default async function server() {
  const instance = await preview({ preview: { host: '127.0.0.1', port: 5297, strictPort: true } })
  return async () => {
    await instance.close()
  }
}
