/// <reference lib="dom" />
// tests/e2e/conta/r23h/datos-clientes.spec.ts
//
// R23h · «Datos de los clientes», a 1366 y a 1920:
//   1. arriba «1 cliente bien · 1 se arregla solo · 1 necesita que lo mires»; «Aplicar los que se arreglan solos» abre la
//      confirmación con cuántos datos y qué cambia, y «Sí, aplicar» lo PIDE (conta_clientes_datos_aplicar_pedir, con ese
//      número; R23h2): sale la barra de avance, que sigue a conta_clientes_datos_aplicar_avance hasta que acaba y dice
//      cuántos datos y fichas ha escrito y lo que no, con su porqué;
//   2. el cliente que hay que mirar, con lo que dice cada fuente y la propuesta: elegir y «Guardar en la ficha» llama a
//      conta_cliente_dato_guardar con el valor y su fuente; escribir otro lo manda sin fuente;
//   3. «Buscar los códigos postales» llama a conta-cp-buscar y dice lo que ha encontrado;
//   4. la lista de abajo enseña los tres clientes;
//   5. R23m · «Juntar con…» en la ficha: las candidatas, «Es el mismo cliente» enseña cuál queda y qué pasa a ella
//      (conta_cliente_juntar_ver), «Sí, juntarlas» llama a conta_cliente_juntar y arriba sale lo hecho con «Deshacer»
//      (conta_cliente_juntar_deshacer).
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que la pantalla LEE se simula con datos
// inventados (T11). Nada se escribe: las llamadas que guardarían se apuntan y se contestan con la frase de la base.

import { mkdirSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'

const DIR = 'docs/conta/capturas/r23h'
type Fila = Record<string, unknown>

async function empresa(s: Sesion): Promise<string> {
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const id = (r.datos ?? [])[0]?.id
  if (!id) throw new Error(`La cuenta de prueba A no tiene empresas (HTTP ${r.status}).`)
  return id
}

const DATOS = {
  resumen: { total: 3, bien: 1, solos: 1, mirar: 1, datosSolos: 3, porCampo: { calle: 2, ciudad: 1 } },
  clientes: [
    { partyId: '00000000-0000-4000-8000-0000000000e1', codigo: 91002, nombre: 'ANA INVENTADA DOS', seFactura: true, estado: 'mirar', notaNombre: null, datos: [
      { campo: 'nif', ficha: 'X0000000T', fuentes: { bitrix: 'X0000000T', cegid: '00000003A' }, coinciden: false, propuesta: '00000003A', fuente: 'Cegid (el DNI)',
        porque: 'Una fuente tiene el NIE (X0000000T) y la otra el DNI (00000003A). Un NIE pasa a DNI al obtener la nacionalidad, nunca al revés: se propone el DNI, pero confírmalo.',
        ojo: null, opciones: ['X0000000T', '00000003A'], estado: 'mirar' },
      { campo: 'cp', ficha: null, fuentes: { bitrix: null, cegid: null }, coinciden: true, propuesta: null, fuente: null,
        porque: 'Ninguna fuente tiene el código postal. Pulsa «Buscar los códigos postales» para preguntarlo al callejero de CartoCiudad, o escríbelo.', ojo: null, opciones: [], estado: 'mirar' },
      { campo: 'calle', ficha: 'Calle Inventada 2, 1º B', fuentes: { bitrix: 'Calle Inventada 2, 1º B' }, coinciden: true, propuesta: 'Calle Inventada 2, 1º B', fuente: 'Bitrix24',
        porque: 'La de Bitrix24.', ojo: null, opciones: [], estado: 'solo' }] },
    { partyId: '00000000-0000-4000-8000-0000000000e2', codigo: 91001, nombre: 'EMPRESA INVENTADA UNO SL', seFactura: false, estado: 'solo', notaNombre: null, datos: [] },
    { partyId: '00000000-0000-4000-8000-0000000000e3', codigo: 91003, nombre: 'LUIS INVENTADO TRES', seFactura: true, estado: 'bien', notaNombre: null, datos: [] },
  ],
  bitrix: { copiar: false, porque: 'Copiar los datos de la ficha a Bitrix24 está apagado: necesita el sí de Julio.' },
}

const OTRA = '00000000-0000-4000-8000-0000000000e9'
const JUNTA = {
  queda: { id: OTRA, nombre: 'ANA INVENTADA DOS ERP10', nif: '00000003A' },
  seVa: { id: '00000000-0000-4000-8000-0000000000e1', nombre: 'ANA INVENTADA DOS', nif: null },
  porqueQueda: 'tiene la contabilidad: sus facturas, sus apuntes y su cuenta de cliente',
  movidos: [{ que: 'el código de cliente y la forma de cobro', tabla: 'conta_cobro_cliente', n: 1 }, { que: 'líneas de cuota', tabla: 'conta_linea', n: 2 }],
  avisos: [{ que: 'bitrix', texto: 'En Bitrix24 este cliente tiene dos fichas (91001 y 91002): la de la ficha que se va se queda en ella, archivada. Conviene juntarlas también en Bitrix24.' }],
  frase: 'Juntadas: queda ANA INVENTADA DOS ERP10, porque tiene la contabilidad: sus facturas, sus apuntes y su cuenta de cliente; ANA INVENTADA DOS se archiva. Pasa a la que queda: el código de cliente y la forma de cobro, líneas de cuota (2).',
}

async function simular(page: Page, Q: string) {
  const llamadas: { f: string; cuerpo: Fila }[] = []
  const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
  // La empresa de prueba, como gestoría (igual que la e2e del R23f).
  await page.route(/\/rest\/v1\/company\?/, async (r) => {
    if (r.request().method() !== 'GET') return r.continue()
    const resp = await r.fetch().catch(() => null)
    if (!resp) return
    let cuerpo: unknown = await resp.json().catch(() => null)
    const cambiar = (x: Fila) => (String(x.id) === Q ? { ...x, sector: 'gestoria', is_hospitality: false } : x)
    cuerpo = Array.isArray(cuerpo) ? cuerpo.map((x) => cambiar(x as Fila)) : cuerpo && typeof cuerpo === 'object' ? cambiar(cuerpo as Fila) : cuerpo
    return r.fulfill({ response: resp, body: JSON.stringify(cuerpo) })
  })
  // R23h2 · Aplicar en segundo plano: nada pedido al abrir; pedido, va por la mitad; la siguiente vez, hecho.
  let avances = 0
  let pedido = false
  await page.route(/\/rest\/v1\/rpc\/(conta_clientes_datos|conta_clientes_datos_aplicar_pedir|conta_clientes_datos_aplicar_avance|conta_cliente_dato_guardar|conta_cliente_juntar|conta_cliente_juntar_buscar|conta_cliente_juntar_ver|conta_cliente_juntar_deshacer)$/, (r) => {
    const f = /\/rpc\/([a-z_]+)$/.exec(r.request().url())![1]
    const cuerpo = (r.request().postDataJSON() ?? {}) as Fila
    if (f === 'conta_clientes_datos') return json(r, DATOS)
    // R23m · «Juntar con…».
    if (f === 'conta_cliente_juntar_buscar') return json(r, [{ id: OTRA, nombre: 'ANA INVENTADA DOS ERP10', nif: '00000003A', codigo: null, contabilidad: true, facturas: 4, porque: 'Tiene el mismo NIF' }])
    if (f === 'conta_cliente_juntar_ver') return json(r, { puede: true, ...JUNTA })
    if (f === 'conta_cliente_juntar') { llamadas.push({ f, cuerpo }); return json(r, { union: '00000000-0000-4000-8000-0000000000f1', ...JUNTA }) }
    if (f === 'conta_cliente_juntar_deshacer') { llamadas.push({ f, cuerpo }); return json(r, { frase: 'Deshecho: ANA INVENTADA DOS ERP10 y ANA INVENTADA DOS vuelven a ser dos fichas, como estaban.' }) }
    if (f === 'conta_clientes_datos_aplicar_avance') {
      if (!pedido) return json(r, { estado: 'nada' })
      avances += 1
      return json(r, avances < 2
        ? { estado: 'aplicando', fichas: 2, datos: 3, hechas: 1, escritos: 2, fichasEscritas: 1, fallos: [] }
        : { estado: 'hecho', fichas: 2, datos: 3, hechas: 2, escritos: 2, fichasEscritas: 2, texto: 'Aplicados 2 datos en 2 fichas. 1 no se ha podido escribir: sale abajo, con el porqué.',
            fallos: [{ nombre: 'ANA INVENTADA DOS', campo: 'calle', porque: 'Alguien lo ha cambiado mientras se aplicaba (ahora dice «Calle Inventada 9»): no se ha tocado.' }] })
    }
    llamadas.push({ f, cuerpo })
    if (f === 'conta_clientes_datos_aplicar_pedir') { pedido = true; return json(r, { estado: 'en_cola', fichas: 2, datos: 3, hechas: 0, escritos: 0, fichasEscritas: 0, fallos: [] }) }
    return json(r, { frase: `Guardado en la ficha (antes decía «X0000000T»).` })
  })
  await page.route(/\/functions\/v1\/conta-cp-buscar/, (r) => {
    llamadas.push({ f: 'conta-cp-buscar', cuerpo: (r.request().postDataJSON() ?? {}) as Fila })
    return json(r, { ok: true, buscados: 1, encontrados: 1, quedan: 0, frase: 'Buscados 1 cliente en el callejero de CartoCiudad: ha encontrado el código postal de 1. Salen como propuesta: confírmalos uno a uno.' })
  })
  return llamadas
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`Datos de los clientes, a ${ancho}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Datos de los clientes, en el ordenador')
    test.setTimeout(150_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const Q = await empresa(s)
    mkdirSync(DIR, { recursive: true })
    const llamadas = await simular(page, Q)
    await page.goto(`/conta/ventas/clientes-y-cuotas/datos-de-los-clientes?empresa=${Q}`, { timeout: 30_000 })
    await expect(page.getByRole('heading', { level: 1, name: 'Datos de los clientes' })).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('[data-prueba="resumen-frase"]')).toHaveText('1 cliente bien · 1 se arregla solo · 1 necesita que lo mires')
    await page.evaluate(() => document.fonts.ready)
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/datos-clientes-${ancho}.png`, fullPage: true })

    // 1 · Aplicar, con su confirmación.
    await page.getByRole('button', { name: 'Aplicar los que se arreglan solos' }).click()
    const conf = page.locator('[data-prueba="confirmar"]')
    await expect(conf).toContainText('Se van a escribir 3 datos en 1 ficha de cliente')
    await expect(conf).toContainText('2 calles')
    await expect(conf).toContainText('1 ciudad')
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/confirmar-${ancho}.png`, fullPage: true })
    await conf.getByRole('button', { name: 'Sí, aplicar los 3' }).click()
    const avance = page.locator('[data-prueba="avance-aplicar"]')
    await expect(avance.getByRole('progressbar')).toBeVisible()
    await expect(avance.locator('[data-prueba="linea-avance"]')).toContainText(/Empezando|Aplicando/)
    await expect(page.locator('[data-prueba="aplicar"]').getByRole('button', { name: 'Aplicar los que se arreglan solos' })).toHaveCount(0)
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/aplicando-${ancho}.png`, fullPage: true })
    await expect(avance.locator('[data-prueba="linea-avance"]')).toHaveText('Aplicados 2 datos en 2 fichas. 1 no se ha podido escribir: sale abajo, con el porqué.', { timeout: 15_000 })
    await expect(avance.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
    await expect(page.locator('[data-prueba="fallos"]')).toContainText('ANA INVENTADA DOS · Calle: Alguien lo ha cambiado mientras se aplicaba')
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/aplicado-${ancho}.png`, fullPage: true })
    expect(llamadas.filter((x) => x.f === 'conta_clientes_datos_aplicar_pedir').map((x) => x.cuerpo.p_esperados)).toEqual([3])

    // 2 · El NIF: lo que dice cada fuente, la propuesta y guardarla.
    const nif = page.locator('[data-prueba="dato-nif"]')
    await expect(nif).toContainText('Bitrix24')
    await expect(nif).toContainText('X0000000T')
    await expect(nif).toContainText('Sumied propone: 00000003A (de Cegid (el DNI))')
    await nif.getByRole('button', { name: 'Guardar en la ficha' }).click()
    await expect(nif.getByRole('status')).toHaveText('Guardado en la ficha (antes decía «X0000000T»).')
    const g = llamadas.filter((x) => x.f === 'conta_cliente_dato_guardar')
    expect(g.map((x) => [x.cuerpo.p_campo, x.cuerpo.p_valor, x.cuerpo.p_fuente])).toEqual([['nif', '00000003A', 'Cegid (el DNI)']])
    // El código postal, escrito.
    const cp = page.locator('[data-prueba="dato-cp"]')
    await cp.getByLabel('Escribe el bueno').fill('28051')
    await cp.getByRole('button', { name: 'Guardar en la ficha' }).click()
    await expect(cp.getByRole('status')).toBeVisible()
    expect(llamadas.filter((x) => x.f === 'conta_cliente_dato_guardar').slice(1).map((x) => [x.cuerpo.p_campo, x.cuerpo.p_valor, x.cuerpo.p_fuente])).toEqual([['cp', '28051', null]])

    // 3 · CartoCiudad.
    await page.getByRole('button', { name: 'Buscar los códigos postales' }).click()
    await expect(page.locator('[data-prueba="buscar-cp"]').getByRole('status')).toContainText('ha encontrado el código postal de 1')
    expect(llamadas.filter((x) => x.f === 'conta-cp-buscar').map((x) => x.cuerpo.company_id)).toEqual([Q])

    // 4 · Todos en la lista.
    const todos = page.locator('[data-prueba="todos"]')
    for (const n of ['ANA INVENTADA DOS', 'EMPRESA INVENTADA UNO SL', 'LUIS INVENTADO TRES']) await expect(todos).toContainText(n)
    await expect(page.locator('[data-prueba="bitrix-apagado"]')).toContainText('necesita el sí de Julio')

    // 5 · R23m · «Juntar con…».
    await page.locator('[data-prueba="todos"]').getByRole('button', { name: 'ANA INVENTADA DOS' }).click()
    const junta = page.locator('[data-prueba="ficha"] [data-prueba="juntar"]')
    await expect(junta).toContainText('¿Es el mismo cliente que otra ficha?')
    await junta.getByRole('button', { name: 'Juntar con…' }).click()
    const cand = junta.locator('[data-prueba="juntar-candidatas"]')
    await expect(cand).toContainText('ANA INVENTADA DOS ERP10')
    await expect(cand).toContainText('NIF 00000003A · con contabilidad (4 facturas)')
    await cand.getByRole('button', { name: 'Es el mismo cliente' }).click()
    const conf2 = junta.locator('[data-prueba="juntar-confirmar"]')
    await expect(conf2).toContainText('Queda')
    await expect(conf2).toContainText('porque tiene la contabilidad')
    await expect(conf2).toContainText('líneas de cuota (2)')
    await expect(conf2).toContainText('En Bitrix24 este cliente tiene dos fichas')
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/juntar-confirmar-${ancho}.png`, fullPage: true })
    await conf2.getByRole('button', { name: 'Sí, juntarlas' }).click()
    const hecho = page.locator('[data-prueba="juntar-hecho"]')
    await expect(hecho).toContainText('Juntadas: queda ANA INVENTADA DOS ERP10')
    if (ancho === 1366) await page.screenshot({ path: `${DIR}/juntar-hecho-${ancho}.png`, fullPage: true })
    await hecho.getByRole('button', { name: 'Deshacer' }).click()
    await expect(hecho).toContainText('vuelven a ser dos fichas')
    expect(llamadas.filter((x) => x.f === 'conta_cliente_juntar').map((x) => [x.cuerpo.p_party, x.cuerpo.p_otra])).toEqual([['00000000-0000-4000-8000-0000000000e1', OTRA]])
    expect(llamadas.filter((x) => x.f === 'conta_cliente_juntar_deshacer').map((x) => x.cuerpo.p_union)).toEqual(['00000000-0000-4000-8000-0000000000f1'])
    expect(errores).toEqual([])
  })
}
