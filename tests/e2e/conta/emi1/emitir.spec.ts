/// <reference lib="dom" />
// tests/e2e/conta/emi1/emitir.spec.ts
//
// EMI1 · Emitir una factura de punta a punta en Facturación › Nueva factura, cada noche, como QBO y como Anny (Julio, 17/12).
// El 17/12 Nueva factura de QBO salió con la «Subcuenta de ingreso» vacía: con más de 1.000 subcuentas del grupo 4, la API
// cortaba la lectura y las 7 se quedaban fuera (#1287). Ninguna empresa de prueba tenía tantas, así que ninguna e2e lo vio.
// Esta va contra una cuenta propia (semilla supabase/seeds/conta/seed_emi1_emitir_factura_staging.sql), todo inventado (T11):
//   · la sociedad, como QBO: 1.200 subcuentas 4, serie 3 con la numeración de QBO y su cuenta 70500001;
//   · la autónoma en estimación directa simplificada, como Anny: serie 1 de su actividad, a la 70500000.
// En cada una, como la persona: elegir la empresa, abrir Nueva factura, buscar el cliente, escribir el concepto y la base,
// elegir la serie y la subcuenta de ingreso en su desplegable, y «Emitir». Comprueba:
//   1. el desplegable de la subcuenta de ingreso tiene opciones (las 7 de la empresa, ninguna de otro grupo);
//   2. el número que dice la pantalla antes de emitir es el que sale, el que da la base (conta_venta_series_para_emitir) y
//      con el formato de QBO («{año}/{serie}/{número}»);
//   3. el asiento, leído de la base: la 430 del cliente al debe por el total, la 70x elegida al haber por la base y la 477
//      al haber por el IVA; cuadrado;
//   4. el PDF guardado es el de esa factura y de ese emisor: su nombre, su NIF, el número y el cliente; y no el NIF de la
//      otra empresa.
// ERP10: con la numeración de QBO, Sumied vuelve a leer ERP10 antes de numerar (ha8in7). Staging no tiene ERP10, así que
// esa lectura (la función conta-cegid-leer) se SIMULA en el navegador: «ERP10 no tiene ninguna de esa serie». Se comprueba
// que se ha pedido. Nada sale de staging: ni ERP10, ni correo, ni VeriFactu.
// La captura, una por empresa y al final (con la factura emitida), a docs/conta/capturas/emi1 (artefacto «capturas»).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { STAGING_URL, anonKey, correoDePrueba, enCarril, entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { abierta } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/emi1'
const CUENTA = enCarril('e1e10000-0000-4000-8000-000000000a00')
const CORREO = correoDePrueba('emitir@prueba.folvy.test')

type Caso = {
  clave: string; empresa: string; nif: string; otroNif: string; serie: string; cuenta: string
  cliente: string; nifCliente: string; c430: string; concepto: string; base: number
}
const CASOS: Caso[] = [
  { clave: 'sociedad', empresa: 'Sociedad de Prueba Emitir, S.L.', nif: 'B00000901', otroNif: '00000001R', serie: '3', cuenta: '70500001',
    cliente: 'Cliente de Prueba Emitir Sociedad, S.L.', nifCliente: 'B00000919', c430: '43000773', concepto: 'Emision de certificado (prueba)', base: 50 },
  { clave: 'autonoma', empresa: 'Autonoma de Prueba Emitir', nif: '00000001R', otroNif: 'B00000901', serie: '1', cuenta: '70500000',
    cliente: 'Cliente de Prueba Emitir Autonoma, S.L.', nifCliente: 'B00000927', c430: '43000077', concepto: 'Gestoria mensual (prueba)', base: 120 },
]

const nueva = (page: Page) => page.locator('[data-prueba="e8-nueva"]').last()
const emitida = (page: Page) => page.locator('[data-prueba="ficha-emitida-nucleo"]').last()
const r2 = (x: number) => Math.round(x * 100) / 100
const cifra = (x: number) => x.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

async function una<T>(s: Sesion, ruta: string): Promise<T> {
  const r = await rest<T[]>(s, 'GET', ruta)
  expect(r.status, `GET ${ruta}: ${JSON.stringify(r.datos).slice(0, 300)}`).toBeLessThan(300)
  expect(r.datos, `GET ${ruta}`).toHaveLength(1)
  return r.datos[0]
}

/** Lo que había en la pantalla, en el registro (Q03): si falla, se ve dónde. */
async function contar(page: Page, donde: string) {
  const x = await page.evaluate(() => ({
    aviso: [...document.querySelectorAll('[data-prueba="aviso-ficha"]')].map((e) => e.textContent).join(' | ') || null,
    numero: (document.querySelector('[data-prueba="e8-numero"]') as HTMLInputElement | null)?.placeholder ?? null,
    opciones: [...document.querySelectorAll('select[aria-label="Subcuenta de ingreso 1"] option')].map((o) => o.textContent).join(',') || null,
    asiento: document.querySelector('[data-prueba="e8-asiento"]')?.textContent?.slice(0, 400) ?? null,
  })).catch((e) => String(e))
  console.log(`[EMI1 ${donde}] ${JSON.stringify(x)}`)
}

test('EMI1 · emitir una factura de punta a punta: sociedad como QBO y autónoma como Anny', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'Nueva factura, en el ordenador')
  test.setTimeout(480_000)
  mkdirSync(DIR, { recursive: true })
  const s = await entrarComo(page, CORREO)
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
  const anio = Number(hoy.slice(0, 4))

  // ERP10 no existe en staging: la lectura de antes de numerar, simulada («no tiene ninguna de esa serie»).
  const leidasErp10: string[] = []
  await page.route('**/functions/v1/conta-cegid-leer', async (r) => {
    const cuerpo = (r.request().postDataJSON() ?? {}) as { accion?: string; series?: string[] }
    leidasErp10.push(`${cuerpo.accion}:${(cuerpo.series ?? []).join(',')}`)
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ leidas: (cuerpo.series ?? []).map((serie) => ({ serie, ultimo: null })), leido_at: new Date().toISOString() }) })
  })

  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })

  for (const c of CASOS) {
    await test.step(`${c.clave}: ${c.empresa}`, async () => {
      const emp = await una<{ id: string }>(s, `company?select=id&account_id=eq.${CUENTA}&tax_id=eq.${c.nif}`)
      const series = await rest<{ serie: string; siguiente_texto: string }[]>(s, 'POST', 'rpc/conta_venta_series_para_emitir', { p_company: emp.id, p_anio: anio })
      expect(series.status, `las series para emitir: ${JSON.stringify(series.datos).slice(0, 300)}`).toBeLessThan(300)
      const esperado = series.datos.find((x) => x.serie === c.serie)?.siguiente_texto
      expect(esperado, `la serie ${c.serie} de ${c.empresa} se puede elegir`).toBeTruthy()
      expect(esperado, 'con la numeración de QBO').toMatch(new RegExp(`^${anio}/${c.serie}/\\d+$`))

      // ── La empresa y Nueva factura, como la persona ──
      await elegirEmpresa(page, new RegExp(`^${c.empresa.replace(/[.,]/g, '\\$&')}`))
      await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(c.empresa), { timeout: 30_000 })
      await abierta(page, `Inicio de ${c.clave}`)
      await page.goto('/conta/ventas/facturas/nueva', { timeout: 30_000 })
      const f = nueva(page)
      await expect(f).toBeVisible({ timeout: 30_000 })
      await expect(f.locator('[data-prueba="e8-chip"]')).toHaveText('Nueva', { timeout: 20_000 })

      // 1 · El desplegable de la subcuenta de ingreso, con sus opciones: las 7 de la empresa, ninguna de otro grupo.
      const ingreso = f.getByRole('combobox', { name: 'Subcuenta de ingreso 1' })
      await expect(ingreso).toBeVisible({ timeout: 20_000 })
      await expect(ingreso.locator('option')).not.toHaveCount(0, { timeout: 20_000 })
      const opciones = (await ingreso.locator('option').allTextContents()).map((x) => x.trim())
      expect(opciones, 'la subcuenta de ingreso, con opciones').toEqual(expect.arrayContaining(['70000000', '70500000', c.cuenta]))
      expect(opciones.filter((x) => !x.startsWith('7')), 'en el desplegable de ingreso, solo cuentas del grupo 7').toEqual([])

      // El cliente, buscándolo; la serie; el concepto, la subcuenta y la base.
      await f.locator('[data-prueba="e8-cliente"]').fill(c.nifCliente)
      const fila = f.locator('[data-prueba="e8-clientes"] [role="option"]').filter({ hasText: c.nifCliente })
      await expect(fila).toBeVisible({ timeout: 20_000 })
      await fila.click()
      await expect(f.locator('[data-prueba="e8-nombre"]')).toHaveValue(c.cliente, { timeout: 20_000 })
      await f.locator('[data-prueba="e8-serie"]').selectOption(c.serie)
      await expect(f.locator('[data-prueba="e8-numero"]')).toHaveAttribute('placeholder', esperado!, { timeout: 20_000 })
      await f.getByRole('textbox', { name: 'Concepto 1' }).fill(c.concepto)
      await ingreso.selectOption({ label: c.cuenta })
      const base = f.getByRole('textbox', { name: 'Base 1' })
      await base.fill(String(c.base).replace('.', ','))
      await base.blur()
      const iva = r2(c.base * 0.21)
      const total = r2(c.base + iva)
      await expect(f.locator('[data-prueba="e8-total-cifra"]')).toHaveText(cifra(total), { timeout: 20_000 })
      // El asiento que se generará, en vivo: la 70x elegida y la 477.
      await expect(f.locator('[data-prueba="e8-asiento"]')).toContainText(c.cuenta)
      await expect(f.locator('[data-prueba="e8-asiento"]')).toContainText('47700021')
      await contar(page, `${c.clave} antes de emitir`)

      // ── Emitir ──
      const antes = leidasErp10.length
      await f.locator('[data-boton="emitir"]').click()
      const aviso = page.locator('[data-prueba="aviso-ficha"]').last()
      await expect(aviso).toContainText(`Emitida con el nº ${esperado}.`, { timeout: 60_000 }).catch(async (e) => { await contar(page, `${c.clave} al emitir`); throw e })
      await expect(aviso).toContainText('PDF hecho')
      // Lee la serie que emite y la 2 de las rectificativas (seriesALeer): basta con que la suya vaya dentro.
      const leidas = leidasErp10.slice(antes).filter((x) => x.startsWith('ultimas:')).flatMap((x) => x.slice(8).split(','))
      expect(leidas, 'antes de numerar, Sumied ha vuelto a leer ERP10 (simulado)').toContain(c.serie)

      // 2 · El número y la factura, en la base.
      const fac = await una<{ id: string; number_text: string; status: string; series_code: string; base: number; tax: number; total: number; entry_id: string; pdf_path: string | null; company_id: string }>(s,
        `customer_invoice?select=id,number_text,status,series_code,base,tax,total,entry_id,pdf_path,company_id&account_id=eq.${CUENTA}&company_id=eq.${emp.id}&number_text=eq.${encodeURIComponent(esperado!)}`)
      expect(fac.status).toBe('emitida')
      expect(fac.series_code).toBe(c.serie)
      expect([Number(fac.base), Number(fac.tax), Number(fac.total)]).toEqual([c.base, iva, total])

      // 3 · El asiento: 430 al debe por el total, la 70x por la base y la 477 por el IVA; cuadrado.
      const ap = await rest<{ debit: number; credit: number; company_account: { code: string } }[]>(s, 'GET',
        `journal_line?select=debit,credit,company_account(code)&entry_id=eq.${fac.entry_id}&order=position`)
      expect(ap.status).toBeLessThan(300)
      const apuntes = ap.datos.map((l) => ({ cuenta: l.company_account.code, debe: Number(l.debit), haber: Number(l.credit) }))
      expect(apuntes, `el asiento de la ${esperado}`).toEqual(expect.arrayContaining([
        { cuenta: c.c430, debe: total, haber: 0 }, { cuenta: c.cuenta, debe: 0, haber: c.base }, { cuenta: '47700021', debe: 0, haber: iva }]))
      expect(apuntes).toHaveLength(3)
      expect(Math.abs(r2(apuntes.reduce((a, l) => a + l.debe - l.haber, 0))), 'el asiento cuadra').toBe(0) // abs: un -0 también es cuadrar

      // La ficha de la emitida: su número y su asiento, en pantalla.
      await expect(emitida(page)).toBeVisible({ timeout: 30_000 })
      await expect(emitida(page).locator('[data-prueba="e8-asiento"]')).toContainText(c.cuenta, { timeout: 20_000 })
      await expect(emitida(page).locator('[data-prueba="e8-asiento"]')).toContainText('47700021')

      // 4 · El PDF guardado: el de esta factura y de este emisor.
      expect(fac.pdf_path, 'la factura tiene su PDF guardado').toBeTruthy()
      const pdf = await fetch(`${STAGING_URL}/storage/v1/object/conta-documentos/${fac.pdf_path}`, { headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}` } })
      expect(pdf.status, `el PDF ${fac.pdf_path}`).toBe(200)
      const bruto = Buffer.from(await pdf.arrayBuffer()).toString('latin1')
      expect(bruto.startsWith('%PDF-'), 'es un PDF').toBe(true)
      for (const t of [c.empresa, `NIF ${c.nif}`, esperado!, c.cliente, c.nifCliente]) expect(bruto, `el PDF lleva «${t}»`).toContain(t)
      expect(bruto, 'el PDF no lleva el NIF de la otra empresa').not.toContain(c.otroNif)

      await expect(emitida(page).locator('[data-prueba="e8-pdf"] canvas').first()).toBeVisible({ timeout: 30_000 })
      await page.waitForTimeout(1500) // que el PDF termine de pintarse antes de la captura
      await page.screenshot({ path: `${DIR}/${c.clave}_emitida.png` })
    })
  }
})
