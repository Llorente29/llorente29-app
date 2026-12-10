/// <reference lib="dom" />
// tests/e2e/conta/c06/fichaQuieta.spec.ts
//
// F25 · La ficha de factura recibida no salta al cargar, y una lista abierta no se cierra porque el marco se vuelva a
// pintar. Contra staging, con la cuenta del núcleo (semilla K02) en su gestoría, a 1366 × 768 y a 1920 × 1080.
//
// Reproduce el orden de llegada de la e2e 48347543782: el contexto de la empresa (conta_despacho_soy) y las cifras del
// menú (conta_documentos_recibidos, conta_pendientes) llegan DESPUÉS de empezar a escribir en «Subcuenta pago». Se
// retienen en la red hasta que la lista está abierta y se sueltan; entonces el marco se vuelve a pintar.
//   1. la ficha no se mueve: «Subcuenta pago» está en el mismo sitio dentro de la ficha antes y después, y las
//      casillas de analítica (Local, Marca) son las mismas antes y después (no se pintan «por si acaso»);
//   2. la lista sigue abierta (no se ha quitado ni una vez) y se elige con un clic normal;
//   3. las capturas: recién abierta (el contexto aún sin llegar) y con todo ya llegado.
// En el registro queda, para el informe, qué le pasó al foco de la casilla mientras llegaba el contexto.

import { test, expect, type Page, type Route } from '@playwright/test'
import { entrarComo } from '../sesion'
import { abierta, GESTORIA, NUCLEO } from '../k02/comun'
import { elegirEmpresa, empresaAbierta } from '../empresa'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/c06'
const FICHA = '[data-prueba="ficha-recibida-nucleo"]'
const ficha = (page: Page) => page.locator(`.k-zona[data-activa="si"] ${FICHA}`)
const RETENIDAS = ['conta_despacho_soy', 'conta_documentos_recibidos', 'conta_pendientes']

/** Lo que pasa en la página mientras llega el contexto: el foco de la casilla, la lista y la ventana (su inert). */
function vigilar() {
  const w = window as unknown as { __f25: { log: string[]; listaQuitada: number; ultimo: number } }
  const t0 = performance.now()
  const f25 = { log: [] as string[], listaQuitada: 0, ultimo: performance.now() }
  w.__f25 = f25
  const apuntar = (x: string) => { f25.ultimo = performance.now(); f25.log.push(`${Math.round(performance.now() - t0)} ms · ${x}`) }
  const quien = (el: Element | null) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.getAttribute('data-prueba') ? `[${el.getAttribute('data-prueba')}]` : ''}` : 'nadie')
  document.addEventListener('focusout', (e) => { if ((e.target as Element)?.id === 'kf-pago') apuntar(`la casilla pierde el foco (hacia ${quien(e.relatedTarget as Element | null)}; ventana inert=${(e.target as Element).closest('.k-zona')?.hasAttribute('inert')})`) }, true)
  document.addEventListener('focusin', (e) => { if ((e.target as Element)?.id === 'kf-pago') apuntar('la casilla recupera el foco') }, true)
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === 'attributes') { apuntar(`${quien(m.target as Element)}: ${m.attributeName} → ${(m.target as Element).getAttribute(m.attributeName ?? '')}`); continue }
      for (const n of Array.from(m.removedNodes)) {
        if (!(n instanceof Element)) continue
        if (n.id === 'kf-pago-lista' || n.querySelector('#kf-pago-lista')) { f25.listaQuitada++; apuntar(`se quita la lista (con ${quien(n)})`) }
        if (n.id === 'kf-pago' || n.querySelector('#kf-pago')) apuntar(`se quita la casilla (con ${quien(n)})`)
      }
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['inert', 'data-activa', 'disabled'] })
}

for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  test(`la ficha quieta y la lista abierta cuando el contexto llega tarde, a ${ancho} × ${alto}`, async ({ page }, info) => {
    test.skip(info.project.name === 'movil', 'El marco del núcleo es de ordenador')
    test.setTimeout(180_000)
    const errores: string[] = []
    page.on('pageerror', (e) => errores.push(`${page.url()}: ${e.message}`))
    await page.setViewportSize({ width: ancho, height: alto })
    await entrarComo(page, NUCLEO.email)
    await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
    await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 30_000 })
    await page.evaluate(() => { window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas') })
    await elegirEmpresa(page, new RegExp(`^${GESTORIA}`))
    await expect(empresaAbierta(page)).toContainText(GESTORIA, { timeout: 30_000 })
    await abierta(page, 'Inicio')

    // El contexto de la empresa y las cifras del menú, retenidos hasta soltarlos.
    let soltar!: () => void
    const suelta = new Promise<void>((r) => { soltar = r })
    const retenidas: string[] = []
    const retener = async (route: Route) => {
      retenidas.push(new URL(route.request().url()).pathname.split('/').pop() ?? '')
      await suelta
      await route.continue().catch(() => { /* la página ya no la quiere */ })
    }
    for (const r of RETENIDAS) await page.route(`**/rest/v1/rpc/${r}*`, retener)

    await page.goto('/conta/documentos/nueva', { timeout: 30_000 })
    await expect(ficha(page)).toBeVisible({ timeout: 30_000 })
    await expect(page.locator('#kf-fecha')).toBeFocused({ timeout: 30_000 })
    await expect.poll(() => retenidas, { message: 'el contexto de la empresa, retenido (aún no ha llegado)', timeout: 30_000 }).toContain('conta_despacho_soy')
    await page.evaluate(vigilar)
    const analiticaAntes = await ficha(page).locator('.kr-lienzo').getAttribute('data-ejes')
    await page.screenshot({ path: `${DIR}/f25-ficha-recien-abierta-${ancho}.png` })

    // Se empieza a escribir en «Subcuenta pago»: la lista, abierta.
    await ficha(page).locator('#kf-pago').fill('5720')
    const opcion = page.getByRole('option', { name: /^57200001 · / })
    await expect(opcion).toBeVisible({ timeout: 30_000 })
    const sitio = () => page.evaluate((sel) => {
      const f = document.querySelector(`.k-zona[data-activa="si"] ${sel}`)!.getBoundingClientRect()
      const c = document.getElementById('kf-pago')!.getBoundingClientRect()
      return { x: Math.round(c.left - f.left), y: Math.round(c.top - f.top) }
    }, FICHA)
    const antes = await sitio()

    // Llega el contexto: el marco se vuelve a pintar (la cinta, el menú, la cabecera).
    const llega = page.waitForResponse((r) => r.url().includes('/rpc/conta_despacho_soy'), { timeout: 30_000 })
    soltar()
    await llega
    // El resto del contexto sigue a esta respuesta: hasta que la red se queda quieta (lo de cargada(), k02/comun).
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => { /* un canal en vivo no cuenta */ })
    // Que haya terminado de pintarse: nada nuevo en la casilla, la lista ni la ventana en 500 ms seguidos.
    await page.waitForFunction(() => performance.now() - (window as unknown as { __f25: { ultimo: number } }).__f25.ultimo > 500, null, { timeout: 30_000, polling: 100 })
    const vigilado = await page.evaluate(() => (window as unknown as { __f25: { log: string[]; listaQuitada: number } }).__f25)
    console.log(`[F25 ${ancho}] retenidas: ${retenidas.join(', ')}`)
    console.log(`[F25 ${ancho}] lo que pasó mientras llegaba el contexto:\n  ${vigilado.log.join('\n  ') || '(nada)'}`)

    // 1 · Nada se ha movido dentro de la ficha, y la analítica es la misma (no se inventó antes).
    expect(await sitio(), '«Subcuenta pago», en el mismo sitio de la ficha').toEqual(antes)
    expect(await ficha(page).locator('.kr-lienzo').getAttribute('data-ejes'), 'la analítica, la misma antes y después').toBe(analiticaAntes)
    // 2 · La lista no se ha cerrado, y se elige con un clic.
    expect(vigilado.listaQuitada, 'la lista no se ha cerrado sola').toBe(0)
    await expect(ficha(page).locator('#kf-pago')).toBeFocused()
    await expect(ficha(page).locator('#kf-pago')).toHaveValue('5720')
    await opcion.click()
    await expect(ficha(page).locator('#kf-pago')).toHaveValue('57200001')

    // 3 · Con todo ya llegado.
    await page.screenshot({ path: `${DIR}/f25-ficha-con-el-contexto-${ancho}.png` })
    expect(errores, 'errores de la página').toEqual([])
  })
}
