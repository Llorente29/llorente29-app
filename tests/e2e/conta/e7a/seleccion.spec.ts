// tests/e2e/conta/e7a/seleccion.spec.ts
//
// E7a · «Selección de empresa» y Despacho › Empresas (maqueta E7, estados 1, 1b, 2 y 3; decisión de Julio del 08/12).
//   1. De verdad, con la cuenta del núcleo (sin despacho: lleva solo su contabilidad, dos empresas): Ctrl E abre la
//      ventana; «Todas tus empresas»; buscar resalta y cuenta; ↓ e Intro abren la otra; vuelve a salir en «Últimas que
//      has abierto»; la estrella la fija arriba (y se suelta al acabar); Esc cierra; el botón de las dos flechas, también.
//   2. Un despacho (la lista, inventada, por la red: la de staging no tiene despacho con núcleo): el estado 1 con sus
//      fijadas, últimas y todas, el contador, «gar» (estado 1b) y Despacho › Empresas con su ficha y el responsable
//      (guardar se simula). Las capturas a 1366 y 1920, al lado de la maqueta en el PR.
//   3. En el móvil (el marco de hoy): el botón de la empresa abre la lista en tarjetas y se cambia tocando.

import { test, expect, type Page, type Route } from '@playwright/test'
import fs from 'node:fs'
import { entrarComo } from '../sesion'
import { EMPRESA, GESTORIA, NUCLEO } from '../k02/comun'
import { abrirSeleccion, elegirEmpresa, empresaAbierta, ventanaSeleccion, elMarco, conNombre } from '../empresa'
import { irPorElMenu } from '../menuNuevo'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })
const DIR = 'docs/conta/capturas/e7a'
const json = (r: Route, cuerpo: unknown) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(cuerpo) })
const filas = (page: Page) => ventanaSeleccion(page).locator('[data-prueba="fila-empresa"]')
const grupo = (page: Page, titulo: string) => ventanaSeleccion(page).locator('tr.e7-grupo', { hasText: titulo })

async function entrar(page: Page, ancho: number, alto: number) {
  await page.setViewportSize({ width: ancho, height: alto })
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(elMarco(page)).toBeVisible({ timeout: 30_000 })
  await expect(empresaAbierta(page)).toBeVisible({ timeout: 30_000 })
}

test('E7a · de verdad, sin despacho: Ctrl E, buscar, flechas e Intro, últimas, la estrella y Esc', async ({ page }, info) => {
  test.skip(info.project.name === 'movil', 'La ventana de ordenador; el móvil, en su prueba')
  test.setTimeout(180_000)
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  await entrar(page, 1366, 768)
  await elegirEmpresa(page, EMPRESA)
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(EMPRESA), { timeout: 30_000 })

  // Ctrl E, desde cualquier pantalla.
  await page.keyboard.press('Control+e')
  const v = ventanaSeleccion(page)
  await expect(v).toBeVisible()
  await expect(v.getByRole('searchbox', { name: /Buscar empresa/ })).toBeFocused()
  await expect(grupo(page, 'Todas tus empresas')).toBeVisible({ timeout: 30_000 })
  await expect(v.locator('[data-prueba="contador-empresas"]')).toHaveText(/^\d+ empresas? activas?$/)
  // La abierta lleva su marca; los filtros que aún no tienen datos, apagados con su porqué.
  await expect(filas(page).filter({ hasText: EMPRESA }).first()).toContainText('abierta')
  await expect(v.getByRole('button', { name: 'Laboral' })).toHaveAttribute('aria-disabled', 'true')
  await expect(v.getByRole('button', { name: 'Laboral' })).toHaveAttribute('title', /Aún no está en Sumied/)

  // Buscar: lo que encaja, en amarillo, y «N de M empresas».
  await v.getByRole('searchbox', { name: /Buscar empresa/ }).fill('gestoria')
  await expect(filas(page)).toHaveCount(1)
  await expect(filas(page).first().locator('mark')).toHaveText(/Gestoría/i)
  await expect(v.locator('[data-prueba="contador-empresas"]')).toHaveText(/^1 de \d+ empresas$/)
  await v.getByRole('searchbox', { name: /Buscar empresa/ }).fill('')

  // Flechas e Intro: se marca la otra y se abre.
  const objetivo = filas(page).filter({ hasText: GESTORIA }).last()
  await expect(filas(page)).not.toHaveCount(1) // la lista entera, otra vez
  const cuantas = await filas(page).count()
  for (let n = 0; n < cuantas && (await objetivo.getAttribute('aria-selected')) !== 'true'; n++) await page.keyboard.press('ArrowDown')
  await expect(objetivo).toHaveAttribute('aria-selected', 'true')
  await expect(v.locator('.e7-elegida')).toContainText(GESTORIA)
  await page.keyboard.press('Enter')
  await expect(v).toHaveCount(0)
  await expect(empresaAbierta(page)).toHaveAttribute('title', conNombre(GESTORIA), { timeout: 30_000 })

  // Vuelve a salir, ahora en «Últimas que has abierto»; la estrella la fija arriba.
  await abrirSeleccion(page)
  await expect(grupo(page, 'Últimas que has abierto')).toBeVisible({ timeout: 30_000 })
  const estrella = v.getByRole('button', { name: `Fijar ${GESTORIA} arriba` }).first()
  await estrella.click()
  await expect(grupo(page, 'Fijadas')).toBeVisible({ timeout: 30_000 })
  // Y se suelta (la prueba no deja nada fijado).
  await v.getByRole('button', { name: `Quitar ${GESTORIA} de arriba` }).first().click()
  await expect(grupo(page, 'Fijadas')).toHaveCount(0, { timeout: 30_000 })
  await page.keyboard.press('Escape')
  await expect(v).toHaveCount(0)
  // Vuelve a la de antes, para las demás pruebas.
  await elegirEmpresa(page, EMPRESA)
  expect(errores).toEqual([])
})

// ── Un despacho, con la lista inventada ──────────────────────────────────────────────────────────────────────────────
const NOMBRES = ['PANADERÍA DE PRUEBA SOTILLO SL', 'ASADOR DE PRUEBA ROBLEDAL SL', 'EVENTOS DE PRUEBA LUNA SL', 'ACADEMIA DE PRUEBA CHAMBERÍ SL',
  'PRUEBA BRAVO, ÁLVARO', 'ESTUDIO DE PRUEBA NORTE SLP', 'GARCÍA DE PRUEBA, LUCÍA', 'TALLERES DE PRUEBA ARGANDA SL', 'ROMERO DE PRUEBA, ANTONIO',
  'REFORMAS DE PRUEBA CASTELLANA SL', 'ORTIZ DE PRUEBA, DAVID', 'CLÍNICA DE PRUEBA VALDEZARZA SLP', 'SALAZAR DE PRUEBA, MARÍA', 'DISTRIBUCIONES LÓPEZ GARRIDO DE PRUEBA SL',
  'NAVARRO DE PRUEBA, SERGIO', 'BLANCO DE PRUEBA, ELENA', 'ÓPTICA DE PRUEBA MIRASIERRA SL', 'TRANSPORTES DE PRUEBA HENARES SL', 'HERRERO DE PRUEBA, NURIA',
  'FRUTAS DE PRUEBA DEL TAJO SL', 'GARRIDO DE PRUEBA, ANA', 'VEGA DE PRUEBA, MIGUEL', 'LAVANDERÍA DE PRUEBA BARRIO SL', 'CAFETERÍA DE PRUEBA PLAZA SL']
const POB = [['MADRID', 'MADRID'], ['ÁVILA', 'ÁVILA'], ['TOLEDO', 'TOLEDO'], ['GETAFE', 'MADRID'], ['MÓSTOLES', 'MADRID'], ['ALCORCÓN', 'MADRID']]
function listaDespacho(gestoriaId: string, empresaId: string) {
  const empresas = NOMBRES.map((nombre, k) => {
    const codigo = String(1501 + k)
    const persona = nombre.includes(',')
    const empresa = k === 2 ? gestoriaId : k === 0 ? empresaId : `00000000-0000-4000-8000-0000000${String(1000 + k).padStart(5, '0')}`
    return {
      registro: `00000000-0000-4000-8000-1000000${String(k).padStart(5, '0')}`, codigo, origen: 'erp10', empresa, cuenta: NUCLEO.id,
      cuenta_nombre: 'Asesoría de Prueba', nombre, comercial: null,
      nif: persona ? `0000${String(1000 + k).slice(-4)}T` : `B0000${String(1000 + k).slice(-4)}`,
      poblacion: POB[k % POB.length][0], provincia: POB[k % POB.length][1], activa: true, puede_abrir: k === 0 || k === 2,
      contabilidad_desde: '2026-01-01', ejercicio_abierto: '2026',
      responsable: k % 3 === 0 ? 'p-marta' : null, responsable_nombre: k % 3 === 0 ? 'Marta de Prueba' : null,
      fijada: k === 0 || k === 1, abierta_en: [2, 3, 4, 5].includes(k) ? `2026-12-08T0${9 - k}:00:00Z` : null,
      ultima_en: k === 0 ? '2026-12-08T08:12:00Z' : null, ultima_quien: k === 0 ? 'Persona del Núcleo' : null,
    }
  })
  return { despacho: { id: NUCLEO.id, nombre: 'Asesoría de Prueba', logo: null, empresas_de: 'erp10', administrador: true }, empresas }
}

async function conDespacho(page: Page) {
  // Las dos empresas del núcleo van con sus ids de verdad (las lee la primera vez); las demás son inventadas y no se abren.
  let lista: ReturnType<typeof listaDespacho> | null = null
  let responsable: string | null = null
  await page.route('**/rest/v1/rpc/conta_seleccion_empresas_de', async (r) => {
    if (!lista) {
      const real = await (await r.fetch()).json() as { empresas: { empresa: string; nombre: string }[] }
      const g = real.empresas.find((e) => e.nombre === GESTORIA)?.empresa ?? ''
      const e = real.empresas.find((x) => x.nombre === EMPRESA)?.empresa ?? ''
      lista = listaDespacho(g, e)
      lista.empresas[2].nombre = GESTORIA
      lista.empresas[0].nombre = EMPRESA
    }
    if (responsable !== null) lista.empresas[0] = { ...lista.empresas[0], responsable: responsable || null, responsable_nombre: responsable ? 'Jorge de Prueba' : null }
    return json(r, lista)
  })
  await page.route('**/rest/v1/rpc/conta_despacho_responsables', (r) => json(r, [{ id: 'p-marta', nombre: 'Marta de Prueba' }, { id: 'p-jorge', nombre: 'Jorge de Prueba' }]))
  await page.route('**/rest/v1/rpc/conta_despacho_empresa_responsable', async (r) => {
    const cuerpo = JSON.parse(r.request().postData() ?? '{}') as { p_persona: string | null }
    responsable = cuerpo.p_persona ?? ''
    return json(r, { texto: cuerpo.p_persona ? 'Responsable: Jorge de Prueba.' : 'Quitado el responsable.' })
  })
  await page.route('**/rest/v1/rpc/conta_empresa_fijar', (r) => json(r, { texto: 'Fijada arriba.' }))
  await page.route('**/rest/v1/rpc/conta_empresa_abierta', (r) => json(r, null))
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`E7a · un despacho a ${ancho} × ${alto}: fijadas, últimas y todas; «gar»; y Despacho › Empresas con su ficha`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'La ventana de ordenador; el móvil, en su prueba')
    test.setTimeout(180_000)
    fs.mkdirSync(DIR, { recursive: true })
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(e.message))
    await conDespacho(page)
    await entrar(page, ancho, alto)
    const v = await abrirSeleccion(page)
    await expect(v).toBeVisible({ timeout: 30_000 })
    await expect(v.locator('.e7-wt')).toContainText('Asesoría de Prueba')
    await expect(grupo(page, 'Fijadas')).toBeVisible()
    await expect(grupo(page, 'Últimas que has abierto')).toBeVisible()
    await expect(grupo(page, 'Todas las empresas del despacho')).toBeVisible()
    await expect(v.locator('[data-prueba="contador-empresas"]')).toHaveText(`${NOMBRES.length} empresas activas`)
    // Marcada, la primera de las últimas; abajo, «Elegida».
    await expect(v.locator('.e7-elegida')).toContainText(`[1503] ${GESTORIA}`)
    await expect(v.locator('[data-prueba="al-dia-erp10"]')).toHaveText('Lista del despacho sin conectar con ERP10')
    await page.mouse.move(0, 0)
    await page.screenshot({ path: `${DIR}/1_al_entrar_${ancho}.png` })

    // Estado 1b: «gar».
    await v.getByRole('searchbox', { name: /Buscar empresa/ }).fill('gar')
    await expect(filas(page)).toHaveCount(3)
    await expect(v.locator('[data-prueba="contador-empresas"]')).toHaveText(`3 de ${NOMBRES.length} empresas`)
    await expect(filas(page).first().locator('mark')).toHaveText(/gar/i)
    await page.screenshot({ path: `${DIR}/1b_buscando_${ancho}.png` })
    // Una que no es de tus cuentas: no se abre, y lo dice.
    await page.keyboard.press('Enter')
    await expect(v.getByRole('alert')).toContainText('No tienes entrada en la cuenta de Asesoría de Prueba')
    await page.keyboard.press('Escape')
    await expect(v).toHaveCount(0)

    // Estado 2: con una pantalla abierta, el botón de las dos flechas.
    await irPorElMenu(page, 'facturas', 'recibidas')
    await abrirSeleccion(page)
    await expect(page.locator('[data-prueba="cambiar-empresa"]')).toHaveAttribute('aria-expanded', 'true')
    await page.keyboard.press('ArrowDown')
    await page.screenshot({ path: `${DIR}/2_cambio_rapido_${ancho}.png` })
    await page.keyboard.press('Escape')

    // Estado 3: Despacho › Empresas, con la ficha de la abierta; el responsable se cambia (simulado).
    await page.goto('/conta/despacho/empresas?marca=sumied', { timeout: 30_000 })
    const pantalla = page.locator('[data-prueba="empresas-despacho"]').last()
    await expect(pantalla).toBeVisible({ timeout: 30_000 })
    const ficha = pantalla.locator('[data-prueba="ficha-empresa"]')
    await pantalla.locator('[data-prueba="fila-empresa"]').filter({ hasText: EMPRESA }).first().click()
    await expect(ficha).toContainText('Lleva su contabilidad en Sumied · Ejercicio 2026 abierto')
    await expect(ficha).toContainText('Sí, desde 01/01/2026')
    await expect(ficha.locator('[data-prueba="responsable"]')).toContainText('MD · Marta de Prueba')
    await expect(pantalla.getByRole('button', { name: 'Traer de ERP10' })).toHaveAttribute('aria-disabled', 'true')
    await expect(pantalla.getByRole('combobox', { name: 'De dónde vienen las empresas del despacho' })).toHaveValue('erp10')
    await page.mouse.move(0, 0)
    await page.screenshot({ path: `${DIR}/3_despacho_empresas_${ancho}.png` })
    await ficha.locator('[data-prueba="responsable"]').getByRole('button', { name: 'Cambiar' }).click()
    await ficha.getByRole('combobox', { name: new RegExp(`Responsable de ${EMPRESA}`) }).selectOption('p-jorge')
    await expect(pantalla.getByRole('alert')).toHaveText('Responsable: Jorge de Prueba.')
    await expect(ficha.locator('[data-prueba="responsable"]')).toContainText('JD · Jorge de Prueba', { timeout: 30_000 })
    expect(errores).toEqual([])
  })
}

test('E7a · en el móvil: el botón de la empresa abre la lista en tarjetas y se cambia tocando', async ({ page }, info) => {
  test.skip(info.project.name !== 'movil', 'Solo en el móvil')
  test.setTimeout(120_000)
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio', { timeout: 30_000 })
  const boton = page.locator('.s-cab-fila-movil').getByRole('button', { name: /Cambiar de empresa$/ })
  await expect(boton).toBeVisible({ timeout: 30_000 })
  const antes = (await boton.getAttribute('aria-label'))?.includes(GESTORIA) ? GESTORIA : EMPRESA
  const otra = antes === GESTORIA ? EMPRESA : GESTORIA
  const escapar = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  await boton.click()
  const v = ventanaSeleccion(page)
  await expect(v).toBeVisible()
  await expect(v.locator('.e7-it').first()).toBeVisible({ timeout: 30_000 })
  await page.screenshot({ path: `${DIR}/5_movil.png` })
  await v.locator('[data-prueba="fila-empresa"]').filter({ hasText: otra }).first().click()
  await expect(v).toHaveCount(0)
  await expect(boton).toHaveAttribute('aria-label', new RegExp(escapar(otra)), { timeout: 30_000 })
  // Vuelve a la de antes.
  await boton.click()
  await v.locator('[data-prueba="fila-empresa"]').filter({ hasText: antes }).first().click()
  await expect(v).toHaveCount(0)
})
