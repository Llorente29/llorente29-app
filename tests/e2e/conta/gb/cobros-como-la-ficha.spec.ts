// tests/e2e/conta/gb/cobros-como-la-ficha.spec.ts
//
// BS1 · La pestaña de Bitrix24 en la ficha de prueba: el próximo cobro como en la ficha de Sumied, la cuota en los tres
// programas y los cambios. Solo mirar. Lo que contesta el servidor se simula (la lectura la prueban las unitarias de
// tests/unit/modules/conta/bs1). Clientes, nombres e importes inventados (T11).

import { test, expect } from '@playwright/test'
import { Q, respuesta } from './respuesta'

const bs1 = {
  filas: {
    notas: [], dias: [], ajustes: [], meses: [], pausadas: [], sueltos: [], fuera: [], otraVia: [], deOtras: [], cargos: [],
    conexion: [{ company_id: Q, cobro_real: false }],
    subs: [{ company_id: Q, gc_id: 'S1', gc_cliente_id: 'CU-1', nombre: 'GESTORIA', importe: 496.10, intervalo: 'monthly', cada: 1, estado: 'active', inicio: '2020-01-01', proximo_cobro_fecha: '2099-12-04' }],
  },
  casilla: { texto: '506,10' },
  cambios: [{ cuando: '2026-11-18T10:00:00Z', quien: 'Persona Prueba', que: 'Precio de un servicio', donde: 'Sumied', aprobado: false }],
}

test('en la ficha de prueba: el próximo cobro de GoCardless, la cuota en cada programa y los cambios', async ({ page }) => {
  await page.route(/\/functions\/v1\/conta-bitrix-pestana(\?|$)/, (r) => r.fulfill({ status: 200, contentType: 'application/json',
    body: JSON.stringify(r.request().postDataJSON().paso === 'leer' ? respuesta({ bs1, solo_lectura: true }) : { estado: 'error' }) }))
  await page.route('https://api.bitrix24.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: 'window.BX24 = { init: (f) => f() };' }))
  await page.goto('/bitrix-pestana.html#a=tokendeprueba0000000000&p=crm.asesoriaqbo.es&t=empresa&id=1495')
  const pestana = page.locator('#pestana')
  await pestana.getByRole('tab', { name: /Cuotas y cobros/ }).click({ timeout: 30_000 })

  const proximo = pestana.locator('[data-prueba="proximo-cobro"]')
  await expect(proximo).toContainText('Próximo cobro: 4 de diciembre')
  await expect(proximo.locator('.total')).toHaveText('496,10 €')
  await expect(proximo).toContainText('Lo cobra GoCardless')

  const programas = pestana.locator('[data-prueba="programas"]')
  await expect(programas).toContainText('La cuota de cada mes: 496,10 €')
  await expect(programas).toContainText('Manda GoCardless')
  await expect(programas).toContainText('10,00 € más que lo que se cobra')
  await expect(pestana.locator('[data-prueba="cambios"]')).toContainText('Persona Prueba, en Sumied, el 18 de noviembre')
  await expect(pestana.locator('[data-prueba="cambios"]')).toContainText('Sin aprobar')
  await page.screenshot({ path: `test-results/bs1-${(page.viewportSize()?.width ?? 1440) < 768 ? 'movil' : 'ordenador'}.png`, fullPage: true })
})
