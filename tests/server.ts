import { preview } from 'vite'
export default async function server() {
  const instance = await preview({
    preview: { host: '127.0.0.1', port: 5297, strictPort: true },
    plugins: [
      {
        name: 'cloudflare-pages-index-redirect',
        configurePreviewServer(server) {
          server.middlewares.use((req, res, next) => {
            if (req.url !== '/index.html') return next()
            res.writeHead(308, { Location: '/' })
            res.end()
          })
        },
      },
    ],
  })
  return async () => {
    await instance.close()
  }
}
