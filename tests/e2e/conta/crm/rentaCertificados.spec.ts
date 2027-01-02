// tests/e2e/conta/crm/rentaCertificados.spec.ts
//
// FD15 · Las secciones «Renta» y «Certificados y notificaciones» de la ficha del cliente, contra staging, como la cuenta A, en
// ordenador y en móvil. En el cliente fijo de la semilla C03 (Catering Eventos Norte) se siembran dos rentas y un certificado
// ya caducado (datos inventados, T11), se miran las dos secciones (solo lectura) y al final se deja todo como estaba.
// Capturas en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo, type Sesion } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

async function rest(s: Sesion, metodo: 'GET' | 'POST' | 'DELETE', ruta: string, cuerpo?: unknown) {
  const r = await fetch(`${STAGING_URL}/rest/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  const texto = await r.text()
  return { status: r.status, cuerpo: (texto ? JSON.parse(texto) : null) as { id: string }[] | null }
}

async function rpc(s: Sesion, nombre: string, args: Record<string, unknown>) {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const texto = await r.text()
  return { status: r.status, cuerpo: (texto ? JSON.parse(texto) : null) as unknown }
}

test('Renta y Certificados: las dos secciones de la ficha leen de sus módulos', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const creadas: { tabla: string; id: string }[] = []
  let relacion: string | null = null
  const sembrar = async (tabla: string, fila: Record<string, unknown>) => {
    const r = await rest(s, 'POST', tabla, { account_id: CUENTA_A.id, ...fila })
    expect(r.status, JSON.stringify(r.cuerpo)).toBeLessThan(300)
    creadas.push({ tabla, id: r.cuerpo![0].id })
  }
  try {
    await sembrar('conta_renta_declaracion', { ejercicio: 2025, titular_party_id: CLIENTE, estado: 'borrador' })
    await sembrar('conta_renta_declaracion', { ejercicio: 2024, titular_party_id: CLIENTE, estado: 'presentada', presentada_at: '2025-06-20T10:00:00Z' })
    // Un socio con ficha propia y su renta, para que la sección enseñe a quién es. La ficha del socio se reutiliza entre
    // pasadas (la relación se borra «blanda» y con ella puesta la ficha no se puede borrar): se busca y, si no está, se crea.
    const NOMBRE_SOCIO = 'Ana Socia Inventada'
    let socio = await rest(s, 'GET', `party?select=id&account_id=eq.${CUENTA_A.id}&name=eq.${encodeURIComponent(NOMBRE_SOCIO)}&limit=1`)
    if (!socio.cuerpo?.length) socio = await rest(s, 'POST', 'party', { account_id: CUENTA_A.id, name: NOMBRE_SOCIO, source: 'manual' })
    expect(socio.status, JSON.stringify(socio.cuerpo)).toBeLessThan(300)
    const socioId = socio.cuerpo![0].id
    const rel = await rpc(s, 'conta_crm_relacion_guardar', { p_cuenta: CUENTA_A.id, p_id: null, p_party: CLIENTE, p_con_party: socioId, p_con_nombre: null, p_papel: 'socio', p_porcentaje: 50, p_detalle: null })
    expect(rel.status, JSON.stringify(rel.cuerpo)).toBeLessThan(300)
    relacion = rel.cuerpo as string
    await sembrar('conta_renta_declaracion', { ejercicio: 2025, titular_party_id: socioId, estado: 'borrador' })
    await sembrar('conta_cyn_certificado', { party_id: CLIENTE, tipo: 'representante_pj', titular_nombre: 'Titular Inventado', emisor: 'FNMT', caduca_el: '2026-11-30', donde: 'despacho' })

    // Renta: una fila por persona y ejercicio, todas (regla 7); lo que pide trabajo, arriba.
    // La campaña y las caducidades dependen del día: el navegador va a diciembre de 2026, el de la siembra.
    await page.clock.setFixedTime(new Date('2026-12-15T10:00:00+01:00'))
    await page.goto(`/conta/crm/clientes/${CLIENTE}?s=renta`)
    const renta = page.getByRole('region', { name: 'Renta', exact: true })
    await expect(renta).toBeVisible({ timeout: 45_000 })
    const tabla = renta.getByRole('table', { name: /Rentas del cliente/ })
    await expect(tabla).toBeVisible({ timeout: 30_000 })
    await expect(tabla.locator('tbody tr')).toHaveCount(3)
    await expect(tabla.locator('tbody tr').first()).toContainText('Titular')
    await expect(tabla.locator('tbody tr').first()).toContainText('Faltan datos')
    await expect(tabla.locator('tbody tr').nth(1)).toContainText('Ana Socia Inventada')
    await expect(tabla.locator('tbody tr').nth(1)).toContainText('Socio')
    await expect(tabla.locator('tbody tr').nth(2)).toContainText('Presentada el 20/06/2025')
    await expect(renta.getByRole('link', { name: 'Abrir renta 2025' })).toBeVisible()
    await expect(renta.getByRole('alert')).toHaveCount(0)
    await renta.screenshot({ path: `docs/conta/capturas/crm/fd15-renta-${info.project.name}.png` })

    // Certificados y notificaciones: el caducado, en rojo y arriba; las tres filas siempre.
    await page.goto(`/conta/crm/clientes/${CLIENTE}?s=certificados`)
    const cyn = page.getByRole('region', { name: 'Certificados y notificaciones', exact: true })
    await expect(cyn).toBeVisible({ timeout: 45_000 })
    const estado = cyn.getByRole('table', { name: /Estado de certificados/ })
    await expect(estado).toBeVisible({ timeout: 30_000 })
    await expect(estado.locator('tbody tr')).toHaveCount(3)
    await expect(estado.locator('tbody tr').first()).toContainText('Certificado de la sociedad')
    await expect(estado.locator('tbody tr').first()).toContainText('Caducado')
    await expect(estado.locator('tbody tr').first()).toContainText('Caducó el 30/11/2026')
    await expect(estado).toContainText('Vigilancia (AEAT y DEHú)')
    await expect(estado).toContainText('Apoderamiento al despacho')
    await expect(cyn).toContainText('1 caducado')
    await expect(cyn.getByRole('alert')).toHaveCount(0)
    await cyn.screenshot({ path: `docs/conta/capturas/crm/fd15-certificados-${info.project.name}.png` })

    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (desborda) test.info().annotations.push({ type: 'aviso', description: 'La ficha se sale en horizontal a este ancho (§5, móvil).' })
  } finally {
    if (relacion) await rpc(s, 'conta_crm_relacion_borrar', { p_cuenta: CUENTA_A.id, p_id: relacion })
    for (const c of [...creadas].reverse()) await rest(s, 'DELETE', `${c.tabla}?id=eq.${c.id}&account_id=eq.${CUENTA_A.id}`)
  }
  expect(errores).toEqual([])
})
