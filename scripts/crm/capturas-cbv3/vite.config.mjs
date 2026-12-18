import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'
const aqui = path.dirname(fileURLToPath(import.meta.url))
// Sin red: la lectura de Recibos y cobros, el envío y las RPC se sustituyen por datos inventados (falsos.ts).
export default defineConfig({
  root: aqui, plugins: [react()],
  resolve: { alias: [
    { find: /^@\/modules\/conta\/facturacion\/recibos\/datos$/, replacement: path.join(aqui, 'falsos.ts') },
    { find: /^@\/modules\/conta\/services\/bd$/, replacement: path.join(aqui, 'bd-falsa.ts') },
    { find: '@', replacement: path.resolve(aqui, '../../../src') },
  ] },
  server: { port: 5198, strictPort: true, fs: { allow: [path.resolve(aqui, '../../..')] } },
})
