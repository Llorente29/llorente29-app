// Uso: node scripts/crm/capturas-fd4/capturar.mjs <carpeta de salida>
// Levanta vite con la maqueta de piezas reales y fotografía 1440 y 390, claro y oscuro, con datos inventados:
// arriba (índice en su sitio), con scroll (pegado y siguiendo la lectura), «Ver como» abierto y «Ver como Laboral».
import { createServer } from 'vite'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-fd4'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
try {
  for (const [ancho, alto, nombre] of [[1440, 900, 'ordenador'], [390, 844, 'movil']]) {
    for (const tema of ['claro', 'oscuro']) {
      const pagina = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
      await pagina.goto(`http://localhost:5198/?tema=${tema}`)
      await pagina.waitForSelector('.fc-indice')
      await pagina.evaluate(() => document.fonts.ready)
      const f = await pagina.evaluate(() => ({ inter: document.fonts.check('600 16px Inter'), fam: getComputedStyle(document.querySelector('.fc-indice-item')).fontFamily.slice(0, 40) }))
      console.log(nombre, tema, 'fuente:', JSON.stringify(f))
      const foto = (n) => pagina.screenshot({ path: path.join(salida, `fd4-${n}-${nombre}-${tema}.png`) })
      await foto('1-arriba')
      // Con scroll: pulsa Obligaciones y espera a que acabe el desplazamiento.
      await pagina.getByRole('button', { name: /^Obligaciones/ }).click()
      await pagina.waitForTimeout(1300)
      await foto('2-pegado-obligaciones')
      await pagina.keyboard.press('Escape')
      await pagina.getByRole('button', { name: /Ver como/ }).click()
      await pagina.waitForTimeout(250)
      await foto('3-ver-como-abierto')
      await pagina.getByRole('menuitemradio', { name: 'Laboral' }).click()
      await pagina.waitForTimeout(1000)
      await pagina.evaluate(() => document.querySelector('.crm-principal').scrollTo({ top: 0 }))
      await pagina.waitForTimeout(300)
      await pagina.getByRole('button', { name: /^Trámites/ }).click()
      await pagina.waitForTimeout(1300)
      await foto('4-ver-como-laboral')
      if (nombre === 'ordenador') { await pagina.keyboard.press('?'); await pagina.waitForTimeout(200); await foto('5-atajos') }
      await pagina.close()
    }
  }
} finally { await navegador.close(); await servidor.close() }
