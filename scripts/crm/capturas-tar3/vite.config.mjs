import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'
const aqui = path.dirname(fileURLToPath(import.meta.url))
// La pantalla REAL, con la base cambiada por una inventada en memoria (baseInventada.ts) y sin sesión.
export default defineConfig({
  root: aqui, plugins: [react()], server: { port: 5199, strictPort: true, fs: { allow: [path.resolve(aqui, '../../..')] } },
  resolve: { alias: [
    { find: '@/lib/supabase', replacement: path.join(aqui, 'baseInventada.ts') },
    { find: '@/modules/conta/cuenta/contratoCuenta', replacement: path.join(aqui, 'cuentaInventada.ts') },
    { find: '@', replacement: path.resolve(aqui, '../../../src') },
  ] },
})
