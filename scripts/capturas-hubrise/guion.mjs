// scripts/capturas-hubrise/guion.mjs — HR2 · las cinco capturas, sobre lo que
// deja sembrar.sql en el local «Norte Mercado» de la cuenta A del carril.
//
//   folvy-1-pedidos        Pedidos: cuatro tarjetas de Glovo, Uber Eats y Just Eat
//   folvy-2-modo-cocinero  El modo cocinero abierto desde un plato de un pedido
//   folvy-3-tickets        La vista previa: bolsa y cocina, una al lado de la otra
//   folvy-4-pegatinas      La pestaña Pegatinas de la misma vista previa
//
// Cada una también deja su texto (.txt) para revisar que no sale nada real.

import { mkdirSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

export async function capturar({ salida, sesion, api, contexto, foto, quieto, APP, CUENTA }) {
  const dir = join(salida, 'capturas')
  mkdirSync(dir, { recursive: true })
  const s = await sesion()
  const [local] = await api(s, `locations?select=id,name&account_id=eq.${CUENTA}&name=eq.Norte%20Mercado`)
  if (!local) throw new Error('No está el local Norte Mercado en el carril.')
  const navegador = await chromium.launch({ args: ['--lang=es-ES'] })
  const ctx = await contexto(navegador, s, local.id)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => console.log(`[error de la página] ${e.message}`))

  // 1 · Pedidos
  await page.goto(`${APP}/orders`)
  const tarjetas = page.locator('[data-testid="tarjeta-pedido"]')
  await tarjetas.first().waitFor({ timeout: 30000 })
  await quieto(page)
  console.log(`Tarjetas: ${await tarjetas.count()}`)
  // Que se vean las tarjetas: la cabecera de Pedidos arriba del todo.
  await page.getByRole('heading', { name: 'Pedidos' }).first().scrollIntoViewIfNeeded().catch(() => {})
  await page.evaluate(() => {
    const h = [...document.querySelectorAll('h1,h2')].find((x) => x.textContent?.trim() === 'Pedidos')
    if (h) window.scrollTo(0, h.getBoundingClientRect().top + window.scrollY - 90)
  })
  await foto(page, dir, 'folvy-1-pedidos')
  // Y otra con las tarjetas más arriba, por si la primera se queda en la cabecera.
  await tarjetas.first().evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70))
  await foto(page, dir, 'folvy-1b-pedidos-tarjetas')

  const fallos = []
  const paso = async (nombre, fn) => {
    try { await fn() } catch (e) { fallos.push(nombre); console.log(`::error::${nombre}: ${e.message.split('\n')[0]}`) ; await page.screenshot({ path: join(dir, `fallo-${nombre}.png`) }).catch(() => {}) }
  }
  const uber = tarjetas.filter({ hasText: 'A3F9C' }).first()
  const glovo = tarjetas.filter({ hasText: '100000004821' }).first()
  // 2 · Modo cocinero, desde la hamburguesa del pedido de Glovo (con su foto)
  await paso('modo-cocinero', async () => {
  await glovo.scrollIntoViewIfNeeded()
  await glovo.getByTitle('Ver ficha técnica').filter({ hasText: 'Burger Brasa Clásica' }).first().click()
  await page.getByText('Pasos', { exact: false }).first().waitFor({ timeout: 20000 }).catch(() => {})
  await quieto(page)
  await page.waitForFunction(() => [...document.querySelectorAll('img')].some((i) => i.src.includes('/fotos/') && i.complete && i.naturalWidth > 0), null, { timeout: 15000 }).catch(() => console.log('La foto del plato no ha cargado.'))
  await foto(page, dir, 'folvy-2-modo-cocinero')
  // Y la misma ficha bajada hasta los pasos, por si no caben en la primera.
  await page.evaluate(() => {
    const els = [...document.querySelectorAll('.fixed *')].filter((e) => e.scrollHeight > e.clientHeight + 20 && getComputedStyle(e).overflowY !== 'visible')
    for (const e of els) e.scrollTop = e.scrollHeight
  })
  await page.waitForTimeout(600)
  await foto(page, dir, 'folvy-2b-modo-cocinero-pasos')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(600)
  })

  // 3 y 4 · Vista previa de tickets del mismo pedido (tres productos con alérgenos distintos)
  await paso('tickets', async () => {
  await page.keyboard.press('Escape')
  await uber.scrollIntoViewIfNeeded()
  await uber.getByTitle('Tickets · reimprimir').click()
  const modal = page.locator('[data-testid="ticket-preview"]')
  await modal.waitFor({ timeout: 15000 })
  await quieto(page)
  await foto(page, dir, 'folvy-3a-tickets-bolsa')
  // La ventana en sí (el primer hijo del velo que la cubre), o el velo entero si no se encuentra.
  const caja = (await modal.locator(':scope > div').count()) ? modal.locator(':scope > div').first() : modal
  const bolsa = await caja.screenshot()
  await modal.getByRole('button', { name: 'Cocina', exact: true }).click()
  await page.waitForTimeout(1200)
  await foto(page, dir, 'folvy-3b-tickets-cocina')
  const cocina = await caja.screenshot()
  await modal.getByRole('button', { name: 'Pegatinas', exact: true }).click()
  await page.waitForTimeout(1200)
  await foto(page, dir, 'folvy-4-pegatinas')
  await page.keyboard.press('Escape')

  // La 3: las dos ventanas de verdad (bolsa y cocina) una al lado de la otra,
  // sin retocar nada: dos capturas del mismo pedido puestas juntas.
  const lienzo = await ctx.newPage()
  const b64 = (buf) => `data:image/png;base64,${buf.toString('base64')}`
  await lienzo.setContent(`<!doctype html><html><body style="margin:0;width:1600px;height:1000px;background:#e9e7e2;display:flex;gap:20px;align-items:center;justify-content:center;padding:0 20px;box-sizing:border-box">
    <img src="${b64(bolsa)}" style="max-width:770px;max-height:960px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.25)">
    <img src="${b64(cocina)}" style="max-width:770px;max-height:960px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.25)">
  </body></html>`)
  await lienzo.waitForTimeout(500)
  await lienzo.screenshot({ path: join(dir, 'folvy-3-tickets.png') })
  await lienzo.close()
  })

  await navegador.close()
  if (fallos.length) throw new Error(`No salieron: ${fallos.join(', ')}`)
}
