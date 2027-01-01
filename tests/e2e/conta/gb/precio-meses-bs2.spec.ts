// tests/e2e/conta/gb/precio-meses-bs2.spec.ts
//
// BS2 · Poner un precio especial «un mes» o «unos meses» desde la pestaña de Bitrix24, en la ficha de prueba (1495). Lo que contesta
// conta-bitrix-pestana se simula; la escritura la prueban supabase/staging/sql/20270101_s0b9pl_bs2_cambiar_desde_bitrix_prueba.sql
// y la guarda del servidor, las unitarias. Clientes, nombres e importes inventados (T11). Sin capturas: van al final del paso.

import { test, expect, type Page } from '@playwright/test'
import { conNiveles } from './respuesta'

const bs1 = { filas: { notas: [], dias: [], ajustes: [], meses: [], pausadas: [], sueltos: [], fuera: [], otraVia: [], deOtras: [], cargos: [], conexion: [], subs: [] }, casilla: { texto: '585,60' }, cambios: [] }

async function simular(page: Page, conBs1: boolean) {
  const hechos: Record<string, unknown>[] = []
  await page.route(/\/functions\/v1\/conta-bitrix-pestana(\?|$)/, (r) => {
    const cuerpo = r.request().postDataJSON() as Record<string, unknown>
    if (cuerpo.paso === 'hacer') {
      hechos.push(cuerpo)
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ estado: 'ok', frase: 'Gestoría para Cliente Prueba, S.L., de febrero a abril de 2027: 135,00 € en vez de 150,00 € al mes.', bitrix: { hecho: 'nada', texto: 'Bitrix24 no se ha tocado: ya lo tiene.' }, pestana: { ...conNiveles(), ...(conBs1 ? { bs1 } : {}) } }) })
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ...conNiveles(), ...(conBs1 ? { bs1 } : {}) }) })
  })
  await page.route('https://api.bitrix24.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.BX24 = { init: (f) => f() };' }))
  return hechos
}

test('en la ficha de prueba: unos meses, con su motivo; se manda «desde», «hasta» y la duración', async ({ page }) => {
  test.setTimeout(60_000)
  const hechos = await simular(page, true)
  await page.goto('/bitrix-pestana.html#a=tokendeprueba0000000000&p=crm.asesoriaqbo.es&t=empresa&id=1495')
  const pestana = page.locator('#pestana')
  await pestana.getByRole('tab', { name: /^Cuotas y cobros/ }).click({ timeout: 30_000 })
  await pestana.locator('.fila', { hasText: 'Gestoría mensual · Premium' }).getByRole('button', { name: 'Cambiar' }).click()
  const form = pestana.getByRole('form', { name: 'Cambiar un servicio' })
  await form.getByLabel('Precio especial para este cliente').check()
  await form.locator('select[name="duracion"]').selectOption('meses')
  await form.locator('select[name="desde-meses"]').selectOption({ index: 1 })
  await form.locator('select[name="cuantos"]').selectOption('3')
  await form.getByLabel('Precio al mes').fill('135')
  await expect(form.getByRole('button', { name: 'Guardar el cambio' })).toBeDisabled()
  await form.getByLabel('Por qué (lo verá tu equipo)').fill('Tres meses de cortesía')
  await expect(form.locator('[data-prueba="previsto"]')).toContainText('de ')
  await expect(form.locator('[data-prueba="previsto"]')).toContainText('Precio especial: 135,00 € al mes, de ')
  await form.getByRole('button', { name: 'Guardar el cambio' }).click()
  await expect(pestana.locator('[data-prueba="hecho"]')).toContainText('de febrero a abril de 2027')
  const d = hechos[0].datos as Record<string, string | number>
  expect(hechos[0]).toMatchObject({ accion: 'tarifa', datos: { linea: 'l1', precio: 135, motivo: 'Tres meses de cortesía', duracion: 'meses' } })
  expect(d.desde).toMatch(/^\d{4}-\d{2}-01$/)
  // Tres meses seguidos: el último es el primero + 2.
  const [a, m] = String(d.desde).split('-').map(Number)
  const fin = new Date(Date.UTC(a, m - 1 + 2, 1)).toISOString().slice(0, 10)
  expect(d.hasta).toBe(fin)
})

test('un solo mes: «hasta» es el mismo mes, y en otra ficha no se ofrece', async ({ page }) => {
  test.setTimeout(60_000)
  const hechos = await simular(page, true)
  await page.goto('/bitrix-pestana.html#a=tokendeprueba0000000000&p=crm.asesoriaqbo.es&t=empresa&id=1495')
  const pestana = page.locator('#pestana')
  await pestana.getByRole('tab', { name: /^Cuotas y cobros/ }).click({ timeout: 30_000 })
  await pestana.locator('.fila', { hasText: 'Gestoría mensual · Premium' }).getByRole('button', { name: 'Cambiar' }).click()
  const form = pestana.getByRole('form', { name: 'Cambiar un servicio' })
  await form.getByLabel('Precio especial para este cliente').check()
  await form.locator('select[name="duracion"]').selectOption('mes')
  await expect(form.locator('select[name="cuantos"]')).toBeHidden()
  await expect(form.locator('select[name="desde-meses"]')).toBeVisible()
  await form.getByLabel('Precio al mes').fill('80')
  await form.getByLabel('Por qué (lo verá tu equipo)').fill('Un mes flojo')
  await form.getByRole('button', { name: 'Guardar el cambio' }).click()
  await expect(pestana.locator('[data-prueba="hecho"]')).toBeVisible()
  const d = hechos[0].datos as Record<string, string>
  expect(d.duracion).toBe('mes')
  expect(d.hasta).toBe(d.desde)
})

test('fuera de la ficha de prueba solo se ofrece «siempre»', async ({ page }) => {
  test.setTimeout(60_000)
  await simular(page, false)
  await page.goto('/bitrix-pestana.html#a=tokendeprueba0000000000&p=crm.asesoriaqbo.es&t=empresa&id=99001')
  const pestana = page.locator('#pestana')
  await pestana.getByRole('tab', { name: /^Cuotas y cobros/ }).click({ timeout: 30_000 })
  await pestana.locator('.fila', { hasText: 'Gestoría mensual · Premium' }).getByRole('button', { name: 'Cambiar' }).click()
  const form = pestana.getByRole('form', { name: 'Cambiar un servicio' })
  await expect(form.locator('select[name="duracion"]').locator('option')).toHaveText(['Siempre, desde el mes que viene'])
})
