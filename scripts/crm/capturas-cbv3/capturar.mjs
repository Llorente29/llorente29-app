// Uso: node scripts/crm/capturas-cbv3/capturar.mjs <carpeta de salida>
// Levanta vite con los componentes reales y fotografía 1440 y 390, claro y oscuro: la lista (con «Reclamar» y la propuesta
// de suspensión), el diálogo «Reclamar» antes de enviar, su resultado y la tarjeta «Cobranza de fin de mes».
import { createServer } from 'vite'
import { createRequire } from 'module'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-cbv3'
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
      await p.goto(`http://localhost:5198/?tema=${tema}&caso=lista`)
      await p.waitForSelector('.cbz-resumen'); await listo(p)
      await foto(p, p.locator('.cbz'), `cbv3-lista-${tam}-${tema}`)
      await p.locator('[data-testid="cobranza-fila"]', { hasText: 'Taller Prueba Hermanos' }).getByTestId('cobranza-reclamar').click()
      await p.getByTestId('cobranza-reclamo-frase').waitFor(); await listo(p)
      await foto(p, p.getByTestId('cobranza-dialogo-reclamar'), `cbv3-reclamar-antes-${tam}-${tema}`)
      await p.getByTestId('cobranza-reclamar-enviar').click()
      await p.getByTestId('cobranza-reclamo-resultado').waitFor(); await listo(p)
      await foto(p, p.getByTestId('cobranza-dialogo-reclamar'), `cbv3-reclamar-enviado-${tam}-${tema}`)
      await p.goto(`http://localhost:5198/?tema=${tema}&caso=ajuste`)
      await p.getByTestId('cobranza-ajuste').waitFor()
      await p.getByTestId('cobranza-generar').click()
      await p.getByTestId('cobranza-ajuste-frase').waitFor(); await listo(p)
      await foto(p, p.getByTestId('cobranza-ajuste'), `cbv3-ajuste-${tam}-${tema}`)
      await p.close()
    }
  }
} finally { await navegador.close(); await servidor.close() }
