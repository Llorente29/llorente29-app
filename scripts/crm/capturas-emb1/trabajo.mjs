// Uso: node scripts/crm/capturas-emb1/trabajo.mjs <carpeta de salida>
// TRR1 · Plantillas › Se repite: poner los habituales, abrir uno, crear, deshacer y dejarlo solo. Con datos inventados: no sale nada.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url)), salida = process.argv[2] ?? 'capturas-trr1'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5193 } })
await servidor.listen()
const navegador = await chromium.launch(), errores = []
for (const [ancho, alto, tema] of [[1440, 900, 'claro'], [390, 844, 'claro'], [1440, 900, 'oscuro']]) {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: ancho < 500 ? 2 : 1, timezoneId: 'Europe/Madrid', locale: 'es-ES' })
  p.setDefaultTimeout(15_000); p.on('pageerror', (e) => errores.push(e.message))
  const foto = async (n) => {
    if (tema === 'oscuro') await p.locator('.crm-piel').first().evaluate((e) => e.setAttribute('data-tema', 'oscuro'))
    await p.waitForTimeout(400); await p.screenshot({ path: path.join(salida, `trr1-${n}-${ancho}-${tema}.png`) })
    const mal = await p.evaluate(() => [document.documentElement, ...document.querySelectorAll('.crm-principal, .pt-panel-cuerpo')].some((e) => e.scrollWidth > e.clientWidth + 1))
    if (mal) errores.push(`${n} a ${ancho}: se sale de lado`)
  }
  const ir = (r) => p.goto(`http://localhost:5193/conta/crm/${r}`, { timeout: 60_000 })
  await ir('plantillas?vista=repite&vacio=1'); await p.getByRole('button', { name: /^Poner los \d+$/ }).waitFor({ timeout: 40_000 }); await foto('empezar')
  await ir('plantillas?vista=repite'); const iva = p.getByRole('button', { name: 'Abrir IVA trimestral (303)' }); await iva.waitFor(); await foto('lista')
  await iva.click(); const panel = p.getByRole('dialog'); await panel.getByRole('button', { name: 'Crear 9 tareas' }).waitFor(); assert.equal(await panel.locator('.trr-grupo').first().evaluate((e) => e.scrollHeight - e.clientHeight), 0, 'la lista se corta'); await foto('panel')
  await panel.getByRole('button', { name: 'Se crea sola' }).click(); await foto('sola'); await panel.getByRole('button', { name: 'Ahora no' }).click()
  await panel.getByRole('button', { name: 'Cambiar a quién y cuándo' }).click(); await panel.getByLabel('Plantilla de la tarea').waitFor(); await foto('cambiar'); await panel.getByRole('button', { name: 'Cancelar' }).click()
  // Uno sin marcar, otro apartado para siempre, y las demás se crean y se deshacen.
  await panel.locator('.trr-grupo li').filter({ hasText: 'Bar de Mentira' }).getByRole('checkbox').uncheck()
  await panel.getByRole('button', { name: 'Apartar a Clínica Imaginaria SLP' }).click()
  await panel.getByRole('button', { name: 'Crear 7 tareas' }).click(); await p.getByText('Creadas 7 tareas para 2 personas. 1 sin responsable').waitFor(); await foto('creadas')
  await p.getByRole('button', { name: 'Deshacer' }).click(); await p.getByText('Quitadas 8 tareas.').waitFor()
  await p.getByRole('button', { name: 'Añadir otro' }).click(); await panel.getByRole('button', { name: 'A quien tiene un servicio' }).click(); await foto('nuevo')
  await panel.getByRole('button', { name: 'Añadir', exact: true }).click(); await panel.getByText('Elige la plantilla de la tarea.').waitFor()
  await p.close()
}
await navegador.close(); await servidor.close()
assert.deepEqual(errores, []); console.log('todo bien')
