// tests/e2e/conta/crm/fichaPersonalizar.spec.ts
//
// FD16 · «Personalizar la ficha» (cajón) contra staging, como la cuenta A (administradora), en ordenador y en móvil. En el cliente
// fijo de la semilla C03 (Catering Eventos Norte), puesto como «sociedad» (datos inventados, T11): se abre el cajón, se apaga
// «Documentos», se pliega «Personas y empresas», se sube «Trámites» y se guarda (la confirmación dice qué quedó). La ficha dice
// que hay 1 oculta y la deja mostrar (regla 7); la elección sobrevive a recargar; otro tipo de cliente no la ve; «Volver a lo
// de serie» la quita. Al final se deja todo como estaba (disposición de «sociedad» vacía y tipo del cliente restaurado).
// Capturas en el artefacto del run (docs/conta/capturas/crm, sin commitear).
import { test, expect } from '@playwright/test'
import { CUENTA_A, STAGING_URL, anonKey, enCarril, entrarComo, type Sesion } from '../sesion'

const CLIENTE = enCarril('c0300000-0000-4000-8000-000000000011')

async function rpc(s: Sesion, nombre: string, args: Record<string, unknown>) {
  const r = await fetch(`${STAGING_URL}/rest/v1/rpc/${nombre}`, {
    method: 'POST',
    headers: { apikey: anonKey(), Authorization: `Bearer ${s.access_token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  })
  const texto = await r.text()
  return { status: r.status, cuerpo: (texto ? JSON.parse(texto) : null) as unknown }
}

test('Personalizar la ficha: el despacho elige por tipo, la ficha dice lo oculto y todo se puede volver a mostrar', async ({ page }, info) => {
  test.setTimeout(240_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const s = await entrarComo(page, CUENTA_A.email)
  const previo = await rpc(s, 'conta_crm_ficha_datos', { p_cuenta: CUENTA_A.id, p_party: CLIENTE })
  expect(previo.status, JSON.stringify(previo.cuerpo)).toBeLessThan(300)
  const tipoPrevio = ((previo.cuerpo as { datos?: Record<string, unknown> }).datos ?? {}).tipo_cliente ?? null
  const ponerTipo = async (t: unknown) => {
    const r = await rpc(s, 'conta_crm_cliente_dato_guardar', { p_cuenta: CUENTA_A.id, p_party: CLIENTE, p_clave: 'tipo_cliente', p_valor: t })
    expect(r.status, JSON.stringify(r.cuerpo)).toBeLessThan(300)
  }
  try {
    await rpc(s, 'conta_crm_ficha_disposicion_guardar', { p_cuenta: CUENTA_A.id, p_tipo: 'sociedad', p_filas: [] })
    await ponerTipo('sociedad')

    // La ficha de serie: Documentos sale y no hay franja de ocultas.
    await page.goto(`/conta/crm/clientes/${CLIENTE}`)
    await expect(page.getByRole('region', { name: 'Documentos', exact: true })).toBeVisible({ timeout: 45_000 })
    await expect(page.locator('[data-prueba="franja-ocultas"]')).toHaveCount(0)

    // El cajón: empieza en el tipo de este cliente.
    await page.getByRole('button', { name: 'Personalizar', exact: true }).first().click()
    const cajon = page.getByRole('dialog', { name: 'Personalizar la ficha' })
    await expect(cajon).toBeVisible()
    await expect(cajon.getByRole('radio', { name: /Sociedad · este cliente/ })).toHaveAttribute('aria-checked', 'true')
    // Datos y Actividad son fijas: no se pueden apagar.
    await expect(cajon.getByRole('checkbox', { name: 'Mostrar Datos' })).toBeDisabled()
    await expect(cajon.getByRole('checkbox', { name: 'Mostrar Actividad' })).toBeDisabled()
    await page.screenshot({ path: `docs/conta/capturas/crm/fd16-cajon-${info.project.name}.png` })

    await cajon.getByRole('checkbox', { name: 'Mostrar Documentos' }).uncheck()
    await cajon.getByRole('checkbox', { name: 'Plegar Personas y empresas al abrir' }).check()
    await cajon.getByRole('button', { name: 'Subir Trámites' }).click()
    await cajon.getByRole('button', { name: /^Guardar para sociedad/ }).click()
    // Regla 8: la confirmación dice qué quedó.
    await expect(cajon.getByRole('status').filter({ hasText: 'Guardado para sociedad' })).toContainText(/\d+ secciones a la vista, 1 oculta, 1 plegada\./, { timeout: 30_000 })
    await cajon.getByRole('button', { name: 'Cerrar el cajón' }).click()
    await expect(cajon).toHaveCount(0)

    // La ficha: Documentos no sale, la franja lo dice y lo deja mostrar (regla 7); Personas viene plegada.
    const franja = page.locator('[data-prueba="franja-ocultas"]')
    await expect(franja).toContainText('1 sección oculta por tu despacho en los clientes de tipo sociedad: Documentos', { timeout: 30_000 })
    await expect(page.getByRole('region', { name: 'Documentos', exact: true })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Personas y empresas', exact: true }).getByRole('button', { name: /Plegada · pulsa para desplegar/ })).toBeVisible()
    await page.screenshot({ path: `docs/conta/capturas/crm/fd16-ficha-${info.project.name}.png` })
    await franja.getByRole('button', { name: 'Mostrarlas' }).click()
    await expect(page.getByRole('region', { name: 'Documentos', exact: true })).toBeVisible()
    await expect(franja).toHaveCount(0)

    // Sobrevive a recargar; la persona puede desplegar lo suyo y se acuerda.
    await page.reload()
    await expect(page.locator('[data-prueba="franja-ocultas"]')).toContainText('Documentos', { timeout: 45_000 })
    const personas = page.getByRole('region', { name: 'Personas y empresas', exact: true })
    await personas.getByRole('button', { name: /Plegada · pulsa para desplegar/ }).click()
    await expect(personas.getByRole('button', { name: /Plegada · pulsa para desplegar/ })).toHaveCount(0)
    await page.reload()
    await expect(page.locator('[data-prueba="franja-ocultas"]')).toBeVisible({ timeout: 45_000 })
    await expect(page.getByRole('region', { name: 'Personas y empresas', exact: true }).getByRole('button', { name: /Plegada · pulsa para desplegar/ })).toHaveCount(0)

    // Otro tipo de cliente no ve lo de «sociedad».
    await ponerTipo('autonomo')
    await page.reload()
    await expect(page.getByRole('region', { name: 'Documentos', exact: true })).toBeVisible({ timeout: 45_000 })
    await expect(page.locator('[data-prueba="franja-ocultas"]')).toHaveCount(0)

    // «Volver a lo de serie» para sociedad: confirma con contenido.
    await ponerTipo('sociedad')
    await page.reload()
    await page.locator('[data-prueba="franja-ocultas"]').getByRole('button', { name: 'Personalizar' }).click()
    const otra = page.getByRole('dialog', { name: 'Personalizar la ficha' })
    await otra.getByRole('button', { name: 'Volver a lo de serie' }).click()
    await expect(otra.getByRole('status').filter({ hasText: 'Vuelto a lo de' })).toContainText('secciones', { timeout: 30_000 })
    await otra.getByRole('button', { name: 'Cerrar el cajón' }).click()
    await expect(page.locator('[data-prueba="franja-ocultas"]')).toHaveCount(0, { timeout: 30_000 })
    await expect(page.getByRole('region', { name: 'Documentos', exact: true })).toBeVisible()

    const desborda = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (desborda) test.info().annotations.push({ type: 'aviso', description: 'La ficha se sale en horizontal a este ancho (§5, móvil).' })
  } finally {
    await rpc(s, 'conta_crm_ficha_disposicion_guardar', { p_cuenta: CUENTA_A.id, p_tipo: 'sociedad', p_filas: [] })
    await ponerTipo(tipoPrevio)
  }
  expect(errores).toEqual([])
})
