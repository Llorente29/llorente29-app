/// <reference lib="dom" />
// tests/e2e/conta/e8/modificar.spec.ts
//
// E8 · Modificar una factura emitida desde su ficha (maqueta E8 aprobada por Julio el 09/12), contra staging, con la cuenta
// del núcleo (semilla K02) en su gestoría y el aspecto nuevo, a 1440 × 900. Con la forma del caso que lo originó (una
// factura hecha a un cliente que no era), todo inventado (T11): los dos clientes de la semilla K05.
//   0. Por la API, con la sesión de la persona (la misma RLS que la pantalla): una factura emitida de hoy, al «Uno», con
//      dos conceptos (180 € y 20 € al 21 %), por el camino de siempre (conta_venta_guardar y conta_venta_emitir).
//   1. Consulta: la línea de las tres condiciones en verde y el botón «Modificar».
//   2. Modificando: el cliente pasa al «Dos» y el primer concepto a 200 €; lo cambiado en naranja con «antes: …», el
//      número fijo, el total y el asiento que se genera en vivo (la 430 nueva).
//   3. Confirmar: antes → después, lo que hará Sumied; «Guardar los cambios».
//   4. Guardada: la frase (regla 8) con el mismo número, «Modificada el … por …» y el historial con su antes y su después.
//      En la base: el mismo número, el cliente y el total nuevos, y su asiento con la 430 del «Dos» por el total.
//   5. No se puede: con la respuesta de «¿se puede?» simulada como si ya estuviera en VeriFactu (staging no envía nada a
//      VeriFactu), el aviso con su frase y «Hacer la rectificativa» en lugar de «Modificar». La frase la escribe la base
//      (probado en supabase/staging/sql/20261211_e8_modificar_emitida_prueba.sql, paso 6).
// Las capturas, con la pantalla cargada, a docs/conta/capturas/e8 (artefacto «capturas» del run).

import { mkdirSync } from 'node:fs'
import { test, expect, type Page } from '@playwright/test'
import { entrarComo, type Sesion } from '../sesion'
import { rest } from '../api'
import { abierta, GESTORIA, NUCLEO } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/e8'
const UNO = 'Cliente de Prueba Emitida Uno, S.L.'
const DOS = 'Cliente de Prueba Emitida Dos, S.L.'
const ficha = (page: Page) => page.locator('.k-zona[data-activa="si"] [data-prueba="ficha-emitida-nucleo"]')
const modificando = (page: Page) => page.locator('.k-zona[data-activa="si"] [data-prueba="e8-modificando"]')

async function rpc<T>(s: Sesion, nombre: string, args: Record<string, unknown>): Promise<T> {
  const r = await rest<T>(s, 'POST', `rpc/${nombre}`, args)
  expect(r.status, `${nombre}: ${JSON.stringify(r.datos).slice(0, 400)}`).toBeLessThan(300)
  return r.datos
}
async function una<T>(s: Sesion, ruta: string): Promise<T> {
  const r = await rest<T[]>(s, 'GET', ruta)
  expect(r.status, `GET ${ruta}: ${JSON.stringify(r.datos).slice(0, 300)}`).toBeLessThan(300)
  expect(r.datos, `GET ${ruta}`).toHaveLength(1)
  return r.datos[0]
}

/** Lo que había en la pantalla, en el registro (Q03). */
async function contar(page: Page, donde: string) {
  const x = await page.locator('.k-zona[data-activa="si"]').evaluate((el) => ({
    condiciones: el.querySelector('[data-prueba="e8-condiciones"]')?.textContent ?? null, noSePuede: el.querySelector('[data-prueba="e8-no-se-puede"]')?.textContent ?? null,
    aviso: el.querySelector('[data-prueba="aviso-ficha"]')?.textContent ?? null, total: el.querySelector('[data-prueba="e8-total"]')?.textContent ?? null,
  })).catch((e) => String(e))
  console.log(`[E8 ${donde}] ${JSON.stringify(x)}`)
}

test('E8 · modificar una emitida: consulta, modificando, confirmar, historial y «no se puede»', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La ficha de la emitida, en el ordenador')
  test.setTimeout(420_000)
  mkdirSync(DIR, { recursive: true })
  const s = await entrarComo(page, NUCLEO.email)

  // ── 0 · La factura, por el camino de siempre ──
  const emp = await una<{ id: string }>(s, `company?select=id&account_id=eq.${NUCLEO.id}&legal_name=eq.${encodeURIComponent(GESTORIA)}`)
  const uno = await una<{ id: string }>(s, `party?select=id&account_id=eq.${NUCLEO.id}&name=eq.${encodeURIComponent(UNO)}`)
  const c700 = await una<{ id: string }>(s, `company_account?select=id&company_id=eq.${emp.id}&code=eq.70000000`)
  const ivas = await rest<{ id: string; valid_from: string | null }[]>(s, 'GET', 'tax_rate?select=id,valid_from&code=eq.iva_general&rate=eq.21&company_id=is.null&order=valid_from.desc')
  const iva = ivas.datos[0]?.id
  expect(iva, 'el IVA general al 21 %').toBeTruthy()
  const hoy = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
  // Una de antes en la misma serie (el carril empieza vacío): la anterior de la que se modifica, para ← →.
  const g0 = await rpc<{ id: string }>(s, 'conta_venta_guardar', { p_company: emp.id, p_id: null, p_datos: { cliente_id: uno.id, fecha: hoy },
    p_lineas: [{ concepto: 'Cuota anterior', cantidad: 1, precio: 50, tipo_id: iva, cuenta_id: c700.id }], p_quien_nombre: 'Prueba E8' })
  const em0 = await rpc<{ numero: string }>(s, 'conta_venta_emitir', { p_id: g0.id, p_quien_nombre: 'Prueba E8' })
  const g = await rpc<{ id: string }>(s, 'conta_venta_guardar', { p_company: emp.id, p_id: null, p_datos: { cliente_id: uno.id, fecha: hoy },
    p_lineas: [{ concepto: 'Gestoría mensual', cantidad: 1, precio: 180, tipo_id: iva, cuenta_id: c700.id }, { concepto: 'Gestión laboral, octubre', cantidad: 1, precio: 20, tipo_id: iva, cuenta_id: c700.id }],
    p_quien_nombre: 'Prueba E8' })
  const em = await rpc<{ numero: string }>(s, 'conta_venta_emitir', { p_id: g.id, p_quien_nombre: 'Prueba E8' })
  const se0 = await rpc<{ puede: boolean; porque: string | null }>(s, 'conta_venta_se_puede_modificar', { p_id: g.id })
  expect(se0.puede, `la recién emitida tendría que poderse modificar: ${se0.porque}`).toBe(true)

  // ── 1 · Consulta ──
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
  await page.goto(`/conta/ventas/facturas/${g.id}`, { timeout: 30_000 })
  await expect(ficha(page)).toBeVisible({ timeout: 30_000 })
  await expect(ficha(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 })
  await expect(ficha(page).locator('[data-prueba="e8-condiciones-fallo"]')).toHaveCount(0)
  const cond = ficha(page).locator('[data-prueba="e8-condiciones"]')
  await expect(cond).toHaveAttribute('data-puede', 'si', { timeout: 20_000 })
  await expect(cond).toContainText('No enviada a VeriFactu')
  await expect(cond).toContainText('Trimestre sin presentar')
  await expect(cond).toContainText('No enviada al cliente')
  const modificar = ficha(page).locator('[data-boton="modificar"]')
  await expect(modificar).toBeVisible()
  // La consulta calcada de la maqueta: la barra, los conceptos por línea, el cobro y el asiento; el documento (su PDF).
  await expect(ficha(page).locator('[data-boton="imprimir"]')).toBeVisible()
  await expect(ficha(page).locator('[data-boton="enviar-cliente"]')).toBeVisible()
  await expect(ficha(page).locator('[data-boton="copiar"]')).toBeVisible()
  await expect(ficha(page).getByRole('textbox', { name: 'Concepto 2' })).toHaveValue('Gestión laboral, octubre')
  await expect(ficha(page).locator('[data-prueba="e8-chip"]')).toHaveText('Contabilizada')
  await expect(ficha(page).locator('[data-prueba="e8-pdf"] canvas').first()).toBeVisible({ timeout: 30_000 })
  // E8c · Como ERP10: «Factura nueva», «Copiar» y las flechas, activos.
  await expect(ficha(page).locator('[data-boton="nueva"]')).toBeEnabled()
  await expect(ficha(page).locator('[data-boton="copiar"]')).toBeEnabled()
  await expect(ficha(page).locator('[data-prueba="e8-hacienda"]')).toHaveCount(1)
  await contar(page, '1 consulta')
  await page.screenshot({ path: `${DIR}/1_consulta.png` })
  // ← la anterior de la serie (la de antes, la primera: sin anterior) y → vuelve a esta.
  const numero = ficha(page).locator('[data-prueba="e8-numero"]')
  await expect(ficha(page).locator('[data-boton="anterior"]')).toBeEnabled({ timeout: 20_000 })
  await ficha(page).locator('[data-boton="anterior"]').click()
  await expect(numero).toHaveValue(em0.numero, { timeout: 30_000 })
  await expect(ficha(page).locator('[data-boton="anterior"]')).toBeDisabled()
  await expect(ficha(page).locator('[data-boton="siguiente"]')).toBeEnabled({ timeout: 20_000 })
  await page.screenshot({ path: `${DIR}/1b_anterior.png` })
  await ficha(page).locator('[data-boton="siguiente"]').click()
  await expect(numero).toHaveValue(em.numero, { timeout: 30_000 })
  await expect(ficha(page).locator('[data-prueba="e8-condiciones"]')).toHaveAttribute('data-puede', 'si', { timeout: 20_000 })

  // ── 2 · Modificando ──
  await modificar.click()
  const m = modificando(page)
  await expect(m).toBeVisible({ timeout: 20_000 })
  await expect(m.locator('[data-prueba="e8-chip"]')).toHaveText('Modificando')
  await expect(m).toContainText(`Estás modificando la factura ${em.numero}. El número no cambia.`)
  await expect(m.locator('[data-prueba="e8-numero"]')).toHaveValue(em.numero)
  await expect(m.locator('[data-prueba="e8-total"]')).toContainText('242,00')
  await m.locator('[data-prueba="e8-cliente"]').click()
  await m.locator('[data-prueba="e8-cliente"]').fill('Emitida Dos')
  await m.getByRole('option', { name: new RegExp(DOS.replace(/[.,]/g, '.')) }).click()
  await expect(m.locator('[data-prueba="e8-nombre"]')).toHaveValue(/Emitida Dos/)
  await expect(m.locator('[data-prueba="e8-antes"]').first()).toContainText('antes:')
  const base1 = m.getByRole('textbox', { name: 'Base 1' })
  await base1.fill('200')
  await base1.blur()
  await expect(m.locator('[data-prueba="e8-total"]')).toContainText('266,20')
  await expect(m.locator('[data-prueba="e8-total"]')).toContainText('antes: 242,00')
  await expect(m.locator('[data-prueba="e8-asiento"] tr[data-e8-cambio="si"]').first()).toBeVisible()
  await expect(m.locator('[data-prueba="e8-documento"]')).toContainText('Vista previa con los cambios')
  await expect(m.locator('[data-prueba="e8-pdf"] canvas').first()).toBeVisible({ timeout: 30_000 })
  await contar(page, '2 modificando')
  await page.screenshot({ path: `${DIR}/2_modificando.png` })

  // ── 3 · Confirmar ──
  await m.locator('[data-boton="guardar-modificar"]').click()
  const dlg = page.locator('[data-prueba="e8-confirmar"]')
  await expect(dlg).toBeVisible()
  await expect(dlg).toContainText('Lo que cambia')
  await expect(dlg).toContainText('Emitida Uno')
  await expect(dlg).toContainText('Emitida Dos')
  await expect(dlg).toContainText('266,20')
  await expect(dlg).toContainText('mismo número')
  await page.screenshot({ path: `${DIR}/3_confirmar.png` })
  await dlg.locator('[data-boton="guardar-los-cambios"]').click()

  // ── 4 · Guardada, con su historial ──
  await expect(m).toBeHidden({ timeout: 30_000 })
  const aviso = ficha(page).locator('[data-prueba="aviso-ficha"]')
  await expect(aviso).toContainText(`Guardada: sigue siendo la ${em.numero}`, { timeout: 30_000 })
  await expect(ficha(page).locator('[data-prueba="e8-modificada"]')).toContainText('Modificada el', { timeout: 20_000 })
  const hist = page.locator('.k-zona[data-activa="si"] [data-prueba="e8-historial"]')
  await expect(hist).toBeVisible({ timeout: 20_000 })
  await expect(hist.locator('li[data-tipo="modificada"]').first()).toContainText('Emitida Dos')
  await expect(hist.locator('li[data-tipo="modificada"]').first()).toContainText('Emitida Uno')
  const f = await una<{ number_text: string; total: number; party_id: string; entry_id: string }>(s, `customer_invoice?select=number_text,total,party_id,entry_id&id=eq.${g.id}`)
  expect(f.number_text).toBe(em.numero)
  expect(Number(f.total)).toBe(266.2)
  const dos = await una<{ id: string }>(s, `party?select=id&account_id=eq.${NUCLEO.id}&name=eq.${encodeURIComponent(DOS)}`)
  expect(f.party_id).toBe(dos.id)
  const l = await rest<{ debit: number; company_account: { code: string } }[]>(s, 'GET', `journal_line?select=debit,company_account(code)&entry_id=eq.${f.entry_id}&position=eq.1`)
  expect(Number(l.datos[0]?.debit)).toBe(266.2)
  expect(l.datos[0]?.company_account.code).toBe('43000082')
  await contar(page, '4 historial')
  await page.screenshot({ path: `${DIR}/4_historial.png` })

  // ── E8c · «Copiar»: la misma ficha, nueva, copiada (sin número, fecha de hoy), y se emite ──
  await ficha(page).locator('[data-boton="copiar"]').click()
  const nueva = page.locator('[data-prueba="e8-nueva"]').last()
  await expect(nueva).toBeVisible({ timeout: 30_000 })
  await expect(nueva.locator('[data-prueba="e8-chip"]')).toHaveText('Nueva, copiada', { timeout: 20_000 })
  await expect(nueva.locator('[data-prueba="e8-numero"]')).toHaveValue('')
  await expect(nueva.getByRole('textbox', { name: 'Concepto 1' })).toHaveValue('Gestoría mensual', { timeout: 20_000 })
  await expect(nueva.locator('[data-prueba="e8-nombre"]')).toHaveValue(/Emitida Dos/)
  await expect(nueva.locator('[data-prueba="e8-total"]')).toContainText('266,20')
  await expect(nueva.locator('[data-prueba="e8-concepto-asiento"]')).toHaveValue(/Emitida Dos/)
  await expect(nueva.locator('[data-prueba="e8-pdf"] canvas').first()).toBeVisible({ timeout: 30_000 })
  await contar(page, '6 nueva copiada')
  await page.screenshot({ path: `${DIR}/6_nueva_copiada.png` })
  await nueva.locator('[data-boton="emitir"]').click()
  await expect(page.locator('[data-prueba="aviso-ficha"]').last()).toContainText('Emitida con el nº', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="e8-nueva"]')).toHaveCount(0)

  // ── E8d · Un borrador guardado se abre en la misma ficha (modo nueva) y se emite desde ella ──
  const bor = await rpc<{ id: string }>(s, 'conta_venta_guardar', { p_company: emp.id, p_id: null, p_datos: { cliente_id: uno.id, fecha: hoy },
    p_lineas: [{ concepto: 'Borrador guardado', cantidad: 1, precio: 30, tipo_id: iva, cuenta_id: c700.id }], p_quien_nombre: 'Prueba E8' })
  await page.goto(`/conta/ventas/facturas/${bor.id}`, { timeout: 30_000 })
  const fb = page.locator('[data-prueba="e8-nueva"]').last()
  await expect(fb).toBeVisible({ timeout: 30_000 })
  await expect(fb.getByRole('textbox', { name: 'Concepto 1' })).toHaveValue('Borrador guardado', { timeout: 20_000 })
  await expect(fb.locator('[data-boton="borrar-borrador"]')).toBeVisible()
  await page.screenshot({ path: `${DIR}/8_borrador.png` })
  await fb.locator('[data-boton="emitir"]').click()
  await expect(page.locator('[data-prueba="aviso-ficha"]').last()).toContainText('Emitida con el nº', { timeout: 30_000 })

  // ── E8d · Una rectificativa: sin emitir, en la misma ficha con su motivo; emitida, enlazada a la que corrige ──
  const rec = await rpc<{ id: string }>(s, 'conta_venta_corregir', { p_id: g0.id, p_tipo: 'importes', p_motivo: 'Precio corregido (prueba E8)', p_quien_nombre: 'Prueba E8' })
  await page.goto(`/conta/ventas/facturas/${rec.id}`, { timeout: 30_000 })
  const fr = page.locator('[data-prueba="e8-nueva"]').last()
  await expect(fr).toBeVisible({ timeout: 30_000 })
  await expect(fr.locator('[data-prueba="e8-rectifica"]')).toContainText(em0.numero, { timeout: 20_000 })
  await expect(fr.locator('[data-prueba="e8-motivo"]')).toHaveValue('Precio corregido (prueba E8)')
  const b1 = fr.getByRole('textbox', { name: 'Base 1' })
  await b1.fill('40')
  await b1.blur()
  await fr.locator('[data-boton="emitir"]').click()
  await expect(page.locator('[data-prueba="aviso-ficha"]').last()).toContainText('Emitida con el nº', { timeout: 30_000 })
  await expect(page.locator('[data-prueba="aviso-ficha"]').last()).toContainText('PDF hecho')
  const fre = page.locator('[data-prueba="ficha-emitida-nucleo"]').last()
  await expect(fre.locator('[data-prueba="e8-rectifica"]')).toContainText('Precio corregido', { timeout: 20_000 })
  // Clara: qué corrige, línea a línea (50 → 40, −10), y su total, la diferencia; su PDF cargado; la serie, la suya.
  await expect(fre.locator('[data-prueba="e8-corrige"]')).toContainText('-10,00')
  await expect(fre.locator('[data-prueba="e8-total-cifra"]')).toHaveText('-12,10')
  await expect(fre.locator('[data-prueba="e8-concepto-asiento"]')).not.toHaveValue('', { timeout: 20_000 })
  await expect(fre.locator('[data-prueba="e8-pdf"] canvas').first()).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(1500) // que el PDF termine de pintarse antes de la captura
  await page.screenshot({ path: `${DIR}/9_rectificativa.png` })

  // ── E8c · «Nueva factura» desde Facturación: la misma ficha, en blanco ──
  await page.goto('/conta/ventas/facturas/nueva', { timeout: 30_000 })
  const vacia = page.locator('[data-prueba="e8-nueva"]').last()
  await expect(vacia).toBeVisible({ timeout: 30_000 })
  await expect(vacia.locator('[data-prueba="e8-chip"]')).toHaveText('Nueva')
  await expect(vacia.locator('[data-boton="emitir"]')).toBeDisabled()
  await expect(vacia.locator('[data-prueba="e8-asiento-vacio"]')).toBeVisible()
  await expect(vacia.locator('[data-boton="copiar"]')).toBeDisabled()
  await expect(vacia.locator('#e8-vence')).toBeEditable()
  await expect(vacia.locator('#e8-correo')).toBeEditable()
  await expect(vacia.locator('#e8-notas')).toBeEditable()
  await vacia.locator('#e8-notas').fill('Nota de prueba (sale en la factura)')
  await vacia.locator('#e8-correo').fill('cliente@prueba.folvy.test')
  await expect(vacia.locator('[data-prueba="e8-enviar-al-emitir"]')).toBeEnabled()
  await page.screenshot({ path: `${DIR}/7_nueva_vacia.png` })
  await page.goto(`/conta/ventas/facturas/${g.id}`, { timeout: 30_000 })
  await expect(ficha(page)).toBeVisible({ timeout: 30_000 })

  // ── 5 · No se puede (la respuesta de «¿se puede?», simulada: ya en VeriFactu) ──
  await page.route('**/rest/v1/rpc/conta_venta_se_puede_modificar', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    puede: false, porque: 'Esta factura ya se envió a VeriFactu el 02/12/2026.', motivo: 'verifactu', rectificativa: true,
    condiciones: { verifactu: { ok: false, cuando: '2026-12-02T10:00:00+01:00' }, trimestre: { ok: true, periodo: null }, enviada: { ok: true, cuando: null } },
    erp10: false, diez: false, erp10_por_cambiar: false, modificada: null, cobros: 0, cobros_detalle: [], pagador: [], asiento: { id: null, serie: null, numero: null } }) }))
  await page.reload({ timeout: 30_000 })
  await expect(ficha(page)).toBeVisible({ timeout: 30_000 })
  const no = ficha(page).locator('[data-prueba="e8-no-se-puede"]')
  await expect(no).toContainText('Esta factura ya se envió a VeriFactu el 02/12/2026.', { timeout: 20_000 })
  await expect(no).toContainText('Para corregirla hay que hacer una factura rectificativa.')
  await expect(no.locator('[data-boton="hacer-rectificativa"]')).toBeVisible()
  await expect(ficha(page).locator('[data-boton="modificar"]')).toHaveCount(0)
  await contar(page, '5 no se puede')
  await page.screenshot({ path: `${DIR}/5_no_se_puede.png` })
})
