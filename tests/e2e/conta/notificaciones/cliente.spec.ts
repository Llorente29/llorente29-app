// tests/e2e/conta/notificaciones/cliente.spec.ts
//
// FIR1, CAR1 y VER1 contra staging, como la cuenta A, en ordenador y en móvil: se prepara y se revisa la petición de firma de un cliente, se explica
// una notificación en sencillo y se mira un correo falso. Todo inventado (T11); al final se borra lo creado. Ninguna llamada sale a enviar nada.
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

test('Los textos para el cliente: petición de firma, carta en sencillo y ¿es de verdad?', async ({ page }, info) => {
  test.setTimeout(180_000)
  const errores: string[] = [], envios: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  page.on('request', (r) => { if (/\/functions\/v1\/.*(enviar|correo|whatsapp|-wa-|push)/.test(r.url())) envios.push(r.url()) })
  const s = await entrarComo(page, CUENTA_A.email)
  const cabeceras = { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json', Prefer: 'return=representation' }
  const pedir = async <T,>(metodo: string, ruta: string, cuerpo?: unknown): Promise<T> => {
    const r = await fetch(`${STAGING_URL}/rest/v1/${ruta}`, { method: metodo, headers: cabeceras, body: cuerpo ? JSON.stringify(cuerpo) : undefined }), t = await r.text()
    expect(r.status, `${ruta}: ${t.slice(0, 300)}`).toBeLessThan(300)
    return (t ? JSON.parse(t) : null) as T
  }
  const foto = (n: string) => page.screenshot({ path: `docs/conta/capturas/notificaciones/fir1-${n}-${info.project.name}.png` })
  const marca = `${info.project.name}-${Date.now()}`, asunto = `Requerimiento inventado ${marca}`
  const peticion = `conta_cyn_dehu_peticion?account_id=eq.${CUENTA_A.id}&party_id=eq.${CLIENTE}`, nota = `conta_cyn_notificacion?account_id=eq.${CUENTA_A.id}&asunto=eq.${encodeURIComponent(asunto)}`
  const duda = `conta_cyn_sospecha?account_id=eq.${CUENTA_A.id}&texto=ilike.*${marca}*`
  const [cliente] = await pedir<{ name: string; tax_id: string | null }[]>('GET', `party?select=name,tax_id&id=eq.${CLIENTE}`)
  await pedir('DELETE', peticion)
  await pedir('POST', 'rpc/conta_cyn_dehu_marcar', { p_cuenta: CUENTA_A.id, p_clientes: [CLIENTE], p_estado: 'sin_pedir', p_fecha: null })
  await pedir('POST', 'rpc/conta_cyn_dehu_receptor_guardar', { p_cuenta: CUENTA_A.id, p_nombre: 'Despacho Inventado SL', p_nif: 'B00000000', p_contacto: 'Ana Inventada' })
  try {
    // La lista de clientes la llenan la gestoría y el CRM, y en staging no se escribe a mano: solo esas lecturas van sembradas.
    await page.route('**/rest/v1/rpc/conta_cyn_dehu_lista*', (r) => r.fulfill({ json: [{ party_id: CLIENTE, cliente: cliente.name, nif: 'B00000000', estado: 'sin_pedir', pedida_el: null, firmada_el: null, retirada_el: null, correcta_at: null, fallo: null, certificado_hasta: null }] }))
    await page.route(/\/rest\/v1\/conta_crm_cliente_estado\?.*party_id/, (r) => r.fulfill({ json: [{ party_id: CLIENTE, party: { ...cliente, archived_at: null } }] }))
    await page.route('**/functions/v1/conta-dehu', (r) => r.fulfill({ json: { lista: false }, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } }))

    // FIR1 · Preparar y dar por buena.
    await page.goto('/conta/despacho/certificados')
    await page.getByRole('tab', { name: 'DEHú' }).click({ timeout: 45_000 })
    const firmas = page.getByRole('region', { name: 'Peticiones de firma' })
    await firmas.getByRole('button', { name: 'Preparar las de 1 cliente' }).click({ timeout: 30_000 })
    await firmas.getByRole('button', { name: 'Revisar 1' }).click({ timeout: 30_000 })
    const revisar = page.getByRole('dialog', { name: cliente.name })
    await expect(revisar.getByLabel('Petición')).toHaveValue(/Despacho Inventado SL \(NIF B00000000\)/)
    await foto('peticion')
    await revisar.getByRole('button', { name: 'Dar por buena' }).click()
    await expect(firmas.getByText('Petición revisada. No se ha enviado', { exact: false })).toBeVisible({ timeout: 30_000 })
    await expect(firmas.getByRole('button', { name: 'Descargar las revisadas' })).toBeVisible()
    expect(await pedir('GET', `${peticion}&select=quien,revisada_por`)).toMatchObject([{ quien: 'cliente', revisada_por: expect.any(String) }])
    await foto('firmas')

    // CAR1 · La carta en sencillo, dentro de la notificación.
    const { id } = await pedir<{ id: string }>('POST', 'rpc/conta_cyn_apuntar', { p_cuenta: CUENTA_A.id, p_datos: { party_id: CLIENTE, organismo: 'Agencia inventada', via: 'dehu', tipo: 'requerimiento', asunto, referencia: marca, puesta_el: new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' }), responsable_id: '' } })
    await page.goto(`/conta/despacho/notificaciones?n=${id}`)
    await page.getByRole('button', { name: 'Contárselo al cliente' }).click({ timeout: 45_000 })
    const carta = page.getByRole('region', { name: 'Explicada al cliente' })
    await carta.getByRole('button', { name: 'Preparar la carta' }).click({ timeout: 45_000 })
    await expect(carta.getByLabel('Carta para el cliente')).toHaveValue(/Es un requerimiento/)
    await foto('carta')
    await carta.getByRole('button', { name: 'Dar por buena' }).click()
    await expect(carta.getByText('Revisada', { exact: true })).toBeVisible({ timeout: 30_000 })

    // VER1 · Un correo que imita a la DEHú.
    await page.goto('/conta/despacho/notificaciones')
    await page.getByRole('link', { name: '¿Es de verdad?' }).click()
    const verdad = page.getByRole('dialog', { name: '¿Es de verdad?' })
    const opcion = verdad.locator(`datalist option[value^="${cliente.name}"]`).first()
    await expect(opcion).toBeAttached({ timeout: 30_000 })
    await verdad.getByLabel('Cliente').fill((await opcion.getAttribute('value'))!)
    await verdad.getByLabel('Quién lo envía').fill('DEHú <aviso@correo-gob.es>')
    await verdad.getByLabel('Qué dice').fill(`Aviso inventado ${marca}: entre antes de 24 horas.`)
    await verdad.getByRole('button', { name: 'Mirar si es de verdad' }).click()
    await expect(verdad.getByText('Tiene señales de ser falsa')).toBeVisible({ timeout: 30_000 })
    await verdad.getByRole('button', { name: 'Es falsa' }).click()
    await expect(verdad.getByRole('button', { name: 'Copiar la respuesta' })).toBeVisible({ timeout: 30_000 })
    await foto('es-de-verdad')
    expect(await pedir('GET', `${duda}&select=propuesta,decision`)).toEqual([{ propuesta: 'falsa', decision: 'falsa' }])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
  } finally {
    await pedir('DELETE', duda); await pedir('DELETE', nota); await pedir('DELETE', peticion)
  }
  expect(envios, 'no se envía nada').toEqual([])
  expect(errores).toEqual([])
})
