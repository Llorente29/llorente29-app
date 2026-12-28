/// <reference lib="dom" />
// tests/e2e/conta/x26/modificar.spec.ts — X26 · «Modificar» una recibida contabilizada, como en ERP10, contra staging, a
// 1456 × 816 y a 1366 × 768, en la gestoría de ejemplo del núcleo (semillas K02 y K04):
//   una recibida a mano del Proveedor de Prueba Ficha Uno, a la 62800000, del 20/10, 100 + 21 %, validada
//   («Contabilizada · asiento N»).
//   X40 (Julio, 06/12) · «Modificar» abre la factura ENTERA: la franja dice «Modificando la factura del asiento N»; la
//   cuenta de gasto pasa a una 628 nueva («Electricidad», inventada), la base a 200 (la cuota se rehace: 42) y la fecha
//   al 22/10; el asiento de abajo se rehace mientras se escribe; «Guardar cambios». Sigue «Contabilizada · asiento N» con
//   el MISMO N (el mismo asiento: id, serie y número), con su fecha nueva, la cuenta nueva y 242 al proveedor, y su
//   historial dice antes y después (conta_recibida_modificada). Regla 31: los asientos validados de la gestoría, los
//   mismos; el saldo del proveedor, 121 más (el total nuevo).
// Números y nombres inventados (T11).

import { test, expect, type Page } from '@playwright/test'
import { STAGING_URL, anonKey, enCarril, entrarComo, type Sesion } from '../sesion'
import { abierta, GESTORIA, NUCLEO } from '../k02/comun'
import { elegirEmpresa, empresaAbierta, elMarco, conNombre } from '../empresa'

// D6 · Estas pruebas son de las pantallas de ANTES del núcleo (la cinta fija y las fichas calcadas de ERP10): la persona
// ha elegido expresamente el aspecto anterior (de fábrica es el nuevo).
const ANTERIOR = { aspecto: 'hoy' } as const

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/x26'
const EMPRESA = () => enCarril('c0e20000-0000-4000-8000-0000000000e3')
const FICHA = '[data-prueba="ficha-recibida-nucleo"]'
const ficha = (page: Page) => page.locator(`.k-zona[data-activa="si"] ${FICHA}`)
const franja = (page: Page) => ficha(page).locator('.kf-estado')
const aviso = (page: Page) => ficha(page).locator('[data-prueba="aviso-ficha"]')

async function pedir<T>(s: Sesion, ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(`${STAGING_URL}/rest/v1/${ruta}`, {
    method: cuerpo === undefined ? 'GET' : 'POST',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  })
  const texto = await r.text()
  expect(r.status, `${cuerpo === undefined ? 'GET' : 'POST'} ${ruta}: ${texto.slice(0, 300)}`).toBeLessThan(300)
  return (texto ? JSON.parse(texto) : null) as T
}

/** La vara de la regla 31, la misma antes y después: los asientos validados de la gestoría y el saldo de la cuenta del proveedor. */
async function vara(s: Sesion) {
  const asientos = await pedir<{ id: string }[]>(s, `journal_entry?select=id&account_id=eq.${NUCLEO.id}&company_id=eq.${EMPRESA()}&status=eq.validado`)
  const [prov] = await pedir<{ id: string }[]>(s, `company_account?select=id&account_id=eq.${NUCLEO.id}&company_id=eq.${EMPRESA()}&code=eq.40000071`)
  const lineas = await pedir<{ debit: number; credit: number; journal_entry: { status: string } }[]>(s,
    `journal_line?select=debit,credit,journal_entry!inner(status)&account_id=eq.${NUCLEO.id}&company_account_id=eq.${prov.id}&journal_entry.status=eq.validado`)
  return { asientos: asientos.length, saldoProveedor: Math.round(lineas.reduce((t, l) => t + Number(l.debit) - Number(l.credit), 0) * 100) / 100 }
}

async function entrarEnLaGestoria(page: Page): Promise<Sesion> {
  const s = await entrarComo(page, NUCLEO.email, ANTERIOR)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
  return s
}

for (const [ancho, alto] of [[1456, 816], [1366, 768]] as const) {
  test(`X26 · ${ancho} × ${alto}: «Modificar» una recibida contabilizada entera (cuenta, base y fecha): el mismo asiento y su historial`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
    test.setTimeout(240_000)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
    await page.setViewportSize({ width: ancho, height: alto })
    const s = await entrarEnLaGestoria(page)
    const n = `${Date.now() % 100000}`
    const numero = `X26-${ancho}-${n}`

    // Una a mano, a la 62800000, validada.
    await page.goto('/conta/documentos/nueva', { timeout: 30_000 })
    await expect(ficha(page)).toBeVisible({ timeout: 30_000 })
    // K11b · La nueva entra por la primera casilla de la pantalla (la fecha de la factura, la de hoy); Intro pasa al proveedor.
    await expect(page.locator('#kf-fecha')).toBeFocused({ timeout: 30_000 })
    await page.keyboard.press('Enter')
    await expect(page.locator('#kf-proveedor')).toBeFocused({ timeout: 30_000 })
    await page.keyboard.type('Ficha Uno')
    await page.keyboard.press('Enter')
    await ficha(page).locator('#kf-numero').fill(numero)
    await ficha(page).locator('#kf-fecha').fill('20/10/2026')
    await ficha(page).locator('#kf-fecha').press('Tab')
    await ficha(page).getByRole('textbox', { name: 'Base 1' }).fill('100')
    await ficha(page).getByRole('combobox', { name: 'Tipo de IVA 1' }).selectOption('21')
    await ficha(page).getByRole('button', { name: 'Quitar el tipo 10 %' }).click()
    await ficha(page).locator('#kf-cuenta-0').fill('62800000')
    await page.getByRole('option', { name: /^62800000 · / }).click()
    // El local, con su lupa (K11b · 4): «Común» e Intro; apagada (sin locales), no se toca.
    const local = ficha(page).getByRole('textbox', { name: 'Local', exact: true })
    if (await local.isEditable({ timeout: 5_000 }).catch(() => false)) { await local.fill('Común'); await local.press('Enter') }
    await ficha(page).getByRole('checkbox', { name: 'Guardarla sin documento' }).check()
    await ficha(page).getByRole('textbox', { name: 'Por qué no tiene documento' }).fill('Prueba e2e X26: escrita a mano, sin documento')
    // Si aún está leyendo cómo se paga, la ficha lo dice y no guarda: se vuelve a pulsar (e2e 44957890884).
    await expect(async () => {
      if (!(await page.getByText(/Apuntada y validada/).first().isVisible())) await ficha(page).locator('[data-guardar-y-siguiente]').click()
      await expect(page.getByText(/Apuntada y validada/).first()).toBeVisible({ timeout: 10_000 })
    }).toPass({ timeout: 90_000, intervals: [2_000] })
    const [fac] = await pedir<{ id: string; journal_entry_id: string }[]>(s, `supplier_invoice?select=id,journal_entry_id&account_id=eq.${NUCLEO.id}&invoice_number=eq.${numero}`)
    expect(fac?.journal_entry_id, 'la recibida, con su asiento').toBeTruthy()
    const [antes] = await pedir<{ series: number; number: number }[]>(s, `journal_entry?select=series,number&id=eq.${fac.journal_entry_id}`)
    const varaAntes = await vara(s)

    // La cuenta nueva: una 628 inventada («Electricidad»), en la gestoría.
    const nueva = await pedir<{ code: string }>(s, 'rpc/company_account_add', { p_company: EMPRESA(), p_hoja: '628', p_nombre: `Electricidad X26 ${n}`, p_plain_name: null, p_entity: null, p_entity_id: null, p_quien_nombre: 'Prueba e2e X26', p_source: 'manual' })

    // «Modificar»: la factura entera.
    await page.goto(`/conta/documentos/recibidas/${fac.id}`, { timeout: 30_000 })
    await expect(franja(page)).toContainText(`Contabilizada · asiento ${antes.number}.`, { timeout: 30_000 })
    // Lo que dice la base de esta factura, en el registro (e2e 44962297448: el botón salió apagado sin saber por qué),
    // y lo que hay de ella en Diez o ERP10.
    const sePuede = await pedir<unknown>(s, 'rpc/conta_recibida_se_puede_modificar', { p_invoice: fac.id })
    const envios = await pedir<unknown[]>(s, `external_send?select=status,kind&entry_id=eq.${fac.journal_entry_id}`).catch((e) => `sin leer (${String(e).slice(0, 80)})`)
    console.log(`[X26] conta_recibida_se_puede_modificar: ${JSON.stringify(sePuede)} · envíos: ${JSON.stringify(envios)}`)
    const modificar = ficha(page).locator('[data-prueba="modificar"]')
    // Si no se puede, la franja lo dice escrito al lado (regla 8): sale en el volcado.
    await expect(ficha(page).locator('[data-prueba="no-se-modifica"]')).toHaveCount(0, { timeout: 30_000 })
    await expect(modificar).toBeEnabled({ timeout: 30_000 })
    await modificar.click()
    await expect(franja(page)).toContainText(`Modificando la factura del asiento ${antes.number}.`)
    // Las casillas, abiertas como en una nueva: la cuenta de gasto, la base (la cuota se rehace) y la fecha.
    const cuenta = ficha(page).locator('#kf-cuenta-0')
    await expect(cuenta).toBeEditable({ timeout: 30_000 })
    await cuenta.fill(nueva.code)
    await page.getByRole('option', { name: new RegExp(`^${nueva.code} · `) }).click()
    await ficha(page).getByRole('textbox', { name: 'Base 1' }).fill('200')
    await ficha(page).getByRole('textbox', { name: 'Base 1' }).press('Tab')
    await ficha(page).locator('#kf-fecha').fill('22/10/2026')
    await ficha(page).locator('#kf-fecha').press('Tab')
    // El asiento de abajo, rehecho mientras se escribe: 242 al proveedor.
    await expect(ficha(page).locator('[data-prueba="asiento-que-se-genera"]')).toContainText('242,00', { timeout: 30_000 })
    await page.screenshot({ path: `${DIR}/modificando-${ancho}.png` })
    await ficha(page).locator('[data-guardar-y-siguiente]').click()
    await expect(aviso(page)).toContainText(`Modificada: sigue siendo el asiento ${antes.series}/${antes.number}`, { timeout: 90_000 })
    await expect(franja(page)).toContainText(`Contabilizada · asiento ${antes.number}.`, { timeout: 30_000 })
    // 27/12 · Pendiente de pagar: el ⊕ de «Otro pago» se deja pulsar con el ratón (la caja de los pagos lo tapaba).
    await ficha(page).getByRole('button', { name: 'Otro pago' }).click({ timeout: 30_000 })
    await expect(ficha(page).locator('#kr-pago-importe-nuevo')).toBeVisible({ timeout: 30_000 })
    await page.keyboard.press('Escape')

    // El MISMO asiento (id, serie y número), con su fecha nueva, la cuenta nueva y el total nuevo; y su historial.
    const [despues] = await pedir<{ id: string; series: number; number: number; status: string; entry_date: string; journal_line: { debit: number; credit: number; company_account: { code: string } }[] }[]>(s,
      `journal_entry?select=id,series,number,status,entry_date,journal_line(debit,credit,company_account(code))&id=eq.${fac.journal_entry_id}`)
    expect({ id: despues.id, serie: despues.series, numero: despues.number, estado: despues.status, fecha: despues.entry_date })
      .toEqual({ id: fac.journal_entry_id, serie: antes.series, numero: antes.number, estado: 'validado', fecha: '2026-10-22' })
    const codigos = despues.journal_line.map((l) => l.company_account.code)
    expect(codigos).toContain(nueva.code)
    expect(codigos).not.toContain('62800000')
    expect(despues.journal_line.find((l) => l.company_account.code === '40000071')?.credit, 'el proveedor, con el total nuevo').toBe(242)
    const [factura] = await pedir<{ journal_entry_id: string; invoice_date: string; grand_total: number }[]>(s, `supplier_invoice?select=journal_entry_id,invoice_date,grand_total&id=eq.${fac.id}`)
    expect(factura).toEqual({ journal_entry_id: fac.journal_entry_id, invoice_date: '2026-10-22', grand_total: 242 })
    const historial = await pedir<{ numero: number; quien: string; cambios: { campo: string }[]; factura_antes: { factura: { grand_total: number } } }[]>(s,
      `conta_recibida_modificada?select=numero,quien,cambios,factura_antes&invoice_id=eq.${fac.id}`)
    expect(historial.length, 'una fila en su historial').toBe(1)
    expect(historial[0].numero).toBe(antes.number)
    expect(Number(historial[0].factura_antes.factura.grand_total)).toBe(121)
    expect(historial[0].cambios.map((c) => c.campo)).toEqual(expect.arrayContaining(['fecha', 'iva', 'gasto']))
    const varaDespues = await vara(s)
    console.log(`[X26] regla 31 · antes ${JSON.stringify(varaAntes)} · después ${JSON.stringify(varaDespues)}`)
    expect(varaDespues).toEqual({ asientos: varaAntes.asientos, saldoProveedor: Math.round((varaAntes.saldoProveedor - 121) * 100) / 100 })
    expect(errores).toEqual([])
  })
}
