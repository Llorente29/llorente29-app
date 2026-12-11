/// <reference lib="dom" />
// tests/e2e/conta/e9c/situacion.spec.ts
//
// E9c · «Recibos y cobros» › «Situación de cobros (PDF)». E9d: y «Devuelto: te deben» de la pantalla es «Te deben hoy» del PDF. (maqueta e9_pdf_v2 aprobada por Julio el 11/12): el botón de la
// barra genera el informe de la empresa a fecha de hoy y lo DESCARGA (nada se envía). Se baja el PDF y se leen sus cifras:
//   · página 1: «Situación de cobros», «A fecha de» hoy, «Te deben hoy» con sus clientes, el impago de los dos meses, lo
//     recuperado, la antigüedad, la concentración, «Qué hacer, en este orden» (los cuatro grupos suman «Te deben») y los
//     10 que más deben con sus etiquetas;
//   · anexo: todos los que deben, «Pagado después de devolverse», «Cómo se cuenta» (con los pagadores sin ficha) y el pie
//     «Hecho con Sumied · n / N» en cada página;
//   · los nombres, sin notas entre paréntesis ni «SOLO LABORAL»;
//   · opción A (Julio, 11/12): la cuota del pagador sin ficha cuenta en «Te deben», en el impago y en su grupo, con su fila
//     «Sin ficha (hay que asignarlas)» y la frase bajo las cajas.
// Y arriba, la frase de lo descargado (regla 8). Las páginas del PDF van como PNG (dibujadas con pdfjs en el navegador de
// la prueba) a docs/conta/capturas/e9c, con el PDF: salen en el artefacto «capturas» del run.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que se lee se simula (la siembra del
// E9b más dos meses de devoluciones y lo cargado por GoCardless): staging no recibe nada. Todo inventado (T11).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { test, expect, type Page, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { hoy, impagados, recibosDelMes, simular } from '../e9b/siembra'
import { encender } from '../d5/comun'

const DIR = 'docs/conta/capturas/e9c'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'content-range': '*/*' }, body: JSON.stringify(cuerpo) })
const mesAntes = (mes: string) => { const [a, m] = mes.split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}` }
const dias = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)

/** El texto de cada página de un PDF, por pdfjs (el mismo lector que usa Sumied). */
async function paginasDelPdf(b: Buffer): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const doc = await pdfjs.getDocument({ data: new Uint8Array(b), useSystemFonts: false }).promise
  const out: string[] = []
  for (let i = 1; i <= doc.numPages; i++) out.push((await (await doc.getPage(i)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ').replace(/\s+/g, ' '))
  return out
}

/** Las páginas del PDF en PNG: pdfjs dibuja cada una en un lienzo de una página en blanco y se fotografía. */
async function paginasEnPng(page: Page, pdf: Buffer, n: number) {
  const p = await page.context().newPage()
  await p.setViewportSize({ width: 1240, height: 1754 })
  await p.route('https://e9c.invalid/**', (r) => {
    const f = r.request().url().endsWith('pdf.worker.min.mjs') ? 'pdfjs-dist/legacy/build/pdf.worker.min.mjs' : r.request().url().endsWith('pdf.min.mjs') ? 'pdfjs-dist/legacy/build/pdf.min.mjs' : null
    if (!f) return r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><html><body style="margin:0;background:#fff"></body></html>' })
    return r.fulfill({ status: 200, contentType: 'text/javascript', body: readFileSync(`node_modules/${f}`) })
  })
  await p.goto('https://e9c.invalid/')
  await p.evaluate(async (b64) => {
    const pdfjs = await import('https://e9c.invalid/pdf.min.mjs' as string) as { GlobalWorkerOptions: { workerSrc: string }; getDocument: (o: unknown) => { promise: Promise<{ numPages: number; getPage: (i: number) => Promise<{ getViewport: (o: { scale: number }) => { width: number; height: number }; render: (o: unknown) => { promise: Promise<void> } }> }> } }
    pdfjs.GlobalWorkerOptions.workerSrc = 'https://e9c.invalid/pdf.worker.min.mjs'
    const datos = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
    const doc = await pdfjs.getDocument({ data: datos }).promise
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i)
      const vp = pg.getViewport({ scale: 1240 / 595.28 })
      const c = document.createElement('canvas')
      c.width = Math.round(vp.width); c.height = Math.round(vp.height); c.id = `p${i}`; c.style.display = 'block'
      document.body.appendChild(c)
      await pg.render({ canvasContext: c.getContext('2d')!, viewport: vp, canvas: c }).promise
    }
  }, pdf.toString('base64'))
  for (let i = 1; i <= n; i++) await p.locator(`#p${i}`).screenshot({ path: `${DIR}/situacion_pagina-${i}.png` })
  await p.close()
}

test('«Situación de cobros (PDF)»: se descarga el informe de hoy y sus cifras cuadran', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Recibos y cobros, en el ordenador')
  test.setTimeout(150_000)
  await page.setViewportSize({ width: 1366, height: 768 })
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
  const Q = r.datos?.[0]?.id
  if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
  const { mes } = await simular(page, Q)
  await encender(page, ['conta_nucleo'])

  // Lo devuelto: lo del E9b (este mes) y el mes anterior: el 3 repite, uno nuevo con notas en su nombre debe el mes
  // anterior y otro lo pagó por el banco después de devolverse. Lo cargado por GoCardless, por mes.
  const antes = mesAntes(mes)
  const rec = recibosDelMes(mes)
  const imp = impagados(mes, rec)
  const cuota = (gc: string, party: string, cliente: string, cent: number, x: Record<string, unknown> = {}) => ({
    gc_id: gc, recibo_id: null, party_id: party, cliente, mes: antes, estado_gc: 'failed', fecha: `${antes}-01`, devuelto_el: `${antes}-03`, cent,
    motivo: 'Sin saldo en la cuenta', pagado_por: null, pagado_el: null, correo: null, ...x,
  })
  const imp2 = {
    ...imp,
    cuotas: [...imp.cuotas,
      cuota('PM-E9C-A3', rec.recibos[2].party_id, rec.recibos[2].nombre, 3630),
      cuota('PM-E9C-A6', '00000000-0000-4000-8000-0000000e9c66', 'EMPRESA INVENTADA SEIS SL (PERSONA DE PRUEBA) SOLO LABORAL', 12100),
      cuota('PM-E9C-A7', '00000000-0000-4000-8000-0000000e9c77', 'Persona Inventada Siete', 6050, { pagado_por: 'banco', pagado_el: `${antes}-20` }),
    ],
  }
  await page.route(/\/rest\/v1\/rpc\/conta_impagados/, (r) => json(r, imp2))
  const leidos: string[] = []
  await page.route(/\/rest\/v1\/conta_gc_cobro\?/, (r) => {
    leidos.push(r.request().url())
    return json(r, [
      { fecha: `${antes}-01`, importe: 1000, estado: 'paid_out' }, { fecha: `${antes}-01`, importe: 89, estado: 'failed' },
      { fecha: `${mes}-01`, importe: 1200.40, estado: 'paid_out' }, { fecha: `${mes}-02`, importe: 300, estado: 'submitted' }, { fecha: `${mes}-02`, importe: 50, estado: 'cancelled' },
    ])
  })

  await page.goto(`/conta/ventas/recibos-y-cobros?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
  const pantalla = page.locator('[data-pantalla="recibos-y-cobros"]')
  await expect(pantalla).toHaveAttribute('data-cargada', 'si', { timeout: 40_000 })
  const boton = pantalla.getByRole('toolbar', { name: 'La barra' }).getByRole('button', { name: 'Situación de cobros (PDF)' })
  await expect(boton).toBeEnabled()
  // A 1366, la barra entera dentro: el botón nuevo no empuja nada fuera.
  const barra = await pantalla.locator('.tb').evaluate((tb) => ({ cabe: tb.scrollWidth <= tb.clientWidth + 1, boton: (() => { const b = tb.querySelector('[data-situacion-pdf]')!.getBoundingClientRect(); const t = tb.getBoundingClientRect(); return b.right <= t.right + 1 })() }))
  expect(barra, 'la barra cabe a 1366, con el botón dentro').toEqual({ cabe: true, boton: true })
  mkdirSync(DIR, { recursive: true })
  // E9d · Un único dato (Julio, 11/12): en el mes de hoy, «Devuelto: te deben» de la pantalla es «Te deben hoy» del PDF, al
  // céntimo, aunque los recibos guardados no lleven lo del mes anterior (la cuota de 36,30 del 3 y la de 121,00 de un cliente
  // sin recibo este mes): la pantalla lo lee en vivo. 532,40 (lo del mes) + 36,30 + 121,00 = 689,70.
  const teDeben = pantalla.locator('.cif').filter({ hasText: 'Devuelto: te deben' })
  await expect(teDeben).toContainText('689,70 €')
  await expect(pantalla.locator('[data-no-cuadra]'), 'la pantalla no dice que no cuadra').toHaveCount(0)
  await page.screenshot({ path: `${DIR}/2_te-deben-en-la-pantalla-1366.png` })

  const bajada = page.waitForEvent('download', { timeout: 60_000 })
  await boton.click()
  const d = await bajada
  expect(d.suggestedFilename()).toBe(`situacion-cobros_gestoria-de-prueba-norte_${hoy()}.pdf`)
  const pdf = readFileSync((await d.path())!)
  writeFileSync(`${DIR}/situacion.pdf`, pdf)
  // Regla 8: arriba, lo descargado y con qué cifra.
  await expect(pantalla.locator('[data-hecho]')).toContainText('te deben 689,70 € de 5 clientes. No se ha enviado a nadie.')
  await expect(teDeben, 'después de descargar, la misma cifra').toContainText('689,70 €')
  expect(leidos.length, 'lo cargado se lee de conta_gc_cobro de la empresa').toBeGreaterThan(0)
  expect(leidos[0]).toContain(`company_id=eq.${Q}`)

  const paginas = await paginasDelPdf(pdf)
  console.log(`── E9c · el PDF (${paginas.length} páginas) ──\n${paginas.map((p, i) => `[${i + 1}] ${p}`).join('\n')}\n── fin del PDF ──`)
  const todo = paginas.join(' ')
  const [p1] = paginas
  const fecha = `${hoy().slice(8, 10)}/${hoy().slice(5, 7)}/${hoy().slice(0, 4)}`
  expect(p1).toContain('Situación de cobros')
  expect(p1).toContain(`A fecha de ${fecha}`)
  expect(p1).toContain('Gestoría de Prueba Norte · recibos devueltos desde noviembre')
  // Te deben: 314,60 (repite) + 72,60 (nuevo) + 24,20 (lo reclamó a su banco) + 121,00 (el del mes anterior) + 157,30
  // (el pagador sin ficha, opción A).
  expect(p1).toMatch(/Te deben hoy 689,70 € 5 clientes/)
  // Impago: el mes anterior 217,80 (lo pagado después incluido) de 1.089,00; este mes 375,10 de 1.500,40 (sin la anulada).
  expect(p1).toMatch(/Impago de [a-z]+ 20,0 % 217,80 € devueltos de 1\.089 € cargados por GoCardless/)
  expect(p1).toMatch(/Impago de [a-z]+ 35,5 % 532,40 € de 1\.500 € cargados por GoCardless · aún llegan devoluciones/)
  // E9d · Con su nombre entero: no es «Recuperado este mes» de la pantalla.
  expect(p1).toMatch(/Recuperado de los devueltos de [a-z]+ 27,8 % 60,50 € de 217,80 € devueltos/)
  expect(p1).not.toMatch(/Recuperado de [a-z]+ \d/)
  expect(p1).toContain('Concentración 100,0 %')
  const masDe30 = dias(`${antes}-01`, hoy()) > 30
  expect(p1).toMatch(/1 · Llamar hoy: repiten impago 1 cliente · 314,60 €/)
  expect(p1).toMatch(/2 · No volver a cargarles por GoCardless 1 cliente · 24,20 €/)
  expect(p1).toMatch(new RegExp(`3 · Reclamar .*${masDe30 ? '1 cliente · 121,00 €' : '0 clientes · 0,00 €'}`))
  expect(p1).toMatch(new RegExp(`4 · Aviso a los nuevos.*${masDe30 ? '2 clientes · 229,90 €' : '3 clientes · 350,90 €'}`))
  expect(p1).toContain('Incluye 1 cuota sin ficha (157,30 €): asígnala a su cliente en Recibos y cobros.')
  expect(p1).toContain('Los 10 que más deben')
  expect(p1).toMatch(/Repite/)
  expect(p1).toMatch(/Reclamó a su banco/)
  expect(todo).toContain('EMPRESA INVENTADA SEIS SL')
  expect(todo).not.toMatch(/PERSONA DE PRUEBA|SOLO LABORAL/)
  expect(todo).toContain('Anexo · todos los que deben')
  expect(todo).toMatch(/SIN FICHA \(HAY QUE ASIGNARLAS\) Pagador en GoCardless: PAGADOR SIN FICHA DE PRUEBA Sin saldo en la cuenta — 157,30 € 157,30 €/)
  expect(todo).toMatch(/5 clientes [\d.,]+ € [\d.,]+ € 689,70 €/)
  expect(todo).toMatch(/Pagado después de devolverse Cliente Pagado PERSONA INVENTADA SIETE 60,50 € 1 cliente 60,50 €/)
  // «Sin ficha» va en negrita y «:» pegado, cada palabra por su lado: pdfjs los lee separados.
  expect(todo).toMatch(/Sin ficha ?: una cuota devuelta de un pagador de GoCardless que aún no está atado a su cliente; cuenta en «Te deben» \(157,30 €\), por pagador\./)
  expect(todo).toContain('Pagado: el dinero está en el banco o en GoCardless. Debe: no ha llegado por ninguna vía.')
  paginas.forEach((p, i) => expect(p).toContain(`Hecho con Sumied · ${i + 1} / ${paginas.length}`))

  // Las páginas en PNG, para revisarlas al lado de la maqueta (el PDF va también en el artefacto): si pdfjs no puede
  // dibujarlas en este navegador, se dice y la prueba sigue: lo que se comprueba es el PDF, arriba.
  await paginasEnPng(page, pdf, paginas.length).catch((e) => console.log(`── E9c · no se han podido sacar las páginas en PNG: ${e instanceof Error ? e.message : String(e)} ──`))
  await page.screenshot({ path: `${DIR}/1_barra-con-el-boton-1366.png` })
  expect(errores, 'sin errores en la página').toEqual([])
})
