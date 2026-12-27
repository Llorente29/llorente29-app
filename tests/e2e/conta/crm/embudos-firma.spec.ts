// tests/e2e/conta/crm/embudos-firma.spec.ts
//
// EMB7 · Mandar a firmar un documento de la ficha (/conta/crm/embudos), contra staging, como la administradora de la cuenta A: se crea a
// alguien, se sube un PDF, se prepara la firma, se lee el mensaje entero, se abre su enlace como lo vería el cliente y se cierra sin mandarlo.
// Datos inventados (T11). No se manda nada a nadie: el envío y la firma los prueba supabase/staging/sql/20261224_emb7_firma_documento_prueba.sql.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n')

test('mandar a firmar un documento de la ficha: prepararlo y ver lo que le llegaría', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Persona Inventada ${Date.now()}`, aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/embudos?embudo=clientes')
  const nuevo = page.getByRole('button', { name: 'Nuevo embudo' }), poner = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(nuevo.or(poner).first()).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) { await poner.click(); await expect(aviso).toContainText('Tablero puesto') }
  await page.getByRole('button', { name: /^(Nuevo cliente|Añadir a (?!favoritas))/ }).first().click()
  const alta = page.getByRole('dialog')
  await alta.getByRole('textbox', { name: 'Nombre' }).fill(nombre)
  await alta.getByRole('button', { name: /^Crear/ }).click()
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })

  await page.getByRole('tab', { name: /^Documentos/ }).click()
  const documentos = page.getByRole('region', { name: 'Documentos' })
  await documentos.locator('input[type="file"]').setInputFiles({ name: 'Encargo inventado.pdf', mimeType: 'application/pdf', buffer: PDF })
  await expect(aviso).toContainText('Subido «Encargo inventado.pdf».', { timeout: 30_000 })
  await documentos.getByRole('button', { name: 'Mandar a firmar Encargo inventado.pdf' }).click()
  const preparar = page.getByRole('dialog', { name: `Mandar a firmar a ${nombre}` })
  await preparar.getByRole('textbox', { name: 'Qué documento es' }).fill('Hoja inventada')
  await preparar.getByRole('button', { name: 'Ver el mensaje' }).click()
  const llega = page.getByRole('dialog', { name: `Esto le llega a ${nombre}` }), mensaje = llega.getByRole('textbox', { name: 'Mensaje' })
  await expect(mensaje).toHaveValue(/«Hoja inventada»[\s\S]*firmar\.html\?t=[0-9a-f]{64}/, { timeout: 30_000 })

  // Su enlace abre el documento de verdad; sin mandar todavía, no se puede firmar, y lo dice la base.
  const token = /t=([0-9a-f]{64})/.exec(await mensaje.inputValue())![1]
  const cliente = await page.context().newPage()
  cliente.on('pageerror', (e) => errores.push(e.message))
  await cliente.goto(`/firmar.html?t=${token}`)
  const abrir = cliente.getByRole('link', { name: 'Abrir el documento' })
  await expect(abrir).toBeVisible({ timeout: 30_000 })
  await cliente.getByRole('button', { name: 'Firmar', exact: true }).click()
  await expect(cliente.getByRole('alert')).toContainText('Abre el documento antes de firmarlo.')
  // Con un PDF, el navegador sin pantalla puede descargarlo en vez de abrir una pestaña: aquí solo importa que se haya pulsado.
  await abrir.click()
  await cliente.getByLabel('Nombre y apellidos').fill('Persona Inventada')
  await cliente.getByLabel('DNI, NIE o pasaporte').fill('00000000T')
  await cliente.getByRole('checkbox').check()
  await cliente.getByRole('button', { name: 'Firmar', exact: true }).click()
  await expect(cliente.getByRole('alert')).toContainText('Este documento ya no se puede firmar.')
  await cliente.close()

  await expect(llega.getByText('Falta su correo en la ficha.')).toBeVisible({ timeout: 15_000 })
  await page.screenshot({ path: `docs/conta/capturas/crm/embudos-firma-${info.project.name}.png` })
  await llega.getByRole('button', { name: 'Mandar a firmar', exact: true }).click()
  await expect(llega.getByRole('alert')).toContainText('Elige por dónde se manda.')
  await llega.getByRole('button', { name: 'Cerrar sin mandar nada' }).click()
  await expect(documentos.getByText('Mandados a firmar')).toHaveCount(0)

  await page.getByRole('tab', { name: 'Datos' }).click()
  await page.getByRole('button', { name: 'Quitar del tablero' }).click()
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText(`${nombre} se ha quitado del tablero.`)
  expect(errores).toEqual([])
})
