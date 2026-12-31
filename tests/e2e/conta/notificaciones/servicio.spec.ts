// tests/e2e/conta/notificaciones/servicio.spec.ts
//
// NOT5 · Las dos hojas para clientes, contra staging, como la cuenta A, en ordenador y en móvil: el informe del año con sus cartas y la radiografía
// con lo que falta. Las respuestas van sembradas; bajar abre la ventana de imprimir, que aquí se cuenta. No se escribe ni se envía nada. Inventado (T11).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

test('El informe del año y la radiografía de un cliente', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const foto = (n: string) => page.screenshot({ path: `docs/conta/capturas/notificaciones/not5-${n}-${info.project.name}.png`, fullPage: true })
  // Lo que se imprime y con qué nombre, sin abrir la ventana del navegador.
  await page.addInitScript(() => { const w = window as unknown as { impresos: string[]; print: () => void }; w.impresos = []; w.print = () => w.impresos.push(`${document.title} | ${document.querySelectorAll('.nts-impreso .nts-hoja').length}`) })
  const hoy = new Date().toISOString(), anio = Number(new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }).slice(0, 4))
  await page.route('**/rest/v1/rpc/conta_cyn_buzon*', (r) => r.fulfill({ json: { anteriores: 0, filas: [{
    id: 'c0100000-0000-4000-8000-0000000c5e01', party_id: CLIENTE, cliente: 'Cafetería Inventada SL', nif: 'B00000000', notificado: null, organismo: 'Agencia Tributaria', via: 'dehu', tipo: 'requerimiento', asunto: 'Requerimiento de facturas inventado',
    detalle: null, referencia: null, puesta_at: hoy, abrir_hasta: hoy, estado: 'contestada', estado_origen: null, abierta_at: hoy, abierta_por: null, plazo_hasta: '2099-01-14', contestada_at: hoy, responsable_id: null, responsable: null,
    tarea_id: null, origen: 'manual', creado_at: hoy, documentos: 0, propuesta: null }] } }))
  await page.route('**/rest/v1/rpc/conta_cyn_simulacro_lista*', (r) => r.fulfill({ json: [{ party_id: CLIENTE, cliente: 'Cafetería Inventada SL', nif: null, con_libros: true, responsable_id: null, responsable: null, hecho_at: hoy, fallo: null, notas: {},
    huecos: { representacion: { n: 1 }, recibidas_sin_pdf: { n: 23, de: 340, eur: 1107.4 }, modelos: { n: 0 } } }] }))

  await page.goto(`/conta/despacho/servicio?de=${CLIENTE}`)
  const hoja = page.getByRole('article', { name: 'Informe de Cafetería Inventada SL' })
  await expect(hoja.getByRole('heading', { name: `En ${anio} no se te ha pasado ninguna carta.` })).toBeVisible({ timeout: 45_000 })
  await expect(hoja.getByText('Requerimiento de facturas inventado')).toBeVisible()
  await page.getByLabel('Lo que se pedía de más y se retiró (€)').fill('418,60')
  await expect(hoja.getByText('418,60 €')).toBeVisible()
  await foto('informe')
  await page.getByRole('button', { name: 'Bajar en PDF' }).click()
  await expect(page.getByText('Preparada la hoja de Cafetería Inventada SL. Sumied no la ha mandado a nadie.')).toBeVisible()

  await page.getByRole('navigation', { name: 'Servicio' }).getByRole('link', { name: 'Radiografía' }).click()
  await page.getByLabel('Cliente', { exact: true }).selectOption({ label: 'Cafetería Inventada SL' })
  const radio = page.getByRole('article', { name: 'Radiografía de Cafetería Inventada SL' })
  await expect(radio.getByRole('heading', { name: 'Si hoy te llamara un inspector, hay 2 cosas que arreglar antes.' })).toBeVisible()
  await expect(radio.getByText('23 de 340 facturas', { exact: false })).toBeVisible()
  await expect(radio.getByText('Vigilancia de notificaciones')).toHaveCount(0)
  await page.getByLabel('Tu precio al mes').fill('25 €')
  await expect(radio.getByText('Vigilancia de notificaciones')).toBeVisible()
  await foto('radiografia')
  await page.getByRole('button', { name: 'Bajar en PDF' }).click()
  expect(await page.evaluate(() => (window as unknown as { impresos: string[] }).impresos)).toEqual([`Informe ${anio} · Cafetería Inventada SL | 1`, 'Radiografía · Cafetería Inventada SL | 1'])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  expect(errores).toEqual([])
})
