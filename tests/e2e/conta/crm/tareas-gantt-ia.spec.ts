// tests/e2e/conta/crm/tareas-gantt-ia.spec.ts
//
// GAN1 + CRMI1 · Contra staging, como la administradora de la cuenta A, en ordenador y en móvil. Datos inventados (T11).
//   · El Gantt: una tarea sin fecha está en su fila con «Poner fecha»; ya con ella, su barra; con el teclado se alarga y «Deshacer» la devuelve.
//   · La IA: «Proponer pasos» enseña los que hay y añade solo los elegidos, y «Varias de un tirón» crea las que se dejan marcadas. La respuesta de la
//     IA se sirve aquí (staging no gasta), pero lo que se crea va a la base de verdad.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { crearTarea } from './tareas-comun'

test('el Gantt y la IA de las tareas', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const marca = `${info.project.name} ${Date.now()}`
  await page.route('**/functions/v1/conta-crm-tarea-ia', async (r) => {
    if (r.request().method() === 'OPTIONS') { await r.continue(); return }
    const { que } = r.request().postDataJSON() as { que: string }
    const propuesta = que === 'pasos' ? { pasos: [`Pedir los datos ${marca}`, `Este no ${marca}`], estimado_min: null }
      : { tareas: [`Una ${marca}`, `Otra ${marca}`].map((titulo) => ({ titulo, detalle: null, persona: null, dia: null, cliente: null })) }
    await r.fulfill({ json: { ok: true, propuesta, mensajes: 0, creado_at: new Date().toISOString() }, headers: { 'access-control-allow-origin': '*' } })
  })
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/conta/crm/tareas')
  await expect(page.getByRole('heading', { name: 'Tareas', level: 1 })).toBeVisible({ timeout: 30_000 })
  const aviso = page.locator('.tar-tostada'), titulo = `Prueba Gantt ${marca}`
  await crearTarea(page, titulo)

  await page.getByRole('button', { name: 'Gantt', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Buscar tareas' }).fill(titulo)
  await page.getByRole('button', { name: `Poner fecha a «${titulo}»` }).click()
  await page.getByRole('menuitem', { name: /^Mañana/ }).click()
  await expect(aviso).toContainText(`«${titulo}»: vence mañana.`)
  const barra = page.getByRole('button', { name: new RegExp(`^${titulo}\\. `) })
  await expect(barra).toBeVisible()
  const ancho = (await barra.boundingBox())!.width
  await barra.focus()
  await page.keyboard.press('Shift+ArrowRight')
  await expect(aviso).toContainText('empieza mañana y vence')
  await expect.poll(async () => Math.round((await barra.boundingBox())!.width)).toBeGreaterThan(ancho + 30)
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(aviso).toContainText('vuelve a como estaba')
  await expect.poll(async () => Math.round((await barra.boundingBox())!.width)).toBeLessThan(ancho + 5)
  await page.screenshot({ path: `docs/conta/capturas/crm/tareas-gantt-${info.project.name}.png` })

  // La IA propone y la persona elige.
  await page.locator('.gan-fila .tl-titulo').filter({ hasText: titulo }).click()
  const lado = page.getByRole('region', { name: 'Tarea al lado' })
  await lado.getByRole('button', { name: 'Proponer pasos' }).click()
  await lado.getByRole('checkbox', { name: `Añadir «Este no ${marca}»` }).uncheck()
  await lado.getByRole('button', { name: 'Añadir 1 paso' }).click()
  await expect(aviso).toContainText('1 paso añadido.')
  await expect(lado.locator('.tp-paso').filter({ hasText: `Pedir los datos ${marca}` })).toBeVisible()
  await expect(lado.locator('.tp-paso').filter({ hasText: 'Este no' })).toHaveCount(0)
  await lado.getByRole('button', { name: 'Marcar hecha' }).click()
  await expect(aviso).toContainText('Hecha:')
  await lado.getByRole('button', { name: 'Cerrar el panel' }).click()

  await page.getByRole('button', { name: 'Lista', exact: true }).click()
  await page.getByRole('searchbox', { name: 'Buscar tareas' }).fill('')
  await page.getByRole('button', { name: 'Varias de un tirón' }).click()
  const varias = page.getByRole('dialog', { name: 'Varias tareas de un tirón' })
  await varias.getByRole('textbox', { name: 'Lo que hay que hacer' }).fill('Dos cosas inventadas que hacer')
  await varias.getByRole('button', { name: 'Sacar las tareas' }).click()
  await varias.getByRole('checkbox', { name: `Crear «Otra ${marca}»` }).uncheck()
  await varias.getByRole('button', { name: 'Crear 1 tarea' }).click()
  await expect(aviso).toContainText('1 tarea creada.')
  await expect(page.locator('.tl-titulo').filter({ hasText: `Una ${marca}` })).toBeVisible()
  await expect(page.locator('.tl-titulo').filter({ hasText: `Otra ${marca}` })).toHaveCount(0)
  await page.getByRole('button', { name: `Marcar «Una ${marca}» como hecha` }).click()
  await expect(aviso).toContainText('Hecha:')
  expect(errores, errores.join('\n')).toEqual([])
})
