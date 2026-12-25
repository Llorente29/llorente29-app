// tests/e2e/conta/certificados/dehu.spec.ts
//
// DEH1 · Quién ha firmado para la DEHú, contra staging, como la cuenta A, en ordenador y en móvil: se busca a un cliente, se apunta como firmada
// con su fecha y sale en su pestaña. La conexión, sembrada como apagada: la función habla con la DEHú y aquí no se la llama.
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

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
  const autorizacion = () => pedir<{ estado: string; firmada_el: string }[]>('GET', `conta_cyn_dehu?select=estado,firmada_el&account_id=eq.${CUENTA_A.id}&party_id=eq.${CLIENTE}`)
  const quitar = () => pedir('POST', 'rpc/conta_cyn_dehu_marcar', { p_cuenta: CUENTA_A.id, p_clientes: [CLIENTE], p_estado: 'sin_pedir', p_fecha: null })
  const [{ name: nombre }] = await pedir<{ name: string }[]>('GET', `party?select=name&id=eq.${CLIENTE}`)
  await quitar()
  try {
    // Los clientes del despacho los ponen la gestoría y el CRM, y en staging una persona no los escribe: la lista va sembrada con uno de verdad y
    // su autorización, leída de la base. Apuntarla es de verdad.
    await page.route('**/rest/v1/rpc/conta_cyn_dehu_lista*', async (r) => {
      const [d] = await autorizacion()
      await r.fulfill({ json: [{ party_id: CLIENTE, cliente: nombre, nif: 'B00000000', estado: d?.estado ?? 'sin_pedir', pedida_el: null, firmada_el: d?.firmada_el ?? null, retirada_el: null, correcta_at: null, fallo: null, certificado_hasta: null }] })
    })
    await page.route('**/functions/v1/conta-dehu', (r) => r.fulfill({ json: { lista: false }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }))
    await page.goto('/conta/despacho/certificados')
    await page.getByRole('tab', { name: 'DEHú' }).click({ timeout: 45_000 })
    await expect(page.getByText('Conexión apagada')).toBeVisible({ timeout: 30_000 })
    await page.getByLabel('Buscar un cliente').fill(nombre)
    await page.getByRole('checkbox', { name: `Marcar ${nombre}` }).check()
    await page.screenshot({ path: `docs/conta/capturas/certificados/deh1-firmas-${info.project.name}.png` })
    await page.getByRole('button', { name: 'Apuntar 1 cliente', exact: true }).click()
    await expect(page.getByText('Apuntado 1 cliente como «firmada».')).toBeVisible({ timeout: 30_000 })
    expect(await autorizacion()).toMatchObject([{ estado: 'firmada' }])
    await page.getByRole('button', { name: /^Firmadas/ }).or(page.getByRole('tab', { name: /^Firmadas/ })).first().click()
    await expect(page.getByText(nombre).first()).toBeVisible({ timeout: 30_000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  } finally {
    await quitar()
  }
  expect(errores).toEqual([])
})
