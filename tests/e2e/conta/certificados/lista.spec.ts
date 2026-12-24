// tests/e2e/conta/certificados/lista.spec.ts
//
// NOT4 · Traer la lista de certificados, contra staging, como la cuenta A, en ordenador y en móvil: se baja el programa, se sube la lista,
// se casa por NIF, se apunta de verdad y la segunda vez no repite nada. Todo inventado (T11); al final se borra lo creado.
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

test('La lista de certificados: se casa, se apunta y no se repite', async ({ page }, info) => {
  test.setTimeout(150_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const titular = `PERSONA INVENTADA ${info.project.name} ${Date.now()}`.toUpperCase()
  // Un NIF de representante distinto en cada pasada: ordenador y móvil escriben en la misma cuenta.
  const quien = `X${String(Date.now()).slice(-7)}Z`
  const lista = Buffer.from(`\uFEFFtitular;nif;representante;nif_representante;tipo;emisor;emitido;caduca;donde\r\n"SOCIEDAD INVENTADA";"B00000000";"${titular}";"${quien}";"representante";"FNMT-RCM";"2026-01-10";"2039-10-20";"windows"\r\n"NADIE INVENTADO";"A00000000";"";"";"sello";"FNMT-RCM";"2026-01-10";"2039-10-20";"windows"\r\n`)
  const subir = () => page.getByLabel('La lista (lista-certificados.csv)').setInputFiles({ name: 'lista-certificados.csv', mimeType: 'text/csv', buffer: lista })
  try {
    // La lista de clientes la llena el CRM y en staging no se escribe a mano: solo esa lectura va sembrada. Lo demás es de verdad.
    await page.route(/\/rest\/v1\/conta_crm_cliente_estado\?.*party_id/, (r) => r.fulfill({ json: [{ party_id: CLIENTE, party: { name: 'Sociedad Inventada', tax_id: 'B-00000000', archived_at: null } }] }))
    await page.goto('/conta/despacho/certificados')
    await page.getByRole('tab', { name: 'Traer la lista' }).click({ timeout: 45_000 })
    const [programa] = await Promise.all([page.waitForEvent('download'), page.getByRole('link', { name: 'Baja el programa' }).click()])
    expect(programa.suggestedFilename()).toBe('lista-certificados.ps1')

    await subir()
    await expect(page.getByText('2 certificados en la lista: Sin cliente en Sumied, 1 · Se apunta, 1.')).toBeVisible({ timeout: 30_000 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no se sale a lo ancho').toBe(true)
    await page.screenshot({ path: `docs/conta/capturas/certificados/not4-lista-${info.project.name}.png` })
    await page.getByRole('button', { name: 'Apuntar 1 certificado', exact: true }).click()
    await expect(page.getByText('1 certificado apuntado. Sumied avisará antes de que caduquen.')).toBeVisible({ timeout: 30_000 })

    await subir()
    await expect(page.getByRole('button', { name: 'Nada nuevo que apuntar' })).toBeVisible({ timeout: 30_000 })
    expect(errores).toEqual([])
  } finally {
    const r = await fetch(`${STAGING_URL}/rest/v1/conta_cyn_certificado?account_id=eq.${CUENTA_A.id}&titular_nif=eq.${quien}`, { method: 'DELETE', headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, Prefer: 'return=representation' } })
    expect(await r.json(), 'lo creado se borra').toHaveLength(1)
  }
})
