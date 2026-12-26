import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'
const aqui = path.dirname(fileURLToPath(import.meta.url))
// Las piezas REALES de la ficha, con la base cambiada por una inventada en memoria.
export default defineConfig({
  root: aqui, plugins: [react()], server: { port: 5199, strictPort: true, fs: { allow: [path.resolve(aqui, '../../..')] } },
  resolve: { alias: [{ find: '@/lib/supabase', replacement: path.join(aqui, 'baseInventada.ts') }, { find: '@', replacement: path.resolve(aqui, '../../../src') }] },
})
