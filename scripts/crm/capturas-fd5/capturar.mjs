// Uso: node scripts/crm/capturas-fd5/capturar.mjs <carpeta de salida>
// Levanta vite con las secciones reales de FD5 y fotografía 1440 y 390, claro y oscuro, con datos inventados: ficha llena, ficha vacía y
// «Cobrado por mes» con un mes pulsado (filtra Facturas).
import { createServer } from 'vite'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-fd5'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
try {
  for (const [ancho, alto, nombre] of [[1440, 900, 'ordenador'], [390, 844, 'movil']]) {
    for (const tema of ['claro', 'oscuro']) {
      for (const caso of ['lleno', 'vacio']) {
        const pagina = await navegador.newPage({ viewport: { width: ancho, height: ancho > 800 ? 2600 : 4200 }, deviceScaleFactor: 2 })
        await pagina.goto(`http://localhost:5199/?tema=${tema}&caso=${caso}`)
        await pagina.waitForSelector('#fc-sec-cobros')
        await pagina.evaluate(() => document.fonts.ready)
        await pagina.waitForTimeout(900)
        const inter = await pagina.evaluate(() => document.fonts.check('600 16px Inter'))
        const desborda = await pagina.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
        console.log(nombre, tema, caso, 'Inter:', inter, 'desborda:', desborda)
        const foto = async (n, sel) => { const el = pagina.locator(sel); await el.scrollIntoViewIfNeeded(); await el.screenshot({ path: path.join(salida, `fd5-${n}-${caso}-${nombre}-${tema}.png`) }) }
        await foto('1-contratado', '#fc-sec-contratado')
        await foto('2-cobros', '#fc-sec-cobros')
        if (caso === 'lleno') {
          await pagina.getByRole('button', { name: /^noviembre 2026/ }).click()
          await pagina.waitForTimeout(350)
          await foto('3-filtrado-noviembre', '#fc-sec-cobros')
        }
        await pagina.close()
      }
    }
  }
} finally { await navegador.close(); await servidor.close() }
