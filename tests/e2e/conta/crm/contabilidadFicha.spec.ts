// tests/e2e/conta/crm/contabilidadFicha.spec.ts
//
// Sumied (21/12) · Una sola ficha del cliente, la del CRM, con su pestaña «Contabilidad», contra staging, como la cuenta A, en
// ordenador y en móvil. Solo lee: no aprueba nada (los asientos validados no se deshacen). Lo que se espera sale de la fila
// del despacho de ese cliente (conta_despacho_empresa), leída antes: con empresa de esta cuenta, lo suyo; sin ella, el porqué.
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo, type Sesion } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

async function leer<T>(s: Sesion, ruta: string): Promise<T[]> {
  const r = await fetch(`${STAGING_URL}/rest/v1/${ruta}`, { headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}` } })
  const texto = await r.text()
  expect(r.status, texto).toBeLessThan(300)
  return JSON.parse(texto) as T[]
}

test('La ficha del CRM lleva la contabilidad del cliente, y la empresa lleva a su ficha', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const [fila] = await leer<{ company_id: string | null }>(s, `conta_despacho_empresa?select=company_id&account_id=eq.${CUENTA_A.id}&party_id=eq.${CLIENTE}`)

  await page.goto(`/conta/crm/clientes/${CLIENTE}?p=contabilidad`)
  await expect(page.getByRole('tab', { name: /^Contabilidad/ })).toHaveAttribute('aria-selected', 'true', { timeout: 45_000 })
  const seccion = page.getByRole('region', { name: 'Contabilidad', exact: true })
  if (!fila) await expect(seccion).toContainText('No está unido a ninguna empresa de Sumied', { timeout: 30_000 })
  else if (!fila.company_id) await expect(seccion).toContainText('Su contabilidad no está en Sumied', { timeout: 30_000 })
  else await expect(seccion).toContainText(/Solo necesito que me digas esto|en su propia cuenta de Sumied/, { timeout: 30_000 })
  await expect(seccion).not.toContainText('No he podido leer')
  await page.screenshot({ path: `docs/conta/capturas/crm/ficha-contabilidad-${info.project.name}.png`, fullPage: true })

  // Ficha 360 de la cinta y los clientes de Hoy: de la empresa a su ficha; sin ficha, se dice.
  const [unida] = await leer<{ company_id: string; party_id: string }>(s,
    `conta_despacho_empresa?select=company_id,party_id&account_id=eq.${CUENTA_A.id}&company_id=not.is.null&party_id=not.is.null&limit=1`)
  if (unida) {
    await page.goto(`/conta/despacho/cliente/${unida.company_id}`)
    await expect(page).toHaveURL(new RegExp(`/conta/crm/clientes/${unida.party_id}`), { timeout: 45_000 })
  } else {
    await page.goto('/conta/despacho/cliente/00000000-0000-4000-8000-00000000dead')
    await expect(page.getByText('Esta empresa no tiene ficha de cliente')).toBeVisible({ timeout: 45_000 })
  }
  expect(errores).toEqual([])
})
