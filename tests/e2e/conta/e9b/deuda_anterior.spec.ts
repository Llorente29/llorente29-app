/// <reference lib="dom" />
// tests/e2e/conta/e9b/deuda_anterior.spec.ts
//
// DA1 (16/12) · «Recibos y cobros» › «Deuda anterior» (Julio, 16/12 11:11): lo que un cliente debe de antes de noviembre se
// apunta a mano, con su concepto, y se suma a su recobro. A 1366 y a 1920:
//   1. la lista de la empresa: lo que se debe arriba con su total, lo cobrado y lo quitado (no se esconde ninguna fila);
//   2. apuntar: buscar el cliente por nombre, lo de después del 01/11 no se deja guardar, y al guardar la frase de la base
//      arriba y la deuda en la lista;
//   3. «Cobrada» (por transferencia, con su día) y «Quitar» (con su porqué), cada una con su frase;
//   4. al cerrar con algo cambiado, la pantalla vuelve a leer los recibos.
// La sesión, el marco y la cuenta de prueba son staging y el código de verdad. Lo que se lee y lo que se escribe se simula
// (siembra.ts y aquí): staging no recibe nada. Todo inventado (T11).

import { mkdirSync } from 'node:fs'
import { test, expect, type Route } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'
import { rest } from '../api'
import { simular } from './siembra'
import { encender } from '../d5/comun'
import { elMarco } from '../empresa'

const DIR = 'docs/conta/capturas/e9b'
type Fila = Record<string, unknown>
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })

const CLIENTES = [
  { id: '00000000-0000-4000-8000-0000000da101', nombre: 'Persona Inventada Uno', nif: '00000000T' },
  { id: '00000000-0000-4000-8000-0000000da102', nombre: 'Empresa Inventada Dos, S.L.', nif: 'B00000000' },
  { id: '00000000-0000-4000-8000-0000000da103', nombre: 'Persona Inventada Tres', nif: null },
]
const deuda = (x: Fila): Fila => ({
  id: '00000000-0000-4000-8000-0000000da201', party_id: CLIENTES[0].id, cliente: CLIENTES[0].nombre, nif: CLIENTES[0].nif, concepto: 'Cuotas de julio a octubre',
  origen: '2026-07-01', cent: 34520, factura: '1/9999', nota: null, creado_at: '2026-12-16T09:00:00Z', creado_por: 'Persona de Prueba',
  quitada_at: null, quitada_por: null, quitada_motivo: null, cobrada_el: null, cobrada_via: null, cobrada_por: null, ...x,
})

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`«Deuda anterior» a ${ancho}: la lista, apuntar, cobrada y quitar`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'Recibos y cobros, en el ordenador')
    test.setTimeout(120_000)
    await page.setViewportSize({ width: ancho, height: alto })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    const s = await entrarComo(page, CUENTA_A.email)
    const r = await rest<{ id: string }[]>(s, 'GET', `company?select=id&account_id=eq.${CUENTA_A.id}&order=created_at.asc`)
    const Q = r.datos?.[0]?.id
    if (!Q) throw new Error(`La cuenta de prueba A no tiene empresa (HTTP ${r.status}).`)
    await simular(page, Q)

    // Lo de la deuda anterior, en memoria.
    let deudas: Fila[] = [
      deuda({}),
      deuda({ id: '00000000-0000-4000-8000-0000000da202', party_id: CLIENTES[2].id, cliente: CLIENTES[2].nombre, nif: null, concepto: 'IRPF 2024', origen: '2025-06-30', cent: 18150, factura: null, cobrada_el: '2026-12-10', cobrada_via: 'transferencia', cobrada_por: 'Persona de Prueba' }),
    ]
    const escritos: { f: string; args: Fila }[] = []
    let lecturasRecibos = 0
    page.on('request', (q) => { if (/\/rpc\/conta_recibos_cobros/.test(q.url())) lecturasRecibos += 1 })
    await page.route(/\/rest\/v1\/rpc\/conta_deuda_anterior_[a-z]+|\/rest\/v1\/rpc\/conta_gc_cobro_otra_via_quitar/, (q) => {
      const f = /\/rpc\/([a-z_]+)/.exec(q.request().url())![1]
      const a = (q.request().postDataJSON() ?? {}) as Fila
      if (f === 'conta_deuda_anterior_lista') return json(q, { deudas, clientes: CLIENTES })
      escritos.push({ f, args: a })
      if (f === 'conta_deuda_anterior_guardar') {
        const c = CLIENTES.find((x) => x.id === a.p_party)!
        deudas = [deuda({ id: '00000000-0000-4000-8000-0000000da203', party_id: c.id, cliente: c.nombre, nif: c.nif, concepto: a.p_concepto, origen: a.p_origen, cent: Math.round(Number(a.p_importe) * 100), factura: a.p_factura }), ...deudas]
        return json(q, { id: '00000000-0000-4000-8000-0000000da203', frase: `Apuntado: ${c.nombre} debe 1.045,00 € de «${a.p_concepto}» (de 07/2025). Ya cuenta en «Te deben» y en sus avisos.` })
      }
      if (f === 'conta_deuda_anterior_cobrada') {
        deudas = deudas.map((d) => (d.id === a.p_id ? { ...d, cobrada_el: a.p_fecha, cobrada_via: a.p_via } : d))
        return json(q, { frase: 'Guardado: Persona Inventada Uno pagó los 345,20 € de «Cuotas de julio a octubre» por transferencia. Ya no sale en «Te deben» ni en sus avisos.' })
      }
      if (f === 'conta_deuda_anterior_quitar') {
        deudas = deudas.map((d) => (d.id === a.p_id ? { ...d, quitada_at: '2026-12-16T10:00:00Z', quitada_motivo: a.p_motivo } : d))
        return json(q, { frase: 'Quitado: los 1.045,00 € de «Impuesto de Sociedades 2024» de Empresa Inventada Dos, S.L. ya no cuentan.' })
      }
      return json(q, { frase: '' })
    })
    await encender(page, ['conta_nucleo'])

    await page.goto(`/conta/ventas/recibos-y-cobros?empresa=${Q}&aspecto=nuevo`, { timeout: 30_000 })
    await expect(elMarco(page)).toBeVisible({ timeout: 40_000 })
    const pantalla = page.locator('[data-pantalla="recibos-y-cobros"]')
    await expect(pantalla).toHaveAttribute('data-cargada', 'si', { timeout: 40_000 })

    // 1. La lista.
    await pantalla.getByRole('button', { name: 'Deuda anterior' }).click()
    const dlg = pantalla.getByRole('dialog', { name: 'Deuda anterior' })
    const tabla = dlg.getByRole('table', { name: 'Deuda anterior apuntada' })
    await expect(tabla.locator('tbody tr')).toHaveCount(2)
    await expect(dlg.locator('[data-deuda-total]')).toHaveText('Deben 345,20 €')
    await expect(tabla.locator('tr[data-deuda="debe"]')).toContainText('Cuotas de julio a octubre · fra. 1/9999')
    await expect(tabla.locator('tr[data-deuda="cobrada"]')).toContainText('Cobrada el 10/12/2026')

    // 2. Apuntar: el cliente por su nombre; lo de noviembre no se deja.
    await dlg.getByRole('button', { name: 'Apuntar deuda anterior' }).click()
    await dlg.getByLabel('Cliente').fill('inventada dos')
    await dlg.getByRole('option', { name: /Empresa Inventada Dos/ }).click()
    await dlg.getByLabel('Concepto').fill('Impuesto de Sociedades 2024')
    await dlg.getByLabel('De cuándo').fill('2026-11-05')
    await dlg.getByLabel('Importe (€)').fill('1.045,00')
    await expect(dlg.locator('[data-falta]')).toContainText('aquí solo va lo de antes')
    await expect(dlg.getByRole('button', { name: 'Apuntar la deuda' })).toBeDisabled()
    await dlg.getByLabel('De cuándo').fill('2025-07-25')
    await expect(dlg.locator('[data-falta]')).toHaveCount(0)
    const caja = await dlg.boundingBox()
    expect(caja!.y + caja!.height, 'el diálogo, dentro de la pantalla').toBeLessThanOrEqual(alto)
    mkdirSync(DIR, { recursive: true })
    await page.screenshot({ path: `${DIR}/14_deuda_anterior_apuntar-${ancho}.png` })
    await dlg.getByRole('button', { name: 'Apuntar la deuda' }).click()
    await expect(dlg.getByRole('status')).toHaveText(/^Apuntado: Empresa Inventada Dos, S\.L\. debe 1\.045,00 €/)
    expect(escritos.at(-1)).toEqual({ f: 'conta_deuda_anterior_guardar', args: {
      p_company: Q, p_party: CLIENTES[1].id, p_concepto: 'Impuesto de Sociedades 2024', p_origen: '2025-07-25', p_importe: 1045, p_factura: null, p_nota: null } })
    await expect(tabla.locator('tbody tr')).toHaveCount(3)
    await expect(dlg.locator('[data-deuda-total]')).toHaveText('Deben 1.390,20 €')

    // 3. Cobrada y quitar, cada una con su frase.
    await tabla.locator('tr', { hasText: 'Cuotas de julio a octubre' }).getByRole('button', { name: 'Cobrada' }).click()
    await dlg.getByRole('button', { name: 'Guardar: cobrada' }).click()
    await expect(dlg.getByRole('status')).toContainText('Ya no sale en «Te deben» ni en sus avisos.')
    expect(escritos.at(-1)?.f).toBe('conta_deuda_anterior_cobrada')
    expect(escritos.at(-1)?.args).toMatchObject({ p_via: 'transferencia', p_nota: null })
    await tabla.locator('tr', { hasText: 'Impuesto de Sociedades 2024' }).getByRole('button', { name: 'Quitar' }).click()
    await expect(dlg.getByRole('button', { name: 'Quitar la deuda' })).toBeDisabled()
    await dlg.getByLabel('Por qué').fill('Apuntada por error')
    await dlg.getByRole('button', { name: 'Quitar la deuda' }).click()
    await expect(dlg.getByRole('status')).toHaveText(/^Quitado: los 1\.045,00 €/)
    await expect(dlg.locator('[data-deuda-total]')).toHaveText('Nada pendiente')
    await expect(tabla.locator('tbody tr')).toHaveCount(3)
    await expect(tabla.locator('tr[data-deuda="quitada"]')).toContainText('Quitada: Apuntada por error')
    await page.screenshot({ path: `${DIR}/15_deuda_anterior_lista-${ancho}.png` })

    // 4. Al cerrar, se vuelven a leer los recibos.
    const antes = lecturasRecibos
    await dlg.getByRole('button', { name: 'Cerrar' }).click()
    await expect(dlg).toHaveCount(0)
    await expect.poll(() => lecturasRecibos).toBeGreaterThan(antes)
    expect(errores, 'errores de la página').toEqual([])
  })
}
