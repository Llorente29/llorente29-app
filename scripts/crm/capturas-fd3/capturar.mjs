// Uso: node scripts/crm/capturas-fd3/capturar.mjs <carpeta de salida>
// Levanta vite con la maqueta de piezas reales y fotografía 1440 y 390, claro y oscuro, con datos inventados.
import { createServer } from 'vite'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-fd3'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
try {
  for (const [ancho, alto, nombre] of [[1440, 520, 'ordenador'], [390, 900, 'movil']]) {
    for (const tema of ['claro', 'oscuro']) {
      for (const caso of ['lleno', 'vacio']) {
        const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
        await pagina.goto(`http://localhost:5199/?caso=${caso}&tema=${tema}`)
        await pagina.waitForSelector('.fc-cab')
        await pagina.evaluate(() => document.fonts.ready)
        const inter = await pagina.evaluate(() => document.fonts.check('600 16px Inter') && getComputedStyle(document.querySelector('.fc-nombre')).fontFamily)
        await pagina.screenshot({ path: path.join(salida, `fd3-${caso}-${nombre}-${tema}.png`), fullPage: true })
        console.log(caso, nombre, tema, 'fuente:', inter)
        await pagina.close()
      }
    }
  }
} finally { await navegador.close(); await servidor.close() }
