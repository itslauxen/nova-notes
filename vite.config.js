import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// no `npm run dev` não há funções da Vercel: atende só a da agenda e a da prévia de link
const devCalendar = {
  name: 'dev-calendar',
  configureServer(server) {
    for (const name of ['calendar', 'preview']) server.middlewares.use(`/api/${name}`, async (req, res) => {
      let body = ''
      for await (const part of req) body += part
      res.status = (code) => { res.statusCode = code; return res }
      res.json = (data) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(data)) }
      try {
        req.body = JSON.parse(body || '{}')
        const { default: handler } = await server.ssrLoadModule(`/api/${name}.js`)
        await handler(req, res)
      } catch (e) {
        res.status(500).json({ error: e.message })
      }
    })
  },
}

export default defineConfig({
  plugins: [react(), devCalendar],
  server: { port: 5173, open: true },
})
