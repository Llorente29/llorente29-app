// tests/e2e/conta/renta/visto.spec.ts
//
// REN16 y REN17 · El visto bueno del cliente, contra staging: el despacho le enseña el resultado y el precio, el cliente pregunta y aprueba en su enlace, y el
// despacho lo ve. Y los recordatorios, que están apagados y aquí no se encienden. Datos inventados (T11). No cobra ni manda nada a nadie.
import { expect, test } from '@playwright/test'
import { anonKey, CUENTA_A, entrarComo, pedirSesion, STAGING_URL } from '../sesion'
import { clienteInventado } from './mesa-datos'

test('visto bueno de la renta: se la enseñas, pregunta y la aprueba', async ({ page, browser }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = [], nombre = `Ana Inventada Visto ${info.project.name} ${Date.now()}`
  page.on('pageerror', (e) => errores.push(e.message))
  const sesion = await pedirSesion(CUENTA_A.email), cliente = await clienteInventado(sesion, CUENTA_A.id, nombre)
  const cabeceras = { apikey: anonKey(), Authorization: `Bearer ${sesion.access_token}`, 'Content-Type': 'application/json' }
  const nif = await fetch(`${STAGING_URL}/rest/v1/party?id=eq.${cliente}`, { method: 'PATCH', headers: cabeceras, body: JSON.stringify({ tax_id: '00000000T' }) })
  expect(nif.ok).toBe(true)
  const abierta = await fetch(`${STAGING_URL}/rest/v1/rpc/conta_renta_abrir`, { method: 'POST', headers: cabeceras, body: JSON.stringify({ p_cuenta: CUENTA_A.id, p_ejercicio: 2026, p_clientes: [cliente] }) })
  const { abiertas } = await abierta.json() as { abiertas: string[] }

  await entrarComo(page, CUENTA_A.email)
  await page.goto(`/conta/renta/declaraciones?ano=2026&ficha=${abiertas[0]}`)
  const zona = page.getByRole('region', { name: 'Su visto bueno', exact: true })
  await zona.getByRole('button', { name: 'Enseñársela' }).click({ timeout: 45_000 })
  await zona.getByLabel('Le sale').selectOption('devolver')
  await zona.getByLabel('Importe, en euros').fill('312,40')
  await zona.getByLabel('Una nota para el cliente').fill('Nota inventada')
  await zona.getByRole('button', { name: 'Ponerla en su enlace' }).click()
  await expect(zona.getByText('Aún no la ha abierto')).toBeVisible({ timeout: 20_000 })
  await zona.getByText('Ver el mensaje').click()
  const url = (await zona.locator('.mesa-mensaje').innerText()).match(/http\S+#[0-9a-f]{32}/)![0]

  const suyo = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width: 390, height: 844 } }), p = await suyo.newPage()
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(url)
  await p.getByLabel('Los cuatro últimos').fill('000T'); await p.getByRole('button', { name: 'Entrar' }).click()
  await expect(p.getByRole('heading', { name: 'Tu renta de 2026 está lista' })).toBeVisible({ timeout: 20_000 })
  await expect(p.getByText('312,40 €')).toBeVisible()
  await p.getByLabel('¿Tienes alguna duda antes?').fill('Duda inventada'); await p.getByRole('button', { name: 'Enviar mi duda' }).click()
  await expect(p.getByText('Hemos recibido tu duda')).toBeVisible({ timeout: 20_000 })
  await page.reload()
  await expect(zona.getByText('Duda inventada')).toBeVisible({ timeout: 45_000 })
  await p.getByRole('button', { name: 'Apruebo mi renta y el precio' }).click()
  await expect(p.getByText(/^Aprobada el /)).toBeVisible({ timeout: 20_000 })
  await suyo.close()

  await page.reload()
  await expect(zona.getByText('Aprobada', { exact: true })).toBeVisible({ timeout: 45_000 })
  await expect(page.getByRole('region', { name: 'Precio', exact: true }).getByText('Aprobado por el cliente el')).toBeVisible()

  await page.goto('/conta/renta/recordatorios')
  await expect(page.getByText('No sale ningún correo a ningún cliente.')).toBeVisible({ timeout: 45_000 })
  expect(errores).toEqual([])
})
