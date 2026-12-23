// tests/e2e/conta/crm/embudos-presupuesto.spec.ts
//
// EMB5 · El presupuesto desde la ficha (/conta/crm/embudos), contra staging, como la administradora de la cuenta A: se crea a
// alguien, se prepara su presupuesto, sin importe no sigue, se lee el mensaje entero con cómo pagarlo y se cierra sin mandarlo.
// Datos inventados (T11). No se manda nada a nadie: el envío lo prueba supabase/staging/sql/20261224_emb5_presupuesto_prueba.sql.
import { test, expect } from '@playwright/test'
import { CUENTA_A, entrarComo } from '../sesion'

test('el presupuesto de una ficha: prepararlo y ver lo que le llegaría', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)
  const nombre = `Persona Inventada ${Date.now()}`, aviso = page.locator('.tar-tostada')

  await page.goto('/conta/crm/embudos?embudo=clientes')
  const nuevo = page.getByRole('button', { name: 'Nuevo embudo' }), poner = page.getByRole('button', { name: 'Poner el tablero de Sumied' })
  await expect(nuevo.or(poner).first()).toBeVisible({ timeout: 30_000 })
  if (await poner.isVisible()) { await poner.click(); await expect(aviso).toContainText('Tablero puesto') }
  await page.getByRole('button', { name: /^(Nuevo cliente|Añadir a )/ }).first().click()
  const alta = page.getByRole('dialog')
  await alta.getByRole('textbox', { name: 'Nombre' }).fill(nombre)
  await alta.getByRole('button', { name: /^Crear/ }).click()
  await expect(page.getByRole('heading', { name: nombre, level: 1 })).toBeVisible({ timeout: 30_000 })

  await page.getByRole('button', { name: 'Presupuesto', exact: true }).click()
  const preparar = page.getByRole('dialog', { name: `Presupuesto para ${nombre}` })
  await preparar.getByRole('textbox', { name: 'Qué se presupuesta' }).fill('Renta inventada')
  await expect(preparar.getByRole('group', { name: 'Cómo lo paga' })).toBeVisible({ timeout: 20_000 })
  await preparar.getByRole('button', { name: 'Ver el mensaje' }).click()
  await expect(preparar.getByRole('alert')).toContainText('Escribe el importe')
  await preparar.getByRole('textbox', { name: 'Importe en euros, IVA incluido' }).fill('48,40')
  await preparar.getByRole('button', { name: 'Ver el mensaje' }).click()
  const llega = page.getByRole('dialog', { name: `Esto le llega a ${nombre}` })
  await expect(llega.getByRole('textbox', { name: 'Mensaje' })).toHaveValue(/Renta inventada: 48,40 €, IVA incluido[\s\S]*(pagar\.html\?t=[0-9a-f]{64}|Concepto: P-[A-Z2-9]{6})/)
  // Sin correo ni WhatsApp no hay por dónde mandarlo, y lo dice.
  await expect(llega.getByText('Falta su correo en la ficha.')).toBeVisible({ timeout: 15_000 })
  await page.screenshot({ path: `docs/conta/capturas/crm/embudos-presupuesto-${info.project.name}.png` })
  await llega.getByRole('button', { name: /^Mandar presupuesto/ }).click()
  await expect(llega.getByRole('alert')).toContainText('Elige por dónde se manda.')
  await llega.getByRole('button', { name: 'Cerrar sin mandar nada' }).click()
  await expect(page.getByRole('region', { name: 'Presupuestos' })).toHaveCount(0)

  await page.getByRole('button', { name: 'Quitar del tablero' }).click()
  await page.getByRole('button', { name: 'Sí, quitarlo' }).click()
  await expect(aviso).toContainText(`${nombre} se ha quitado del tablero.`)
  expect(errores).toEqual([])
})
