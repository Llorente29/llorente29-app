// tests/e2e/conta/crm/campos.spec.ts
//
// CRM26 · Campos de la ficha del cliente por sector e importar clientes (módulo 3, PR 5) contra staging, como la cuenta
// A, en ordenador y en móvil. 1) Elegir el sector «Asesoría y gestoría» deja sus campos (se puede pasar dos veces).
// 2) En un cliente fijo de la semilla C03 (Catering Eventos Norte) se cambia «Tipo de cliente» en la sección «Alta y origen» de «Datos» y sale
// guardado. 3) Importar un CSV inventado: la columna se propone sola, la vista previa no guarda nada y la importación
// dice qué ha hecho; la persona es fija por tamaño, así que la primera vez es «nuevo» y después «ya cliente».
// Deja las capturas en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

test('elegir el sector deja sus campos en la ficha', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  await page.goto('/conta/crm/clientes/campos')
  await expect(page.getByRole('heading', { name: 'Campos del contacto', level: 1 })).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: /Asesoría y gestoría/ }).click()
  await expect(page.locator('p.cp-ok')).toContainText('Sector «Asesoría y gestoría» elegido', { timeout: 30_000 })
  const campos = page.getByRole('region', { name: 'Campos' })
  for (const c of ['Correo', 'Teléfono', 'Tipo de cliente', 'Régimen de IVA', 'IBAN']) {
    await expect(campos.locator('.cp-nombre', { hasText: new RegExp(`^${c}$`) })).toBeVisible()
  }
  await page.screenshot({ path: `docs/conta/capturas/crm/campos-ficha-${info.project.name}.png`, fullPage: true })
  expect(errores).toEqual([])
})

test('cambiar un campo propio desde la ficha', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  // Desde el 21/12 la ficha se abre en Actividad y las secciones de Datos están en «Datos y contrato»: se entra por `?s=`, como los avisos.
  await page.goto(`/conta/crm/clientes/${enCarril('c0300000-0000-4000-8000-000000000011')}?s=datos`)
  await expect(page.getByRole('heading', { name: 'Catering Eventos Norte', level: 1 })).toBeVisible({ timeout: 30_000 })
  const panel = page.getByRole('region', { name: 'Alta y origen' })
  await expect(panel).toBeVisible({ timeout: 30_000 })
  // La semilla no trae «Tipo de cliente»: la sección esconde lo vacío tras «＋ n vacíos»; se despliega antes de editar.
  // Las siete secciones salen antes que los datos: se espera a que aparezca el dato o su «＋ n vacíos» y solo entonces se decide.
  const vacios = panel.getByRole('button', { name: /vacíos?$/ })
  const cambiarTipo = panel.getByRole('button', { name: 'Cambiar Tipo de cliente', exact: true })
  await expect(cambiarTipo.or(vacios)).toBeVisible({ timeout: 30_000 })
  if (!(await cambiarTipo.count())) await vacios.click()
  // FD2 · Se cambia PULSANDO el dato; Esc cancela; al elegir en la lista se guarda y el aviso flotante cuenta «antes → después» con «Deshacer».
  await panel.getByRole('button', { name: 'Cambiar Tipo de cliente', exact: true }).click()
  const select = panel.getByLabel('Tipo de cliente', { exact: true })
  await select.press('Escape')
  await expect(select).toHaveCount(0)
  await panel.getByRole('button', { name: 'Cambiar Tipo de cliente', exact: true }).click()
  const nuevo = (await select.inputValue()) === 'sociedad' ? 'Autónomo' : 'Sociedad'
  await select.selectOption({ label: nuevo })
  const aviso = page.getByRole('status').filter({ hasText: 'Guardado: Tipo de cliente' })
  await expect(aviso).toContainText(`→ «${nuevo}»`, { timeout: 30_000 })
  await expect(panel.locator('.fc-dato', { hasText: 'Tipo de cliente' })).toContainText(nuevo)
  await page.screenshot({ path: `docs/conta/capturas/crm/ficha-datos-secciones-${info.project.name}.png`, fullPage: true })
  await aviso.getByRole('button', { name: 'Deshacer' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Deshecho: Tipo de cliente' })).toBeVisible({ timeout: 30_000 })
  expect(errores).toEqual([])
})

test('importar un CSV con vista previa', async ({ page }, info) => {
  test.setTimeout(120_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrarComo(page, CUENTA_A.email)

  await page.goto('/conta/crm/clientes')
  await page.getByRole('button', { name: 'Más', exact: true }).click()
  await page.getByRole('link', { name: 'Importar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Importar contactos', level: 1 })).toBeVisible({ timeout: 30_000 })
  const yo = info.project.name.replace(/[^a-z0-9]/gi, '').toLowerCase()
  const csv = [
    'Razón social,Email,Tipo de cliente,Fecha de alta en el despacho,Columna que sobra',
    `Importada Inventada E2E ${yo},importada.${yo}@ejemplo.invalid,Autónomo,01/02/2024,nada`,
    ',sin.nombre@ejemplo.invalid,Sociedad,,',
  ].join('\n')
  // El mapeo se propone con los campos de la cuenta: se espera a que carguen (el fichero está deshabilitado hasta entonces).
  await expect(page.getByLabel('Fichero para importar')).toBeEnabled({ timeout: 30_000 })
  await page.getByLabel('Fichero para importar').setInputFiles({ name: `clientes-${yo}.csv`, mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') })
  await expect(page.getByLabel('Destino de Razón social')).toHaveValue('@nombre')
  await expect(page.getByLabel('Destino de Email')).toHaveValue('correo')
  await expect(page.getByLabel('Destino de Columna que sobra')).toHaveValue('')

  await page.getByRole('button', { name: /Ver la vista previa de 2 filas/ }).click()
  const previa = page.getByRole('region', { name: 'Vista previa' })
  await expect(previa.getByRole('status')).toContainText('Vista previa de 2 filas', { timeout: 30_000 })
  await expect(previa.locator('li', { hasText: 'Fila 3' })).toContainText('Sin nombre: no se importa.')
  await page.screenshot({ path: `docs/conta/capturas/crm/importar-vista-previa-${info.project.name}.png`, fullPage: true })

  await previa.getByRole('button', { name: /Importar 1 cliente$/ }).click()
  const hecho = page.getByRole('region', { name: 'Resultado' })
  await expect(hecho.getByRole('status')).toContainText(/Importadas 2 filas: (1 cliente dado de alta, 0 completados|0 clientes dados de alta, 1 completado), 1 fila no se importa/, { timeout: 30_000 })
  await expect(hecho.getByRole('link', { name: `Importada Inventada E2E ${yo}` })).toBeVisible()
  await page.screenshot({ path: `docs/conta/capturas/crm/importar-hecho-${info.project.name}.png`, fullPage: true })
  expect(errores).toEqual([])
})
