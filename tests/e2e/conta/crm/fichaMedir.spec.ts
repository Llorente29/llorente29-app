// tests/e2e/conta/crm/fichaMedir.spec.ts
//
// Regla 31 · La misma vara para la ficha de antes y la nueva: abrir un cliente por un enlace directo (sin recargar la app,
// como desde la Bandeja o Tareas) y sin nada precargado, hasta que están pintados su nombre, sus avisos y la línea de tiempo
// de Actividad. Se mide desde fuera (no usa marcas de la ficha, que la de antes no tiene), 12 veces, cada una con la caché
// vacía (la app se recarga en otra pantalla antes de cada vuelta). Cliente: «Avisos Inventados FD9 SL» (semilla FD9,
// inventado), que tiene avisos en las dos fichas. Las cifras salen en el registro («── Medida: … ──»).
import { test, expect } from '@playwright/test'
import { CUENTA_A, enCarril, entrarComo } from '../sesion'

const CLIENTE = enCarril('fd900000-0000-4000-8000-000000000001')
const NOMBRE = 'Avisos Inventados FD9 SL'
const VUELTAS = 12

test('medir: enlace directo a la ficha, sin precarga, hasta nombre, avisos y línea de tiempo', async ({ page }, info) => {
  test.skip(info.project.name !== 'ordenador', 'Una medida basta')
  test.setTimeout(240_000)
  await entrarComo(page, CUENTA_A.email)
  // Si una vuelta no llega, que diga qué faltaba y qué lecturas fallaron (no se adivina: T7).
  const fallos: string[] = []
  page.on('response', (r) => { if (r.status() >= 400 && /\/rest\/v1\//.test(r.url())) fallos.push(`${r.status()} ${r.url().replace(/^.*\/rest\/v1\//, '').slice(0, 80)}`) })
  const serie: number[] = []
  const serieFicha: number[] = []
  for (let i = 0; i < VUELTAS; i++) {
    await page.goto('/conta/crm/hoy')
    await page.waitForLoadState('networkidle', { timeout: 45_000 }).catch(() => undefined)
    const vuelta = await page.evaluate(({ url, nombre }) => new Promise<{ ms: number; ficha: number; detalle: string }>((listo, falla) => {
      const listoYa = () => {
        // El nombre se pinta con espacio duro antes de la forma («FD9\u00a0SL», nombreSinCorte): se compara sin él.
        const h1 = [...document.querySelectorAll('h1')].some((h) => (h.textContent ?? '').replace(/\u00a0/g, ' ').trim() === nombre)
        const avisos = !!document.querySelector('[aria-label="Avisos"]')
        const tiempo = !!document.querySelector('[aria-label="Qué ver en la línea de tiempo"]')
        // Cuándo aparece cada pieza (solo para leer en qué se va el tiempo; la vara es la misma: las tres).
        const t = Math.round(performance.now() - t0)
        if (h1 && hitos.nombre === undefined) hitos.nombre = t
        if (avisos && hitos.avisos === undefined) hitos.avisos = t
        if (tiempo && hitos.tiempo === undefined) hitos.tiempo = t
        return h1 && avisos && tiempo
      }
      const hitos: Record<string, number | undefined> = {}
      const t0 = performance.now()
      history.pushState({}, '', url); window.dispatchEvent(new PopStateEvent('popstate'))
      const mirar = () => {
        if (listoYa()) {
          // Las cinco lecturas y trozos de código más lentos de esta vuelta (desde el clic).
          const lentas = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.startTime >= t0)
            .sort((a, b) => b.duration - a.duration).slice(0, 5)
            .map((r) => `${r.name.replace(/^.*\/(rest\/v1\/|assets\/)/, '$1').replace(/\?.*$/, '').slice(0, 60)} ${Math.round(r.startTime - t0)}+${Math.round(r.duration)}`)
          // «Desde que empieza la ficha»: desde la primera lectura propia de la ficha (la misma vara para main, el PR 1 y el
          // PR 2: su RPC o sus lecturas de party, estado, fuentes y avisos), sin lo que tarde la app en arrancar.
          const ahora = performance.now()
          const propias = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter((r) => r.startTime >= t0
            && /\/rest\/v1\/(rpc\/conta_crm_ficha_(primera|base|avisos)\b|party\?|conta_crm_cliente_estado\?|conta_crm_fuente\?)/.test(r.name))
          const inicio = propias.length ? Math.min(...propias.map((r) => r.startTime)) : t0
          listo({ ms: Math.round(ahora - t0), ficha: Math.round(ahora - inicio), detalle: `ficha desde ${Math.round(inicio - t0)} · nombre ${hitos.nombre} · avisos ${hitos.avisos} · línea ${hitos.tiempo} · lentas: ${lentas.join(', ')}` })
          return
        }
        if (performance.now() - t0 > 20_000) {
          const h1 = [...document.querySelectorAll('h1')].map((h) => (h.textContent ?? '').trim()).join(' | ')
          falla(new Error(`La ficha no se pintó en 20 s · h1: «${h1}» · avisos: ${!!document.querySelector('[aria-label="Avisos"]')} · línea de tiempo: ${!!document.querySelector('[aria-label="Qué ver en la línea de tiempo"]')} · ruta: ${location.pathname}`))
          return
        }
        requestAnimationFrame(mirar)
      }
      requestAnimationFrame(mirar)
    }), { url: `/conta/crm/clientes/${CLIENTE}`, nombre: NOMBRE }).catch((e: Error) => { throw new Error(`${e.message} · vuelta ${i + 1} · lecturas que fallaron: ${fallos.join(', ') || 'ninguna'}`) })
    serie.push(vuelta.ms)
    serieFicha.push(vuelta.ficha)
    console.log(`── Medida: vuelta ${i + 1} = ${vuelta.ms} ms (ficha ${vuelta.ficha} ms) · ${vuelta.detalle} ──`)
    await expect(page.getByRole('heading', { name: NOMBRE, level: 1 })).toBeVisible()
  }
  // Mediana y p90 (el valor que deja por debajo al 90 % de las vueltas), de la vuelta entera y desde que empieza la ficha.
  const cifras = (xs: number[]) => { const o = [...xs].sort((a, b) => a - b); return { mediana: o[Math.floor(o.length / 2)], p90: o[Math.min(o.length - 1, Math.ceil(o.length * 0.9) - 1)] } }
  const entera = cifras(serie), ficha = cifras(serieFicha)
  console.log(`── Medida: enlace directo sin precarga, serie = ${serie.join(', ')} ms · mediana ${entera.mediana} ms · p90 ${entera.p90} ms ──`)
  console.log(`── Medida: desde que empieza la ficha, serie = ${serieFicha.join(', ')} ms · mediana ${ficha.mediana} ms · p90 ${ficha.p90} ms ──`)
  test.info().annotations.push({ type: 'medida', description: `entera: mediana ${entera.mediana} · p90 ${entera.p90} ms · ficha: mediana ${ficha.mediana} · p90 ${ficha.p90} ms` })
})
