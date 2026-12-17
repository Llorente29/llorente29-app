import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { fileURLToPath } from 'url'
const aqui = path.dirname(fileURLToPath(import.meta.url))
export default defineConfig({ root: aqui, plugins: [react()], resolve: { alias: { '@': path.resolve(aqui, '../../../src') } }, server: { port: 5199, strictPort: true, fs: { allow: [path.resolve(aqui, '../../..')] } } })
