// tests/e2e/conta/crm/fichaMedir.spec.ts
//
// Regla 31 · La misma vara para la ficha de antes y la nueva: abrir un cliente por un enlace directo (sin recargar la app,
// como desde la Bandeja o Tareas) y sin nada precargado, hasta que están pintados su nombre, sus avisos y la línea de tiempo
// de Actividad. Se mide desde fuera (no usa marcas de la ficha, que la de antes no tiene), 5 veces, cada una con la caché
// vacía (la app se recarga en otra pantalla antes de cada vuelta). Cliente: «Avisos Inventados FD9 SL» (semilla FD9,
// inventado), que tiene avisos en las dos fichas. Las cifras salen en el registro («── Medida: … ──»).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const CLIENTE = enCarril('fd900000-0000-4000-8000-000000000001')
const NOMBRE = 'Avisos Inventados FD9 SL'
const VUELTAS = 5

test('medir: enlace directo a la ficha, sin precarga, hasta nombre, avisos y línea de tiempo', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Una medida basta')
  test.setTimeout(240_000)
  await entrarComo(page, CUENTA_A.email)
  // Si una vuelta no llega, que diga qué faltaba y qué lecturas fallaron (no se adivina: T7).
  const fallos: string[] = []
  page.on('response', (r) => { if (r.status() >= 400 && /\/rest\/v1\//.test(r.url())) fallos.push(`${r.status()} ${r.url().replace(/^.*\/rest\/v1\//, '').slice(0, 80)}`) })
  const serie: number[] = []
  for (let i = 0; i < VUELTAS; i++) {
    await page.goto('/conta/crm/hoy')
    await page.waitForLoadState('networkidle', { timeout: 45_000 }).catch(() => undefined)
    const ms = await page.evaluate(({ url, nombre }) => new Promise<number>((listo, falla) => {
      const listoYa = () => {
        // El nombre se pinta con espacio duro antes de la forma («FD9\u00a0SL», nombreSinCorte): se compara sin él.
        const h1 = [...document.querySelectorAll('h1')].some((h) => (h.textContent ?? '').replace(/\u00a0/g, ' ').trim() === nombre)
        const avisos = !!document.querySelector('[aria-label="Avisos"]')
        const tiempo = !!document.querySelector('[aria-label="Qué ver en la línea de tiempo"]')
        return h1 && avisos && tiempo
      }
      const t0 = performance.now()
      history.pushState({}, '', url); window.dispatchEvent(new PopStateEvent('popstate'))
      const mirar = () => {
        if (listoYa()) { listo(Math.round(performance.now() - t0)); return }
        if (performance.now() - t0 > 20_000) {
          const h1 = [...document.querySelectorAll('h1')].map((h) => (h.textContent ?? '').trim()).join(' | ')
          falla(new Error(`La ficha no se pintó en 20 s · h1: «${h1}» · avisos: ${!!document.querySelector('[aria-label="Avisos"]')} · línea de tiempo: ${!!document.querySelector('[aria-label="Qué ver en la línea de tiempo"]')} · ruta: ${location.pathname}`))
          return
        }
        requestAnimationFrame(mirar)
      }
      requestAnimationFrame(mirar)
    }), { url: `/conta/crm/clientes/${CLIENTE}`, nombre: NOMBRE }).catch((e: Error) => { throw new Error(`${e.message} · vuelta ${i + 1} · lecturas que fallaron: ${fallos.join(', ') || 'ninguna'}`) })
    serie.push(ms)
    await expect(page.getByRole('heading', { name: NOMBRE, level: 1 })).toBeVisible()
  }
  const orden = [...serie].sort((a, b) => a - b)
  const mediana = orden[Math.floor(orden.length / 2)]
  console.log(`── Medida: enlace directo sin precarga, serie = ${serie.join(', ')} ms · mediana ${mediana} ms ──`)
  test.info().annotations.push({ type: 'medida', description: `serie ${serie.join(', ')} ms · mediana ${mediana} ms` })
})
