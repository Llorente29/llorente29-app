// Uso: node scripts/crm/capturas-fd6/capturar.mjs <carpeta de salida>
// Levanta vite con LadoFicha real y fotografía 1440 y 390, claro y oscuro, caso lleno y vacío: la página entera (con la columna
// pegajosa tras desplazar) y la columna sola.
import { createServer } from 'vite'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-fd6'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
try {
  for (const [ancho, alto, nombre] of [[1440, 900, 'ordenador'], [390, 844, 'movil']]) {
    for (const tema of ['claro', 'oscuro']) {
      for (const caso of ['lleno', 'vacio']) {
        const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
        await pagina.goto(`http://localhost:5198/?tema=${tema}&caso=${caso}`)
        await pagina.waitForSelector('.fc-lado')
        await pagina.evaluate(() => document.fonts.ready)
        await pagina.waitForTimeout(700)
        const desborda = await pagina.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
        const pos = await pagina.evaluate(() => getComputedStyle(document.querySelector('.fc-lado')).position)
        console.log(nombre, tema, caso, 'desborda:', desborda, 'position:', pos)
        if (nombre === 'ordenador') await pagina.mouse.wheel(0, 900)
        await pagina.waitForTimeout(300)
        await pagina.screenshot({ path: path.join(salida, `fd6-${caso}-${nombre}-${tema}.png`) })
        await pagina.locator('.fc-lado').screenshot({ path: path.join(salida, `fd6-columna-${caso}-${nombre}-${tema}.png`) })
        await pagina.close()
      }
    }
  }
} finally { await navegador.close(); await servidor.close() }
