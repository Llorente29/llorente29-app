// Uso: node scripts/crm/capturas-emb1/formularios.mjs <carpeta de salida>
// EMB8 · Los formularios: usa la pantalla real con datos inventados (crear uno, copiar su enlace, cerrarlo, ponerlo en un correo de la ficha
// y en una automatización que insiste hasta que contesten) y la fotografía. Aquí no sale ningún mensaje.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-emb8'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5196 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, q = '', espera = '.cln-tj', x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(10_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5196/conta/crm/embudos${q}`, { timeout: 60_000 })
  await p.waitForSelector(espera, { timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(600)
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(250)
  await p.screenshot({ path: path.join(salida, `emb8-${n}.png`) })
  const mal = await p.evaluate(() => {
    const r = []
    if (document.documentElement.scrollWidth > window.innerWidth + 1) r.push('desborda')
    const c = document.querySelector('.crm-principal'); if (c && c.scrollWidth > c.clientWidth + 1) r.push('la pantalla se sale de lado')
    if ([...document.querySelectorAll('.cln-tj, .cln-tarjeta, .ede-auto, .tn')].some((t) => t.scrollWidth > t.clientWidth + 1)) r.push('una tarjeta se sale')
    return r
  })
  for (const m of mal) errores.push(`${n}: ${m}`)
}
const dice = async (p, texto) => { await p.locator('.tar-tostada').filter({ hasText: texto }).waitFor(); console.log('✓', texto) }
const callar = (p) => p.locator('.tar-tostada').getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => undefined)
const oscuro = (p) => p.locator('.crm-piel').first().evaluate((x) => x.setAttribute('data-tema', 'oscuro'))
const MOVIL = { hasTouch: true, isMobile: true }
try {
  // La lista: el enlace, el código para la web y cerrarlo.
  const p = await abrir(1440, 1000); await p.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await p.getByRole('button', { name: 'Formularios', exact: true }).click(); await p.getByRole('heading', { name: 'Alta de autónomo' }).waitFor(); await foto(p, 'lista')
  const alta = p.locator('.for-lista > li').filter({ hasText: 'Alta de autónomo' })
  await alta.getByRole('button', { name: 'Copiar enlace' }).click(); await dice(p, 'Enlace de «Alta de autónomo» copiado.')
  assert.match(await p.evaluate(() => navigator.clipboard.readText()), /\/formulario\.html\?t=a{32}$/); await callar(p)
  await alta.getByRole('button', { name: 'Ponerlo en mi web' }).click(); assert.match(await alta.getByRole('textbox', { name: 'Código para la web' }).inputValue(), /^<iframe src=/); await foto(p, 'codigo')
  await p.getByRole('switch', { name: 'Contacto de la web: abierto' }).click(); await dice(p, '«Contacto de la web» vuelve a recibir respuestas.'); await callar(p)
  // Crear uno: lo que falta se dice, y al guardar está en la lista.
  await p.getByRole('button', { name: 'Nuevo formulario' }).click(); await p.getByRole('button', { name: 'Crear formulario' }).click(); await p.getByRole('alert').getByText('Ponle un nombre al formulario').waitFor()
  await p.getByRole('textbox', { name: 'Nombre del formulario' }).fill('Datos para la renta'); await p.getByRole('textbox', { name: 'Título' }).fill('Tus datos para la renta')
  await p.getByRole('combobox', { name: 'Añadir una pregunta' }).selectOption({ label: 'Servicio' }); await p.getByRole('textbox', { name: 'Pregunta 5' }).fill('¿Qué necesitas?')
  await p.getByRole('button', { name: 'Subir «¿Qué necesitas?»' }).click(); assert.equal(await p.getByRole('textbox', { name: 'Pregunta 4' }).inputValue(), '¿Qué necesitas?')
  await foto(p, 'editor'); await p.getByRole('button', { name: 'Crear formulario' }).click(); await dice(p, '«Datos para la renta» creado.'); await p.getByRole('heading', { name: 'Datos para la renta' }).waitFor(); await callar(p)
  await p.locator('.for-lista > li').filter({ hasText: 'Datos para la renta' }).getByRole('button', { name: 'Editar' }).click(); await p.getByRole('button', { name: 'Quitar el formulario' }).click(); await p.getByRole('button', { name: 'Sí, quitarlo' }).click(); await dice(p, '«Datos para la renta» se ha quitado.')
  await p.getByRole('button', { name: 'Volver a Embudos' }).click(); await p.locator('.cln-tj').first().waitFor()
  // Desde la ficha: el enlace entra en el correo, y no se manda nada hasta el botón.
  const f = await abrir(1440, 1000, '?embudo=clientes&de=ven&ficha=v6', '.cln-ficha'); await f.getByRole('group', { name: 'Qué se escribe' }).getByRole('button', { name: 'Correo' }).click()
  await f.getByRole('combobox', { name: 'Poner un formulario' }).selectOption({ label: 'Alta de autónomo' }); await dice(f, 'Aún no se ha mandado.')
  assert.match(await f.getByPlaceholder('Escribe al cliente por correo').inputValue(), /formulario\.html\?t=a{32}&f=d{32}$/); assert.equal(await f.getByRole('textbox', { name: 'Asunto' }).inputValue(), 'Tus datos para el alta'); await callar(f); await foto(f, 'correo')
  // La automatización: un correo con el formulario, tres veces, hasta que conteste; y los mensajes de la cuenta, encendidos a propósito.
  const e = await abrir(1440, 1100, '?embudo=clientes&editar=ven', '.ede-tres')
  await e.locator('.ede-paso').nth(1).click(); await e.getByRole('button', { name: 'Automatización', exact: true }).click(); await e.getByRole('combobox', { name: 'Qué hace' }).selectOption({ label: 'Mandar un correo al cliente' })
  await e.getByRole('textbox', { name: 'Asunto' }).fill('Nos faltan unos datos'); await e.getByRole('combobox', { name: 'Formulario que lleva' }).selectOption({ label: 'Alta de autónomo' })
  assert.match(await e.getByRole('textbox', { name: 'Correo', exact: true }).inputValue(), /\{formulario\}$/)
  await e.getByRole('combobox', { name: 'Si no contesta' }).selectOption({ label: 'Mandarlo 3 veces en total' }); await e.getByText('este correo no saldrá').waitFor(); await foto(e, 'automatizacion')
  await e.getByRole('button', { name: 'Encenderlos' }).click(); await e.getByText('también los de las demás').waitFor(); await e.getByRole('button', { name: 'Sí, encenderlos' }).click(); await dice(e, 'Los mensajes automáticos están encendidos.'); await callar(e)
  await e.getByRole('button', { name: 'Listo' }).click(); await e.getByText('hasta 3 en total, mientras no conteste').waitFor(); await foto(e, 'automatizacion-lista'); await e.getByRole('button', { name: 'Guardar cambios' }).click(); await dice(e, 'guardado, con')
  // Sin ninguno, en oscuro y en el móvil.
  const s = await abrir(1440, 800, '?embudo=clientes&formularios=lista&sinformularios=1', '.for-vacio'); await foto(s, 'vacio')
  const o = await abrir(1440, 1000, '?embudo=clientes&formularios=fo1', '.for-tres'); await oscuro(o); await foto(o, 'editor-oscuro')
  const m = await abrir(390, 844, '?embudo=clientes&formularios=lista', '.for-lista', MOVIL); await foto(m, 'lista-movil')
  const m2 = await abrir(390, 844, '?embudo=clientes&formularios=fo1', '.for-tres', MOVIL); await m2.locator('.for-preguntas').scrollIntoViewIfNeeded(); await foto(m2, 'editor-movil')
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} catch (e) { console.log('errores hasta aquí:', errores); let i = 0; for (const c of navegador.contexts()) for (const p of c.pages().slice(-1)) await p.screenshot({ path: path.join(salida, `fallo${i++}.png`) }); throw e } finally { await navegador.close(); await servidor.close() }
