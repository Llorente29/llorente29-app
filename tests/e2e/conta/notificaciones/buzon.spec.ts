// tests/e2e/conta/notificaciones/buzon.spec.ts
//
// NOT1 · El buzón de notificaciones oficiales, contra staging, como la cuenta A, en ordenador y en móvil: se apunta una a mano, se
// abre, se le pone el plazo, se marca contestada y sale en la ficha de su cliente. Todo inventado (T11); al final se borra lo creado.
// Capturas en el artefacto del run (docs/conta/capturas/notificaciones, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo, type Sesion, conCrmContratado } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

async function pedir<T>(s: Sesion, metodo: 'GET' | 'POST' | 'DELETE', ruta: string, cuerpo?: unknown): Promise<T> {
  const r = await fetch(`${STAGING_URL}/rest/v1/${ruta}`, {
    method: metodo,
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' },
    body: cuerpo ? JSON.stringify(cuerpo) : undefined,
  })
  const texto = await r.text()
  expect(r.status, `${ruta}: ${texto.slice(0, 300)}`).toBeLessThan(300)
  return (texto ? JSON.parse(texto) : null) as T
}

test('El buzón: apuntar una, ponerle el plazo, contestarla y verla en la ficha', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const asunto = `Requerimiento inventado ${info.project.name} ${Date.now()}`
  const foto = (n: string) => page.screenshot({ path: `docs/conta/capturas/notificaciones/not1-${n}-${info.project.name}.png` })
  const suyas = `conta_cyn_notificacion?account_id=eq.${CUENTA_A.id}&asunto=eq.${encodeURIComponent(asunto)}`
  try {
    const [cliente] = await pedir<{ name: string; tax_id: string | null }[]>(s, 'GET', `party?select=name,tax_id&id=eq.${CLIENTE}`)
    // La lista de clientes la llena el CRM y en staging no se escribe a mano: solo esa lectura va sembrada. Lo demás es de verdad.
    await page.route(/\/rest\/v1\/conta_crm_cliente_estado\?.*party_id/, (r) => r.fulfill({ json: [{ party_id: CLIENTE, party: { ...cliente, archived_at: null } }] }))

    await page.goto('/conta/despacho/notificaciones')
    await expect(page.getByRole('navigation', { name: 'Apartados de Notificaciones' })).toBeVisible({ timeout: 45_000 })
    await page.getByRole('link', { name: 'Apuntar una carta' }).first().click()
    const nueva = page.getByRole('dialog', { name: 'Apuntar una notificación' })
    // La lista de clientes ofrece «Nombre · NIF»: se escribe tal cual sale en ella.
    const opcion = nueva.locator(`datalist option[value^="${cliente.name}"]`).first()
    await expect(opcion).toBeAttached({ timeout: 30_000 })
    await nueva.getByLabel('Cliente').fill((await opcion.getAttribute('value'))!)
    await nueva.getByLabel('Asunto').fill(asunto)
    await foto('apuntar')
    await nueva.getByRole('button', { name: 'Apuntarla' }).click()
    await expect(page.getByText(`Apuntada en ${cliente.name}`, { exact: false })).toBeVisible({ timeout: 30_000 })

    // Está en la lista, sin abrir y con los días que quedan para abrirla.
    await page.goto('/conta/despacho/notificaciones?ver=pendientes')
    await page.getByLabel('Buscar una notificación').fill(asunto, { timeout: 45_000 })
    await expect(page.getByText('Quedan 10 días')).toBeVisible()
    await expect(page.getByText('Sin abrir', { exact: true })).toBeVisible()
    await foto('buzon')

    // Se abre con su dirección, como desde un aviso, y se le pone el plazo que propone la tabla.
    const [fila] = await pedir<{ id: string }[]>(s, 'GET', `${suyas}&select=id`)
    await page.goto(`/conta/despacho/notificaciones?n=${fila.id}`)
    const panel = page.getByRole('article', { name: cliente.name })
    await expect(panel.getByRole('heading', { name: asunto })).toBeVisible({ timeout: 45_000 })
    await panel.getByRole('button', { name: /^Usar el/ }).click()
    await panel.getByRole('button', { name: 'Guardar el plazo' }).click()
    await expect(page.getByText(/Plazo para contestar: hasta el/)).toBeVisible({ timeout: 30_000 })
    await expect(panel.getByText('Por contestar', { exact: true })).toBeVisible()
    await foto('plazo')

    // En la ficha del cliente, la misma, con enlace al buzón.
    await conCrmContratado(page)
    await page.goto(`/conta/crm/clientes/${CLIENTE}?s=certificados`)
    const ficha = page.getByRole('region', { name: 'Certificados y notificaciones', exact: true })
    await expect(ficha.getByText(asunto)).toBeVisible({ timeout: 45_000 })
    await foto('ficha')

    // Contestada: deja de estar pendiente y pasa a cerradas.
    await page.goto(`/conta/despacho/notificaciones?n=${fila.id}`)
    await panel.getByRole('button', { name: /Presentar$/ }).click({ timeout: 45_000 })
    await expect(panel.getByRole('heading', { name: 'Solo falta presentarla' })).toBeVisible()
    await foto('presentar')
    await panel.getByRole('button', { name: 'Marcar contestada' }).click()
    await expect(panel.getByRole('heading', { name: 'Contestada' })).toBeVisible({ timeout: 30_000 })
    await expect.poll(async () => (await pedir<{ estado: string }[]>(s, 'GET', `${suyas}&select=estado`))[0]?.estado, { timeout: 30_000 }).toBe('contestada')
    await page.goto(`/conta/despacho/notificaciones?ver=cerradas&q=${encodeURIComponent(asunto)}`)
    await expect(page.getByText(asunto)).toBeVisible({ timeout: 45_000 })

    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'el buzón no se sale a lo ancho').toBe(true)
  } finally {
    await pedir(s, 'DELETE', suyas)
  }
  expect(errores).toEqual([])
})
