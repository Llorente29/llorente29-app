// tests/e2e/conta/renta/papeles.spec.ts
//
// REN14 · El enlace del cliente, contra staging: el despacho lo crea en el panel de una renta; el cliente, en otro navegador y sin cuenta, falla la
// clave, entra, contesta, sube un papel de verdad y lo envía; el despacho lo ve, abre el papel, lo pasa a la renta y anula el enlace, que deja de abrir.
// Datos inventados (T11). No se manda nada a nadie: el enlace se lee de la pantalla.
import { test, expect } from '@playwright/test'
import { anonKey, CUENTA_A, entrarComo, pedirSesion, STAGING_URL } from '../sesion'
import { clienteInventado } from './mesa-datos'

test('papeles de la renta: del enlace a la renta', async ({ page, browser }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = [], nombre = `Ana Inventada Papeles ${info.project.name} ${Date.now()}`
  page.on('pageerror', (e) => errores.push(e.message))
  const sesion = await pedirSesion(CUENTA_A.email), cliente = await clienteInventado(sesion, CUENTA_A.id, nombre)
  const cabeceras = { apikey: anonKey(), Authorization: `Bearer ${sesion.access_token}`, 'Content-Type': 'application/json' }
  const nif = await fetch(`${STAGING_URL}/rest/v1/party?id=eq.${cliente}`, { method: 'PATCH', headers: cabeceras, body: JSON.stringify({ tax_id: '00000000T' }) })
  expect(nif.ok).toBe(true)
  const abierta = await fetch(`${STAGING_URL}/rest/v1/rpc/conta_renta_abrir`, { method: 'POST', headers: cabeceras, body: JSON.stringify({ p_cuenta: CUENTA_A.id, p_ejercicio: 2025, p_clientes: [cliente] }) })
  const { abiertas } = await abierta.json() as { abiertas: string[] }

  await entrarComo(page, CUENTA_A.email)
  await page.goto(`/conta/renta/declaraciones?ano=2025&ficha=${abiertas[0]}`)
  const zona = page.getByRole('region', { name: 'Lo que manda el cliente' })
  await zona.getByRole('button', { name: 'Crear su enlace' }).click({ timeout: 45_000 })
  await zona.getByText('Ver el mensaje').click()
  const url = (await zona.locator('.mesa-mensaje').innerText()).match(/http\S+#[0-9a-f]{32}/)![0]

  // El cliente, sin cuenta.
  const suyo = await browser.newContext({ baseURL: info.project.use.baseURL, viewport: { width: 390, height: 844 } }), p = await suyo.newPage()
  p.on('pageerror', (e) => errores.push(e.message))
  await p.goto(url)
  const clave = p.getByLabel('Los cuatro últimos')
  await clave.fill('999X'); await p.getByRole('button', { name: 'Entrar' }).click()
  await expect(p.getByRole('alert')).toContainText('No coincide. Te quedan 4 intentos.')
  await clave.fill('000T'); await p.getByRole('button', { name: 'Entrar' }).click()
  await expect(p.getByRole('heading', { name: 'Tu renta de 2025' })).toBeVisible()
  await p.getByLabel('Tu fecha de nacimiento').fill('1980-05-01')
  await p.getByLabel('Dónde vivías').selectOption('madrid')
  await p.getByRole('radio', { name: 'Es mía' }).check()
  await p.getByRole('radio', { name: 'Sin casar' }).check()
  for (const n of ['Sueldo, pensión o paro', 'Bancos y seguros', 'Casas y locales', 'Ventas', 'Gastos que pueden ahorrarte dinero', 'Ayudas y premios']) {
    await p.locator('section', { has: p.getByRole('heading', { name: n, exact: true }) }).getByRole('radio', { name: n === 'Bancos y seguros' ? 'Sí' : 'No', exact: true }).check()
  }
  const subir = p.getByLabel('Subir documentos: Qué nos hace falta')
  await subir.setInputFiles({ name: 'falso.pdf', mimeType: 'application/pdf', buffer: Buffer.from('<html>no es un pdf</html>') })
  await expect(p.getByRole('alert').filter({ hasText: 'no es un PDF ni una foto' })).toBeVisible({ timeout: 20_000 })
  await subir.setInputFiles({ name: 'banco-inventado.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%inventado\n%%EOF') })
  await expect(p.getByText(/^Subido · /)).toBeVisible({ timeout: 20_000 })
  await p.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(p.getByText('Hemos recibido tus respuestas y 1 documento.')).toBeVisible()

  // El despacho.
  await page.reload()
  await expect(zona.getByText('Sin revisar')).toBeVisible({ timeout: 45_000 })
  const pestana = page.context().waitForEvent('page')
  await zona.getByRole('button', { name: 'Abrir banco-inventado.pdf' }).click()
  await pestana
  await expect(zona.getByText('ya abierto')).toBeVisible({ timeout: 20_000 })
  await zona.getByRole('button', { name: 'Revisar y pasar a la renta' }).click()
  const cuadro = page.getByRole('dialog', { name: `Lo que ha mandado ${nombre}` })
  await expect(cuadro.getByText('Vivía en Madrid')).toBeVisible()
  await cuadro.getByRole('button', { name: 'Apuntarlo y dar por revisado' }).click()
  await expect(page.locator('.tar-tostada')).toContainText('está en su renta y dado por revisado')
  await expect(zona.getByText('Revisado', { exact: true })).toBeVisible()
  await zona.getByRole('button', { name: 'Cambiar o anular el enlace' }).click()
  await zona.getByRole('button', { name: 'Solo anularlo' }).click()
  await expect(zona.getByRole('button', { name: 'Crear su enlace' })).toBeVisible()
  await p.goto('about:blank'); await p.goto(url)
  await expect(p.getByRole('alert')).toContainText('ha caducado')
  await suyo.close()
  expect(errores).toEqual([])
})
