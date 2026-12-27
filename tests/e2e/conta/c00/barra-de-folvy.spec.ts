/// <reference lib="dom" />
// tests/e2e/conta/c00/barra-de-folvy.spec.ts
//
// 27/12 · Lo que probaba c00/marco y no es del menú de antes: «Folvy Conta» sale en la barra de Folvy solo con su interruptor.

import { test, expect } from '@playwright/test'
import { CUENTA_A, CUENTA_B, entrarComo } from '../sesion'

test('cuenta A (con interruptor): «Folvy Conta» sale en la barra de Folvy', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La barra de módulos es la misma lógica en los dos tamaños')
  await entrarComo(page, CUENTA_A.email)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Folvy Conta' })).toBeVisible()
  await page.getByRole('button', { name: 'Folvy Conta' }).click()
  await expect(page).toHaveURL(/\/conta\/ajustes$/)
})

test('cuenta B (sin interruptor): «Folvy Conta» NO sale en la barra de Folvy', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La barra de módulos es la misma lógica en los dos tamaños')
  await entrarComo(page, CUENTA_B.email)
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Menú de usuario' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Folvy Conta' })).toHaveCount(0)
})
