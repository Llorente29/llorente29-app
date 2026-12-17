// Uso: node scripts/crm/capturas-fd11/capturar.mjs <carpeta de salida>
// Levanta vite con la sección real de FD11 y fotografía 1440 y 390, claro y oscuro, con datos inventados: lista, panel lateral abierto,
// «Hechos» y la ficha vacía.
import { createServer } from 'vite'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-fd11'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
try {
  for (const [ancho, alto, nombre] of [[1440, 900, 'ordenador'], [390, 844, 'movil']]) {
    for (const tema of ['claro', 'oscuro']) {
      for (const caso of ['lleno', 'vacio', 'sinembudo']) {
        const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
        await pagina.goto(`http://localhost:5211/?tema=${tema}&caso=${caso}`)
        await pagina.waitForSelector('#fc-sec-tramites')
        await pagina.evaluate(() => document.fonts.ready)
        await pagina.waitForTimeout(700)
        const desborda = await pagina.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
        console.log(nombre, tema, caso, 'desborda:', desborda)
        await pagina.locator('#fc-sec-tramites').screenshot({ path: path.join(salida, `fd11-1-lista-${caso}-${nombre}-${tema}.png`) })
        if (caso === 'lleno') {
          await pagina.getByRole('tab', { name: /Hechos/ }).click()
          await pagina.waitForTimeout(250)
          await pagina.locator('#fc-sec-tramites').screenshot({ path: path.join(salida, `fd11-2-hechos-${caso}-${nombre}-${tema}.png`) })
          await pagina.getByRole('tab', { name: /Abiertos/ }).click()
        }
        if (caso !== 'vacio') {
          await pagina.getByRole('button', { name: /Abrir el trámite Impuesto de sociedades/ }).click()
          await pagina.waitForTimeout(350)
          await pagina.screenshot({ path: path.join(salida, `fd11-3-panel-${caso}-${nombre}-${tema}.png`) })
        }
        await pagina.close()
      }
    }
  }
} finally { await navegador.close(); await servidor.close() }
