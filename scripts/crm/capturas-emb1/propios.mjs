// Uso: node scripts/crm/capturas-emb1/propios.mjs <carpeta de salida>
// EMB3 · Los embudos propios: usa la pantalla real con datos inventados (crear un embudo, sus automatizaciones y lo que pide cada
// paso, pasar una ficha a la que le falta algo, perderla con su motivo, cambiar varias a la vez) y la fotografía.
import { createServer } from 'vite'
import { createRequire } from 'module'
import assert from 'assert'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
const { chromium } = createRequire(import.meta.url)('playwright')
const aqui = path.dirname(fileURLToPath(import.meta.url))
const salida = process.argv[2] ?? 'capturas-emb3'
fs.mkdirSync(salida, { recursive: true })
const servidor = await createServer({ configFile: path.join(aqui, 'vite.config.mjs'), logLevel: 'error', server: { port: 5197 } })
await servidor.listen()
const navegador = await chromium.launch()
const errores = []
const abrir = async (ancho, alto, q = '', espera = '.cln-tj', x = {}) => {
  const p = await navegador.newPage({ viewport: { width: ancho, height: alto }, deviceScaleFactor: 2, timezoneId: 'Europe/Madrid', locale: 'es-ES', ...x })
  p.setDefaultTimeout(10_000)
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(`http://localhost:5197/conta/crm/embudos${q}`, { timeout: 60_000 })
  await p.waitForSelector(espera, { timeout: 60_000 })
  await p.mouse.move(ancho / 2, alto - 5)
  await p.waitForTimeout(600)
  return p
}
const foto = async (p, n) => {
  await p.waitForTimeout(250)
  await p.screenshot({ path: path.join(salida, `emb3-${n}.png`) })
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
const en = (p, col, nombre) => p.locator(`[data-columna=${col}] .cln-tj`, { hasText: nombre })
const callar = (p) => p.locator('.tar-tostada').getByRole('button', { name: 'Cerrar aviso' }).click().catch(() => undefined)
const oscuro = (p) => p.locator('.crm-piel').first().evaluate((x) => x.setAttribute('data-tema', 'oscuro'))
try {
  // Un embudo propio: su pestaña, con lo suyo.
  const p = await abrir(1440, 900)
  await p.getByRole('tab', { name: /Rentas/ }).click()
  await en(p, 'pedir', 'Cinco').waitFor()
  assert.match(await p.getByRole('tab', { name: /Rentas/ }).innerText(), /6[\s\S]*1 parado/)
  await foto(p, 'propio')
  // Al pasar sin un dato obligatorio lo pide, lo guarda y pasa; si solo avisa, pasa y lo recuerda.
  await en(p, 'borrador', 'Siete').dragTo(p.locator('[data-columna=visto]'))
  const pide = p.getByRole('dialog', { name: 'Para pasar a «Visto bueno del cliente»' })
  await pide.getByRole('button', { name: 'Guardar y pasar' }).click()
  await pide.getByRole('alert').getByText('Falta NIF').waitFor()
  await foto(p, 'falta-dato')
  await pide.getByRole('textbox', { name: /NIF/ }).fill('X-INVENTADO')
  await pide.getByRole('button', { name: 'Guardar y pasar' }).click()
  await dice(p, 'Persona Inventada Siete está ahora en «Visto bueno del cliente». Recuerda: falta Importe.')
  await p.getByRole('button', { name: 'Deshacer' }).click()
  await dice(p, 'vuelve a «Borrador hecho»')
  // Al perder, el motivo.
  await p.locator('[data-columna=no] h2 button').click().catch(() => undefined)
  await en(p, 'visto', 'Nueve').dragTo(p.locator('[data-columna=no]'))
  const motivo = p.getByRole('dialog', { name: '¿Por qué se pierde Persona Inventada Nueve?' })
  await motivo.getByRole('radio', { name: 'Le parece caro' }).check()
  await foto(p, 'motivo')
  await motivo.getByRole('button', { name: 'Pasar a «No la hace con nosotros»' }).click()
  await dice(p, 'Persona Inventada Nueve está ahora en «No la hace con nosotros».')
  await callar(p)
  // Varias a la vez: la que no puede, se dice; las demás pasan, también a otro embudo.
  for (const n of ['Cuatro', 'Cinco', 'Seis']) { await en(p, 'pedir', n).hover(); await p.getByRole('checkbox', { name: `Elegir Persona Inventada ${n}` }).check() }
  await foto(p, 'varias')
  const barra = p.getByRole('toolbar', { name: 'Cambiar los elegidos' })
  await barra.getByRole('button', { name: 'Quién lo lleva' }).click()
  await p.getByRole('menuitem', { name: 'Luis Ficticio' }).click()
  await dice(p, '3: ahora los lleva Luis Ficticio.')
  assert.equal(await barra.count(), 0)
  await callar(p)
  for (const n of ['Cuatro', 'Cinco']) { await en(p, 'pedir', n).hover(); await p.getByRole('checkbox', { name: `Elegir Persona Inventada ${n}` }).check() }
  await barra.getByRole('button', { name: 'Poner tarea' }).click()
  await p.getByRole('textbox', { name: 'Qué hay que hacer' }).fill('Pedir el DNI')
  await p.getByRole('button', { name: 'Crear 2 tareas' }).click()
  await dice(p, 'Creadas 2 tareas: «Pedir el DNI».')
  await callar(p)
  for (const n of ['Cuatro', 'Cinco']) { await en(p, 'pedir', n).hover(); await p.getByRole('checkbox', { name: `Elegir Persona Inventada ${n}` }).check() }
  await barra.getByRole('button', { name: 'Pasar a…' }).click()
  await foto(p, 'pasar-a')
  await p.getByRole('menuitem', { name: 'Ventas: En conversación' }).click()
  await dice(p, '2 están ahora en «En conversación», de Ventas.')
  await p.getByRole('button', { name: 'Deshacer' }).click()
  await dice(p, '2 vuelven a donde estaban.')
  // La ficha dice lo que falta para seguir, y desde ella se cambia de embudo.
  await p.getByRole('button', { name: 'Persona Inventada Siete', exact: true }).click()
  await p.locator('.cln-ficha').waitFor()
  await p.getByRole('button', { name: 'Pasar a otro embudo' }).click()
  await p.getByRole('menuitem', { name: 'Ventas: Nuevos' }).click()
  await dice(p, 'Persona Inventada Siete está ahora en «Nuevos», de Ventas.')
  await p.waitForURL(/de=ven/)
  await p.getByRole('heading', { name: 'Persona Inventada Siete', level: 1 }).waitFor()

  // Crear un embudo desde cero.
  const c = await abrir(1440, 1000)
  await c.getByRole('button', { name: 'Nuevo embudo' }).click()
  await c.getByRole('button', { name: 'Crear embudo' }).click()
  await c.getByRole('alert').getByText('Ponle un nombre').waitFor()
  await c.getByRole('textbox', { name: 'Nombre del embudo' }).fill('Contratación')
  await c.getByRole('button', { name: /^Automatización/ }).click()
  await c.getByRole('textbox', { name: 'Qué hay que hacer' }).fill('Llamar a {nombre}')
  await c.getByRole('button', { name: 'Listo' }).click()
  await c.getByRole('button', { name: /^Automatización/ }).click()
  await c.getByRole('combobox', { name: 'Qué hace' }).selectOption('avisar')
  await c.getByRole('textbox', { name: 'Qué le dice' }).fill('{nombre} lleva cuatro días sin contestar')
  await c.getByRole('combobox', { name: 'Cuándo' }).selectOption('sin_actividad')
  await c.getByRole('textbox', { name: 'Cuántos días' }).fill('4')
  await c.getByRole('combobox', { name: 'Teléfono o correo' }).selectOption('obligatorio')
  await c.getByRole('combobox', { name: 'Importe' }).selectOption('avisar')
  await foto(c, 'crear')
  await c.locator('.ede-paso', { hasText: 'Perdido' }).click()
  await foto(c, 'crear-motivos')
  await c.locator('.ede-pasos').getByRole('button', { name: 'Paso', exact: true }).click()
  await c.getByRole('textbox', { name: 'Nombre', exact: true }).fill('Firmar')
  await c.getByRole('button', { name: 'Crear embudo' }).click()
  await dice(c, '«Contratación» creado, con 5 pasos.')
  await c.getByRole('tab', { name: 'Contratación', selected: true }).waitFor()
  await callar(c)
  await c.getByRole('button', { name: 'Añadir a Contratación' }).click()
  const alta = c.getByRole('dialog', { name: 'Añadir a Contratación' })
  await alta.getByRole('textbox', { name: 'Nombre' }).fill('Persona Inventada Once')
  await alta.getByRole('button', { name: 'Crear', exact: true }).click()
  await dice(c, 'Persona Inventada Once está en «Nuevo».')
  await c.getByText('hace falta para pasar a «En marcha»').first().waitFor()
  await foto(c, 'ficha')
  await c.getByRole('button', { name: 'Volver al embudo' }).click()
  // Lo guardado se vuelve a leer igual; salir con cambios avisa; quitar con gente dentro no se puede.
  await c.getByRole('button', { name: 'Pasos y automatizaciones' }).click()
  await c.getByText('Con 4 días sin actividad').waitFor()
  assert.equal(await c.getByRole('combobox', { name: 'Teléfono o correo' }).inputValue(), 'obligatorio')
  await c.getByRole('button', { name: 'Quitar el paso' }).click()
  await c.getByText('La ficha que hay aquí pasa a').waitFor()
  await foto(c, 'quitar-paso')
  await c.getByRole('button', { name: 'Quitarlo' }).click()
  await c.getByRole('button', { name: 'Volver a Embudos' }).click()
  await c.getByText('Hay cambios sin guardar.').waitFor()
  await c.getByRole('button', { name: 'Seguir aquí' }).click()
  await c.getByRole('button', { name: 'Guardar cambios' }).click()
  await dice(c, '«Contratación» guardado, con 4 pasos.')
  await en(c, 'emb4-n2', 'Once').waitFor().catch(() => c.locator('.cln-tj', { hasText: 'Once' }).waitFor())
  await c.getByRole('button', { name: 'Pasos y automatizaciones' }).click()
  await c.getByRole('button', { name: 'Quitar el embudo' }).click()
  await c.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await dice(c, 'sin cerrar en este embudo')

  // EMB4 · La tarea con su lista de puntos: elegir una, escribir otra, quién participa; guardado, se lee igual.
  const l = await abrir(1440, 1100, '?embudo=clientes&editar=ren', '.ede-tres')
  const enPaso = async (x) => { await x.locator('.ede-paso', { hasText: 'Pedir datos' }).click(); await x.locator('.ede-auto-abrir', { hasText: 'Pedir los datos fiscales' }).click() }
  await enPaso(l)
  const lista = l.getByRole('combobox', { name: 'Lista de puntos' })
  await lista.selectOption({ label: 'Alta de autónomo · 8 puntos' })
  await l.getByText('Al entrar, a 2 días, a quien lo lleve, con 8 puntos').waitFor()
  await l.getByRole('combobox', { name: 'También participan' }).selectOption({ label: 'Luis Ficticio' })
  await l.getByRole('combobox', { name: 'La siguen, sin hacerla' }).selectOption({ label: 'Marta Supuesta' })
  await l.getByText('Ver 8 puntos').click()
  await foto(l, 'lista-elegida')
  await l.getByRole('button', { name: 'Quitar a Marta Supuesta' }).click()
  await lista.selectOption('nueva')
  await l.getByRole('button', { name: 'Guardar la lista' }).click()
  await l.getByRole('alert').getByText('Escribe al menos un punto.').waitFor()
  await l.getByRole('textbox', { name: 'Puntos, uno por línea' }).fill('1. Pedir el DNI\n2. Pedir el borrador de Hacienda\n\n3. Preguntar por hijos y alquiler')
  await l.getByRole('textbox', { name: 'Nombre de la lista' }).fill('Datos para la renta')
  await foto(l, 'lista-nueva')
  await l.getByRole('button', { name: 'Guardar 3 puntos' }).click()
  await dice(l, 'Lista «Datos para la renta» guardada, con 3 puntos. La tienes también en Plantillas.')
  await callar(l)
  await l.getByRole('button', { name: 'Guardar cambios' }).click()
  await dice(l, '«Rentas» guardado')
  await l.getByRole('button', { name: 'Pasos y automatizaciones' }).click()
  await enPaso(l)
  assert.match(await lista.locator('option:checked').innerText(), /Datos para la renta · 3 puntos/)
  await l.getByRole('button', { name: 'Quitar a Luis Ficticio' }).waitFor()
  const lo = await abrir(1440, 1100, '?embudo=clientes&editar=ren', '.ede-tres')
  await oscuro(lo); await enPaso(lo); await lo.getByRole('combobox', { name: 'Lista de puntos' }).selectOption('pl1'); await lo.getByText('Ver 8 puntos').click(); await foto(lo, 'lista-oscuro')
  const lm = await abrir(390, 844, '?embudo=clientes&editar=ren', '.ede-tres', { hasTouch: true, isMobile: true })
  await enPaso(lm); const sm = lm.getByRole('combobox', { name: 'Lista de puntos' }); await sm.selectOption('pl1'); await lm.getByText('Ver 8 puntos').click(); await lm.getByRole('textbox', { name: 'Qué hay que hacer' }).scrollIntoViewIfNeeded(); await foto(lm, 'lista-movil')

  // Ventas se abre igual; oscuro y móvil.
  const o = await abrir(1440, 900, '?embudo=clientes&editar=ren', '.ede-tres')
  await oscuro(o); await o.locator('.ede-auto-abrir').first().click(); await foto(o, 'editar-oscuro')
  const v = await abrir(1440, 900, '?embudo=clientes&editar=ven', '.ede-tres')
  await v.locator('.ede-paso', { hasText: 'Descartado' }).click()
  await v.getByRole('switch', { name: 'Preguntar el motivo' }).waitFor()
  const movil = { hasTouch: true, isMobile: true }
  const m = await abrir(390, 844, '?embudo=clientes&editar=ren', '.ede-tres', movil); await foto(m, 'editar-movil')
  const m2 = await abrir(390, 844, '?embudo=clientes&de=ren', '.cln-tj', movil)
  await m2.getByRole('checkbox', { name: 'Elegir Persona Inventada Cuatro' }).check(); await m2.getByRole('checkbox', { name: 'Elegir Persona Inventada Cinco' }).check()
  await foto(m2, 'varias-movil')
  const t = await abrir(820, 1100, '?embudo=clientes&editar=ren', '.ede-tres'); await foto(t, 'editar-tableta')
  console.log('errores:', errores)
  process.exitCode = errores.length ? 1 : 0
} catch (e) { console.log('errores hasta aquí:', errores); let i = 0; for (const c of navegador.contexts()) for (const p of c.pages().slice(-1)) await p.screenshot({ path: path.join(salida, `fallo${i++}.png`) }); throw e } finally { await navegador.close(); await servidor.close() }
