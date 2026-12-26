// Uso: node scripts/crm/capturas-emb1/plantillas.mjs <carpeta de salida>
// CRMP1 · Plantillas: las de tareas, las de serie, las respuestas y «/» en la Bandeja. Con datos inventados: no sale nada.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url)), salida = process.argv[2] ?? 'capturas-crmp1'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5192 } })
await servidor.listen()
const navegador = await chromium.launch(), errores = []
for (const [ancho, alto, tema] of [[1440, 900, 'claro'], [390, 844, 'claro'], [1440, 900, 'oscuro']]) {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: ancho < 500 ? 2 : 1, timezoneId: 'Europe/Madrid', locale: 'es-ES' })
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errores.push(e.message))
  const foto = async (n) => {
    if (tema === 'oscuro') await p.locator('.crm-piel').first().evaluate((e) => e.setAttribute('data-tema', 'oscuro'))
    await p.waitForTimeout(400); await p.screenshot({ path: path.join(salida, `crmp1-${n}-${ancho}-${tema}.png`) })
    const mal = await p.evaluate(() => [document.documentElement, ...document.querySelectorAll('.crm-principal')].some((e) => e.scrollWidth > e.clientWidth + 1))
    if (mal) errores.push(`${n} a ${ancho}: se sale de lado`)
  }
  const ir = (r) => p.goto(`http://localhost:5192/conta/crm/${r}`, { timeout: 60_000 })
  await ir('plantillas'); await p.getByRole('button', { name: 'Abrir la plantilla Alta de autónomo' }).first().waitFor({ timeout: 40_000 }); await p.mouse.move(ancho - 20, alto - 20); await foto('tareas')
  await p.getByRole('button', { name: 'Abrir la plantilla Alta de autónomo' }).first().click(); await p.getByRole('button', { name: 'Guardar cambios' }).waitFor(); await foto('abierta')
  await ir('plantillas?vista=serie'); const una = p.locator('.pt-serie > li').filter({ hasText: 'IVA trimestral (303)' })
  await una.getByText('IVA trimestral (303)').click(); await foto('serie')
  await ir('plantillas?vista=respuestas'); await p.getByRole('button', { name: 'Abrir la respuesta Importe del trimestre' }).click(); await foto('respuestas')
  // «/» en la Bandeja: se elige y se escribe donde estaba.
  await ir(''); await p.locator('.bdj-fila').filter({ hasText: 'Borradores de nóminas' }).click()
  const caja = p.locator('textarea[placeholder^="Escribe a"]')
  if (!await caja.isVisible()) await p.getByRole('tab', { name: 'Responder al cliente' }).click()
  await caja.click(); await caja.pressSequentially('/'); await p.keyboard.type('importe'); await p.getByRole('listbox', { name: 'Respuestas' }).getByRole('option').first().waitFor(); await foto('barra')
  await p.keyboard.press('Enter'); await p.waitForTimeout(200); assert.match(await caja.inputValue(), /el IVA de este trimestre sale a \[importe\]/); await foto('puesta')
  await p.close()
}
await navegador.close(); await servidor.close()
assert.deepEqual(errores, []); console.log('todo bien')
