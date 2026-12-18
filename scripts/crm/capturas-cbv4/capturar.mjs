// Uso: node scripts/crm/capturas-cbv4/capturar.mjs <carpeta de salida>
// Levanta vite con el componente real y fotografía 1440 y 390, claro y oscuro: la lista con el estado de cada promesa y el
// resumen, el historial con el estado de cada promesa y el formulario de promesa con el importe de serie.
import { createServer } from 'vite'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-cbv4'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error' })
await servidor.listen()
const navegador = await chromium.launch()
const listo = async (p) => { await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400) }
const foto = async (p, loc, nombre) => {
  const desborda = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  console.log(nombre, 'desborda:', desborda)
  await loc.screenshot({ path: path.join(salida, `${nombre}.png`) })
}
try {
  for (const [ancho, alto, tam] of [[1440, 900, 'ordenador'], [390, 844, 'movil']]) {
    for (const tema of ['claro', 'oscuro']) {
      const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2 })
      await p.goto(`http://localhost:5199/?tema=${tema}`)
      await p.waitForSelector('.cbz-resumen'); await listo(p)
      console.log('resumen:', await p.locator('.cbz-resumen').innerText())
      await foto(p, p.locator('.cbz'), `cbv4-lista-${tam}-${tema}`)
      const taller = p.locator('[data-testid="cobranza-fila"]', { hasText: 'Taller Prueba Hermanos' })
      await taller.getByRole('button', { name: /Historial de gestiones/ }).click(); await listo(p)
      await foto(p, taller, `cbv4-historial-${tam}-${tema}`)
      await p.locator('[data-testid="cobranza-fila"]', { hasText: 'Academia de Muestra' }).getByTestId('cobranza-menu').click()
      await p.getByRole('menuitem', { name: 'Promesa de pago' }).click()
      await p.getByTestId('cobranza-dialogo-promesa').waitFor(); await listo(p)
      await foto(p, p.getByTestId('cobranza-dialogo-promesa'), `cbv4-promesa-${tam}-${tema}`)
      await p.close()
    }
  }
} finally { await navegador.close(); await servidor.close() }
