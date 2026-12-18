// tests/e2e/conta/crm/obligaciones.spec.ts
//
// FD12b · La rejilla de Obligaciones de la ficha del cliente y su ciclo, contra staging, como la cuenta A, en ordenador y en
// móvil. En el cliente fijo de la semilla C03 (Catering Eventos Norte) se apunta el 130 trimestral, y por la pantalla: se ve
// el 2026 con lo fuera de plazo arriba y el plazo de cada trimestre, se empieza a preparar el 1T, se apunta presentado con
// su día y su justificante (con la confirmación que dice qué pasó) y «no procede» pide motivo. Al final se deja todo como
// estaba. Datos inventados (T11). Capturas en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo, type Sesion } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

async function rpc(s: Sesion, nombre: string, args: Record<string, unknown>) {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const texto = await r.text()   // quitar devuelve void: cuerpo vacío
  return { status: r.status, cuerpo: (texto ? JSON.parse(texto) : null) as unknown }
}

test('Obligaciones: la rejilla del 130 y su ciclo hasta presentada', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)

  // Siembra: el 130 trimestral desde enero de 2026, con los cuatro trimestres pendientes.
  const poner = await rpc(s, 'conta_crm_cliente_modelo_poner', { p_cuenta: CUENTA_A.id, p_party: CLIENTE, p_modelo: '130', p_cadencia: 'quarterly', p_desde: '2026-01-01' })
  expect(poner.status, JSON.stringify(poner.cuerpo)).toBe(200)
  const modeloId = poner.cuerpo as string
  const vuelta = async () => {
    for (const p of ['1T', '2T', '3T', '4T']) {
      await rpc(s, 'conta_crm_obligacion_marcar', { p_cuenta: CUENTA_A.id, p_party: CLIENTE, p_modelo: '130', p_ejercicio: 2026, p_periodo: p, p_estado: 'pendiente' })
    }
  }
  await vuelta()

  try {
    await page.goto(`/conta/crm/clientes/${CLIENTE}?s=obligaciones`)
    const obl = page.getByRole('region', { name: 'Obligaciones', exact: true })
    await expect(obl).toBeVisible({ timeout: 45_000 })
    await obl.getByRole('tab', { name: '2026' }).click()
    const rejilla = obl.getByRole('list', { name: 'Calendario fiscal 2026' })
    await expect(rejilla).toBeVisible({ timeout: 30_000 })
    await expect(obl.getByRole('alert')).toHaveCount(0)

    // Regla 7: lo vencido, arriba; y la rejilla lo enseña todo (los cuatro trimestres, con su plazo).
    const vencido = obl.getByRole('region', { name: 'Fuera de plazo' })
    await expect(vencido).toContainText('130 1T 2026')
    await expect(rejilla.locator('.fob-celda')).toHaveCount(4)
    const t1 = rejilla.locator('.fob-celda[data-periodo="1T"]')
    await expect(t1).toContainText('20 abr')                    // el plazo leído en la sede (FD12a)
    await expect(t1).toHaveAttribute('data-estado', 'fuera_de_plazo')
    await expect(rejilla.locator('.fob-celda[data-periodo="4T"]')).toContainText('1 feb')
    await page.screenshot({ path: `docs/conta/capturas/crm/fd12b-rejilla-${info.project.name}.png`, fullPage: true })

    // El ciclo: empezar a prepararla…
    await t1.click()
    const panel = page.getByRole('dialog', { name: /^Obligación 130/ })
    await expect(panel).toContainText('Hasta el 20 abr 2026')
    await panel.getByRole('button', { name: 'Empezar a prepararla' }).click()
    await expect(panel.getByRole('status')).toContainText('En curso: 130 · Pago a cuenta del IRPF · 1T 2026', { timeout: 30_000 })
    await expect(panel).toContainText('Preparada por')

    // …«no procede» sin motivo no pasa…
    await panel.getByRole('button', { name: /no procede/ }).click()
    await panel.getByRole('button', { name: /^Confirmar/ }).click()
    await expect(panel.getByRole('alert')).toContainText('por qué no procede')
    await panel.getByRole('button', { name: 'Atrás' }).click()

    // …y apuntarla presentada, con día y justificante: la confirmación lo cuenta.
    await panel.getByRole('button', { name: 'Apuntar como presentada' }).click()
    await panel.getByLabel(/Justificante o nota/).fill('Justificante 0000000000 (inventado)')
    await page.screenshot({ path: `docs/conta/capturas/crm/fd12b-presentar-${info.project.name}.png` })
    await panel.getByRole('button', { name: /^Confirmar/ }).click()
    await expect(panel.getByRole('status')).toContainText('Presentada: 130 · Pago a cuenta del IRPF · 1T 2026, el', { timeout: 30_000 })
    await expect(panel).toContainText('Justificante 0000000000')
    await page.screenshot({ path: `docs/conta/capturas/crm/fd12b-confirmada-${info.project.name}.png` })
    await panel.getByRole('button', { name: 'Cerrar el panel' }).click()
    await expect(rejilla.locator('.fob-celda[data-periodo="1T"]')).toHaveAttribute('data-estado', 'presentada', { timeout: 30_000 })
    await expect(vencido).not.toContainText('130 1T 2026')
    await expect(vencido).toContainText('130 2T 2026')          // lo demás sigue arriba

    // Recarga: lo apuntado se queda.
    await page.reload()
    await obl.getByRole('tab', { name: '2026' }).click()
    await expect(rejilla.locator('.fob-celda[data-periodo="1T"]')).toHaveAttribute('data-estado', 'presentada', { timeout: 30_000 })
    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (desborda) test.info().annotations.push({ type: 'aviso', description: 'La ficha se sale en horizontal a este ancho (§5, móvil).' })
    await obl.screenshot({ path: `docs/conta/capturas/crm/fd12b-seccion-${info.project.name}.png` })
  } finally {
    await vuelta()
    await rpc(s, 'conta_crm_cliente_modelo_quitar', { p_cuenta: CUENTA_A.id, p_id: modeloId })
  }
  expect(errores).toEqual([])
})
