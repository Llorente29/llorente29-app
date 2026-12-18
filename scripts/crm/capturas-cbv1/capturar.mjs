// Uso: node scripts/crm/capturas-cbv1/capturar.mjs <carpeta de salida>
// Levanta vite con CobranzaTarea real y fotografía 1440 y 390, claro y oscuro, caso lleno y vacío (la lista sola).
import { createServer } from 'vite'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-cbv1'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
try {
  for (const [ancho, alto, nombre] of [[1440, 900, 'ordenador'], [390, 844, 'movil']]) {
    for (const tema of ['claro', 'oscuro']) {
      for (const caso of ['lleno', 'vacio']) {
        const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
        await pagina.goto(`http://localhost:5199/?tema=${tema}&caso=${caso}`)
        await pagina.waitForSelector('.cbz-resumen')
        await pagina.evaluate(() => document.fonts.ready)
        await pagina.waitForTimeout(500)
        const desborda = await pagina.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
        const resumen = await pagina.locator('.cbz-resumen').innerText()
        console.log(nombre, tema, caso, 'desborda:', desborda, '·', resumen)
        await pagina.locator('.cbz').screenshot({ path: path.join(salida, `cbv1-${caso}-${nombre}-${tema}.png`) })
        await pagina.close()
      }
    }
  }
} finally { await navegador.close(); await servidor.close() }
