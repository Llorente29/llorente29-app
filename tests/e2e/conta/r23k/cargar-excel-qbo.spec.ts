/// <reference lib="dom" />
// tests/e2e/conta/r23k/cargar-excel-qbo.spec.ts
//
// R23k · «Cargar las respuestas de QBO (Excel)» en «Datos de los clientes», a 1366 y a 1920, con un Excel INVENTADO
// (regla T11) hecho aquí con las tres hojas del de QBO:
//   1. se elige el Excel: la pantalla lo lee en el navegador y enseña lo que va a guardar (cliente, dato, lo que hay →
//      lo nuevo), lo que no entiende (con su porqué) y «Vas a guardar N datos en N fichas. ¿Guardar?»;
//   2. «Cancelar» no guarda nada; volver a cargarlo y «Sí, guardar» llama a conta_cliente_dato_guardar una vez por dato,
//      con la fuente «QBO (Excel «…»)», y dice lo que ha hecho;
//   3. el fichero no va a ninguna parte: ninguna petición lleva el Excel.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE se simula con datos
// inventados. Nada se escribe: las llamadas que guardarían se apuntan y se contestan con la frase de la base.

import { mkdirSync } from 'node:fs'
import * as XLSX from 'xlsx'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

const DIR = 'docs/conta/capturas/r23k'
type Fila = Record<string, unknown>

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

const dato = (campo: string, ficha: string | null) => ({ campo, ficha, fuentes: {}, coinciden: true, propuesta: null, fuente: null, porque: '', ojo: null, opciones: [], estado: 'mirar' })
const DATOS = {
  resumen: { total: 2, bien: 0, solos: 0, mirar: 2, datosSolos: 0, porCampo: {} },
  clientes: [
    { partyId: '00000000-0000-4000-8000-0000000000f1', codigo: 91001, nombre: 'EMPRESA INVENTADA UNO SL', seFactura: true, estado: 'mirar', notaNombre: null,
      datos: [dato('nombre', 'EMPRESA INVENTADA UNO'), dato('calle', 'Calle Vieja Inventada 1'), dato('cp', null), dato('ciudad', null), dato('provincia', null)] },
    { partyId: '00000000-0000-4000-8000-0000000000f2', codigo: 91002, nombre: 'ANA INVENTADA DOS', seFactura: true, estado: 'mirar', notaNombre: null,
      datos: [dato('nif', 'X0000000T'), dato('calle', null)] },
  ],
  bitrix: { copiar: false, porque: 'Copiar los datos de la ficha a Bitrix24 está apagado: necesita el sí de Julio.' },
}

function excel(): Buffer {
  const wb = XLSX.utils.book_new()
  const hoja = (cab: unknown[], filas: unknown[][]) => XLSX.utils.aoa_to_sheet([['Título'], ['Explicación'], [], cab, ...filas])
  XLSX.utils.book_append_sheet(wb, hoja(['Código', 'Cliente', 'Qué hay que confirmar', 'Lo que tenemos', 'Propuesta de Sumied', 'Pregunta', 'Respuesta de QBO', 'Hecho'], [
    [91001, 'EMPRESA INVENTADA UNO', 'Nombre fiscal', '', null, '¿?', 'EMPRESA INVENTADA UNO SL', null],
    [91002, 'ANA INVENTADA DOS', 'NIF (hay propuesta, falta confirmar)', '', '00000000T', '¿?', '00000000T', null],
  ]), '1 Quién es el cliente')
  XLSX.utils.book_append_sheet(wb, hoja(['Código', 'Cliente', 'Dirección en ERP10', 'Población en ERP10', 'Código postal propuesto', 'Municipio y provincia (callejero)', 'Aviso', 'Respuesta de QBO'], [
    ['91001', 'EMPRESA INVENTADA UNO', 'CL INVENTADA 1 2 B', 'MADRID', '28001', 'Madrid (Madrid)', null, null],
    ['91002', 'ANA INVENTADA DOS', 'CL INVENTADA 2', 'MADRID', '28001', 'Madrid (Madrid)', 'aviso', 'no sé, preguntad'],
  ]), '2 Dirección a confirmar')
  XLSX.utils.book_append_sheet(wb, hoja(['Código', 'Cliente', 'Qué falta', 'En ERP10', 'Respuesta de QBO'], [[91002, 'ANA INVENTADA DOS', 'Correo', null, null]]), '3 No urgente')
  return Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as ArrayBuffer)
}

async function simular(page: Page, Q: string) {
  const llamadas: { f: string; cuerpo: Fila }[] = []
  const tamanos: number[] = []
  const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
  page.on('request', (r) => tamanos.push(r.postDataBuffer()?.length ?? 0))
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Fila) => (String(x.id) === Q ? { ...x, sector: 'gestoria', is_hospitality: false } : x)
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Fila)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Fila) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
  await page.route(/\/rest\/v1\/conta_provincia_cp\?/, (r) => json(r, [{ prefijo: '28', provincia: 'Madrid' }]))
  await page.route(/\/rest\/v1\/conta_cp_municipio\?/, (r) => json(r, [{ cp: '28001', municipio: 'Madrid', municipio_direccion: 'Madrid', tramos: 10 }]))
  await page.route(/\/rest\/v1\/rpc\/(conta_clientes_datos|conta_cliente_dato_guardar)$/, (r) => {
    const f = /\/rpc\/([a-z_]+)$/.exec(r.request().url())![1]
    const cuerpo = (r.request().postDataJSON() ?? {}) as Fila
    if (f === 'conta_clientes_datos') return json(r, DATOS)
    llamadas.push({ f, cuerpo })
    return json(r, { frase: 'Guardado en la ficha.' })
  })
  return { llamadas, tamanos }
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`Cargar las respuestas de QBO (Excel), a ${ancho}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Datos de los clientes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    mkdirSync(DIR, { recursive: true })
    const { llamadas, tamanos } = await simular(page, Q)
    await page.goto(`/conta/ventas/clientes-y-cuotas/datos-de-los-clientes?empresa=${Q}`, { timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Datos de los clientes' })).toBeVisible({ timeout: 30_000 })
    const caja = page.locator('[data-prueba="excel-qbo"]')
    await expect(caja.getByRole('button', { name: 'Cargar las respuestas de QBO (Excel)' })).toBeVisible()
    const fichero = { name: 'respuestas-inventadas.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: excel() }

    // 1 · Lo que va a guardar, lo que no entiende y la pregunta.
    await page.getByLabel('El Excel de las respuestas de QBO').setInputFiles(fichero)
    const cambios = caja.locator('[data-prueba="excel-cambios"]')
    await expect(cambios).toContainText('EMPRESA INVENTADA UNO SL')
    await expect(cambios).toContainText('Calle Vieja Inventada 1')
    await expect(cambios).toContainText('CL INVENTADA 1 2 B')
    await expect(cambios).toContainText('00000000T')
    await expect(caja.locator('[data-prueba="excel-no-entendido"]')).toContainText('no sé, preguntad')
    await expect(caja.locator('[data-prueba="excel-confirmar"]')).toContainText('Vas a guardar 6 datos en 2 fichas. ¿Guardar?')
    await page.evaluate(() => document.fonts.ready)
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/cargar-excel-${ancho}.png`, fullPage: true })

    // 2 · Cancelar no guarda; «Sí, guardar» guarda cada dato, con su fuente.
    await caja.getByRole('button', { name: 'Cancelar' }).click()
    await expect(caja.getByRole('status')).toHaveText('No se ha guardado nada.')
    expect(llamadas).toEqual([])
    await page.getByLabel('El Excel de las respuestas de QBO').setInputFiles(fichero)
    await caja.getByRole('button', { name: 'Sí, guardar 6 datos' }).click()
    await expect(caja.getByRole('status')).toHaveText('Guardados 6 datos en 2 fichas, como confirmados por QBO.')
    expect(llamadas.map((x) => [x.cuerpo.p_campo, x.cuerpo.p_valor])).toEqual([
      ['nombre', 'EMPRESA INVENTADA UNO SL'], ['nif', '00000000T'], ['calle', 'CL INVENTADA 1 2 B'], ['cp', '28001'], ['ciudad', 'Madrid'], ['provincia', 'Madrid']])
    expect(new Set(llamadas.map((x) => x.cuerpo.p_fuente))).toEqual(new Set(['QBO (Excel «respuestas-inventadas.xlsx»)']))
    expect(new Set(llamadas.map((x) => x.cuerpo.p_company))).toEqual(new Set([Q]))
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/guardado-${ancho}.png`, fullPage: true })

    // 3 · El Excel no sale del navegador.
    expect(Math.max(0, ...tamanos)).toBeLessThan(fichero.buffer.length)
    expect(errores).toEqual([])
  })
}
