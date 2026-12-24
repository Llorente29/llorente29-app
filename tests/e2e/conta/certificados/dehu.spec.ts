// tests/e2e/conta/certificados/dehu.spec.ts
//
// DEH1 · Quién ha firmado para la DEHú, contra staging, como la cuenta A, en ordenador y en móvil: se busca a un cliente, se apunta como firmada
// con su fecha y sale en su pestaña. La conexión, sembrada como apagada: la función habla con la DEHú y aquí no se la llama.
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, entrarComo } from '../sesion'

test('La DEHú: apuntar quién ha firmado', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const cabeceras = { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }
  const pedir = async <T,>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> => {
    const r = await fetch(`${STAGING_URL}/rest/v1/${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), t = await r.text()
    expect(r.status, `${ruta}: ${t.slice(0, 300)}`).toBeLessThan(300)
    return (t ? JSON.parse(t) : null) as T
  }
  const raiz = `Firma Inventada ${info.project.name}`, nombre = `${raiz} ${Date.now()}`
  // Los que dejara una pasada cortada, de hace más de una hora: no los de otra que esté en marcha.
  const viejos = await pedir<{ id: string }[]>('GET', `party?select=id&account_id=eq.${CUENTA_A.id}&name=like.${encodeURIComponent(`${raiz} *`)}&created_at=lt.${new Date(Date.now() - 3_600_000).toISOString()}`)
  const quitar = async (id: string) => {
    await pedir('POST', 'rpc/conta_cyn_dehu_marcar', { p_cuenta: CUENTA_A.id, p_clientes: [id], p_estado: 'sin_pedir', p_fecha: null })
    await pedir('DELETE', `conta_gestoria_cliente?account_id=eq.${CUENTA_A.id}&party_id=eq.${id}`)
    await pedir('DELETE', `party?id=eq.${id}`)
  }
  for (const v of viejos) await quitar(v.id)
  const [cliente] = await pedir<{ id: string }[]>('POST', 'party', { account_id: CUENTA_A.id, name: nombre, source: 'manual' })
  try {
    await pedir('POST', 'conta_gestoria_cliente', { account_id: CUENTA_A.id, party_id: cliente.id })
    await page.route('**/functions/v1/conta-dehu', (r) => r.fulfill({ json: { lista: false }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }))
    await page.goto('/conta/despacho/certificados')
    await page.getByRole('tab', { name: 'DEHú' }).click({ timeout: 45_000 })
    await expect(page.getByText('Conexión apagada')).toBeVisible({ timeout: 30_000 })
    await page.getByLabel('Buscar un cliente').fill(nombre)
    await page.getByRole('checkbox', { name: new RegExp(nombre) }).check()
    await page.screenshot({ path: `docs/conta/capturas/certificados/deh1-firmas-${info.project.name}.png` })
    await page.getByRole('button', { name: 'Apuntar 1 cliente', exact: true }).click()
    await expect(page.getByText('Apuntado 1 cliente como «firmada».')).toBeVisible({ timeout: 30_000 })
    await page.getByRole('button', { name: /^Firmadas/ }).or(page.getByRole('tab', { name: /^Firmadas/ })).first().click()
    await expect(page.getByText(nombre).first()).toBeVisible({ timeout: 30_000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  } finally {
    await quitar(cliente.id)
  }
  expect(errores).toEqual([])
})
