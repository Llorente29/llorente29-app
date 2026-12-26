/// <reference lib="dom" />
// tests/e2e/conta/e5b/asignacion.spec.ts
//
// E5e parte 2 · Definiciones › Parámetros › «Asignación de cuentas» (maqueta E5, estado 2; calco de ERP10), en la cuenta
// del núcleo (semillas K02), a 1366 × 768 y a 1920 × 1080, abierta desde la cinta como la abre la persona:
//   · la pestaña encendida, con las cajas de ERP10 en su orden;
//   · lo de hoy, tal cual: el 303 acreedor en su 4750, la serie 4, los suplidos en su 555; lo que Sumied aún no usa (P y
//     G), apagado con su porqué. La LECTURA también se contesta aquí (conta_asignacion_cuentas, con lo que sembraría la
//     tanda): desde una rama, staging no tiene la tanda (se ensaya en ROLLBACK) y la pantalla se prueba igual;
//   · escribir: una subcuenta mal escrita no se guarda y lo dice; Esc deshace; con la serie y los suplidos cambiados, F2
//     manda cada uno a su función (la escritura se contesta aquí: no se toca la base) y dice lo guardado;
//   · Subcuentas de IVA: «Nueva» abre la ficha de abajo; con el % y sus 472/477, F2 la manda.
// La página no rueda y no hay errores.

import { test, expect, type Page } from '@playwright/test'
import { entrarComo } from '../sesion'
import { abierta, GESTORIA, NUCLEO, zonaActiva } from '../k02/comun'
import { conNombre, elMarco, elegirEmpresa, empresaAbierta } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

// Lo que contesta conta_asignacion_cuentas en una empresa sembrada por la tanda (inventado, como la prueba de staging).
const C = (clave: string, seccion: string, orden: number, etiqueta: string, columna: string | null, en_sumied: boolean, donde: string, subcuenta: string | null, extra: Record<string, unknown> = {}) =>
  ({ clave, seccion, orden, etiqueta, columna, en_sumied, donde, nota: en_sumied ? '' : 'Aún no está en Sumied.', subcuenta, subcuenta_nombre: null, guardada: subcuenta,
     origen: donde !== 'tabla' ? donde : subcuenta || extra.serie ? 'empresa' : 'vacia', despacho_hereda: false, ...extra })
const LISTA = {
  casillas: [
    C('ret_rec_profesionales', 'retencion', 1, 'Profesionales / Agricultores', 'recibidas', true, 'retencion', '47510000'),
    C('ret_rec_alquiler_local', 'retencion', 2, 'Alquiler de local (115)', 'recibidas', true, 'retencion', '47510000'),
    C('ret_rec_alquiler_negocio', 'retencion', 3, 'Alquiler de negocio (123)', 'recibidas', false, 'retencion', null),
    C('ret_rec_modulos', 'retencion', 4, 'Módulos', 'recibidas', true, 'retencion', null, { sin_tipo: true }),
    C('ret_exp_profesionales', 'retencion', 1, 'Profesionales / Agricultores', 'expedidas', true, 'tabla', '47300000'),
    C('ret_exp_alquiler_local', 'retencion', 2, 'Alquiler de local (115)', 'expedidas', false, 'tabla', null),
    C('ret_exp_alquiler_negocio', 'retencion', 3, 'Alquiler de negocio (123)', 'expedidas', false, 'tabla', null),
    C('303_acreedor', 'declaraciones', 1, 'Resultado acreedor', '303', true, 'tabla', '47500000'),
    C('303_deudor', 'declaraciones', 2, 'Resultado deudor', '303', true, 'tabla', '47000000'),
    C('123_cierre', 'declaraciones', 3, 'H.P. retenc. dividendos', '123', true, 'modelo', null),
    C('303_prorrata', 'declaraciones', 4, 'Prorrata / No deducible', '303', false, 'tabla', null),
    C('111_cierre', 'declaraciones', 5, 'Subcuenta de cierre', '111', true, 'modelo', null),
    C('115_cierre', 'declaraciones', 6, 'Subcuenta de cierre', '115', true, 'modelo', null),
    C('auto_serie', 'automaticos', 1, 'Serie', null, true, 'tabla', null, { serie: 4, serie_nombre: 'General' }),
    C('auto_pyg', 'automaticos', 2, 'Pérdidas y ganancias', null, false, 'tabla', null),
    C('auto_cobros_pagos', 'automaticos', 3, 'Cobros/pagos por defecto', null, false, 'tabla', null),
    C('auto_var_positiva', 'automaticos', 4, 'Var. positiva existencias', null, false, 'tabla', null),
    C('auto_var_negativa', 'automaticos', 5, 'Var. negativa existencias', null, false, 'tabla', null),
    C('suplidos', 'otras', 1, 'Subcuenta de suplidos', null, true, 'tabla', '55500001'),
  ],
  iva: [{ pct: 21, trato: 'taxed', soportado: '47200021', repercutido: '47700021', tipos: 1, editable: true }, { pct: 10, trato: 'taxed', soportado: '47200010', repercutido: '47700010', tipos: 1, editable: true }],
  series: [{ codigo: 4, nombre: 'General' }, { codigo: 9, nombre: 'Asientos automáticos' }],
  tipos_iva: [21, 10, 5, 4],
}

async function entrar(page: Page) {
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await elegirEmpresa(page, GESTORIA)
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })
  await abierta(page, 'Inicio')
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`E5e · «Asignación de cuentas» a ${ancho} × ${alto}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
    test.setTimeout(180_000)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
    // Las escrituras se contestan aquí (la base no se toca) y se guarda lo que se manda.
    const mandado: { f: string; cuerpo: Record<string, unknown> }[] = []
    await page.route('**/rest/v1/rpc/conta_asignacion_cuentas*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LISTA) }))
    for (const f of ['conta_asignacion_guardar', 'conta_asignacion_serie_guardar', 'conta_asignacion_iva_guardar', 'conta_asignacion_iva_borrar']) {
      await page.route(`**/rest/v1/rpc/${f}*`, (r) => {
        const cuerpo = r.request().postDataJSON() as Record<string, unknown>
        mandado.push({ f, cuerpo })
        const texto = f === 'conta_asignacion_serie_guardar' ? `Serie de los asientos automáticos: ${String(cuerpo.p_serie)}.`
          : f === 'conta_asignacion_iva_guardar' ? `IVA del ${String(cuerpo.p_pct)} %: soportado ${String(cuerpo.p_soportado)}, repercutido ${String(cuerpo.p_repercutido)}.`
          : `«${String(cuerpo.p_clave)}»: ${String(cuerpo.p_subcuenta)}.`
        return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ texto }) })
      })
    }
    await page.setViewportSize({ width: ancho, height: alto })
    await entrar(page)

    await page.getByRole('tablist', { name: 'La cinta' }).getByRole('tab', { name: 'Definiciones' }).click()
    await page.locator('[data-boton="parametros"]').click()
    const v = zonaActiva(page).locator('[data-pantalla="parametros-empresa"]')
    await expect(v).toBeVisible({ timeout: 30_000 })
    const pestanas = v.getByRole('tablist', { name: 'Partes de los parámetros' }).getByRole('tab')
    await expect(pestanas.nth(1)).not.toHaveAttribute('data-apagada', 'si')
    await pestanas.nth(1).click()
    await expect(pestanas.nth(1)).toHaveAttribute('aria-selected', 'true')
    await expect(v.getByText('Leyendo la asignación de cuentas…')).toHaveCount(0, { timeout: 30_000 })
    await expect(v.locator('[role="alert"]')).toHaveCount(0)

    // Las cajas de ERP10, en su orden.
    for (const t of ['Retención en facturas', 'Declaraciones periódicas', 'Asientos automáticos', 'Otras', 'Subcuentas de IVA']) {
      await expect(v.getByRole('region', { name: t, exact: true })).toBeVisible()
    }

    // Lo de hoy, tal cual: la 4750 del 303, la serie 4, la 555 de suplidos; P y G, apagada.
    const acreedor = v.getByLabel('303 · Resultado acreedor', { exact: true })
    await expect(acreedor).toHaveValue('47500000')
    const serie = v.getByRole('combobox', { name: 'Serie de los asientos automáticos' })
    await expect(serie).toHaveValue('4')
    const suplidos = v.getByLabel('Subcuenta de suplidos', { exact: true })
    await expect(suplidos).toHaveValue('55500001')
    await expect(v.getByLabel('Pérdidas y ganancias', { exact: true })).toBeDisabled()
    await expect(v.locator('[data-casilla="auto_pyg"]')).toHaveAttribute('title', /Aún no está en Sumied/)

    // Mal escrita: no se guarda y lo dice; Esc deshace.
    const guardar = v.locator('[data-boton="guardar"]')
    const antes = await acreedor.inputValue()
    await acreedor.fill('4750A')
    await expect(guardar).toBeDisabled()
    await expect(v.getByText(/303 · Resultado acreedor: Una subcuenta son solo números/)).toBeVisible()
    await acreedor.press('Escape')
    await expect(acreedor).toHaveValue(antes)

    // La serie y los suplidos: F2 manda cada uno a su función.
    const otraSerie = await serie.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).find((x) => x !== '4') ?? null)
    expect(otraSerie).toBe('9')
    await serie.selectOption('9')
    await suplidos.fill('55500100')
    await expect(v.locator('[data-origen="cambiada"]').first()).toBeVisible()
    await expect(guardar).toBeEnabled()
    await guardar.click()
    await expect(v.getByRole('status')).toContainText('Guardado.', { timeout: 30_000 })
    await expect(v.getByRole('status')).toContainText('«suplidos»: 55500100.')
    expect(mandado.find((m) => m.f === 'conta_asignacion_guardar')?.cuerpo).toMatchObject({ p_clave: 'suplidos', p_subcuenta: '55500100' })
    expect(mandado.find((m) => m.f === 'conta_asignacion_serie_guardar')?.cuerpo).toMatchObject({ p_serie: 9 })

    // Subcuentas de IVA: «Nueva» abre la ficha; con el % y sus 472/477, F2 la manda.
    const iva = v.getByRole('region', { name: 'Subcuentas de IVA' })
    await iva.locator('[data-boton="iva-nueva"]').click()
    const pct = iva.getByRole('combobox', { name: '% de IVA' })
    await expect(pct).toBeEnabled()
    // El 5 % no tiene línea: se elige y se ponen sus dos subcuentas.
    await pct.selectOption('5')
    await iva.getByLabel('IVA soportado', { exact: true }).fill('47200005')
    await iva.getByLabel('IVA repercutido', { exact: true }).fill('47700005')
    await expect(guardar).toBeEnabled()
    await guardar.click()
    await expect(v.getByRole('status')).toContainText('IVA del 5 %', { timeout: 30_000 })
    expect(mandado.find((m) => m.f === 'conta_asignacion_iva_guardar')?.cuerpo).toMatchObject({ p_pct: 5, p_soportado: '47200005', p_repercutido: '47700005' })

    // La página no rueda (rueda el cuerpo de la ventana).
    const m = await page.evaluate(() => ({ alto: document.documentElement.scrollHeight, ventana: window.innerHeight }))
    expect(m.alto).toBeLessThanOrEqual(m.ventana + 1)
    expect(errores).toEqual([])
  })
}
