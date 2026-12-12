// scripts/capturas-hubrise/guion.mjs — HR2 · las cinco capturas, sobre lo que
// deja sembrar.sql en el local «Norte Mercado» de la cuenta A del carril.
//
//   folvy-1-pedidos        Pedidos: cuatro tarjetas de Glovo, Uber Eats y Just Eat
//   folvy-2-modo-cocinero  El modo cocinero abierto desde un plato de un pedido
//   folvy-3-tickets        La vista previa: bolsa y cocina, una al lado de la otra
//   folvy-4-pegatinas      La pestaña Pegatinas de la misma vista previa
//   folvy-5-carta          La carta de una marca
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
  // 2 · Modo cocinero, desde la pita del pedido de Uber Eats
  await paso('modo-cocinero', async () => {
  await uber.scrollIntoViewIfNeeded()
  await uber.getByTitle('Ver ficha técnica').filter({ hasText: 'Pita de pollo shawarma' }).first().click()
  await page.getByText('Pasos', { exact: false }).first().waitFor({ timeout: 20000 }).catch(() => {})
  await quieto(page)
  await foto(page, dir, 'folvy-2-modo-cocinero')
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
  await lienzo.setContent(`<!doctype html><html><body style="margin:0;width:1280px;height:800px;background:#e9e7e2;display:flex;gap:20px;align-items:center;justify-content:center;padding:0 20px;box-sizing:border-box">
    <img src="${b64(bolsa)}" style="max-width:610px;max-height:770px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.25)">
    <img src="${b64(cocina)}" style="max-width:610px;max-height:770px;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.25)">
  </body></html>`)
  await lienzo.waitForTimeout(500)
  await lienzo.screenshot({ path: join(dir, 'folvy-3-tickets.png') })
  await lienzo.close()
  })

  // 5 · La carta de la marca
  await paso('carta', async () => {
  await page.goto(`${APP}/kitchen/menu`)
  await quieto(page)
  await foto(page, dir, 'folvy-5a-cartas')
  const marca = page.getByText('Brasa Norte', { exact: true }).first()
  if (await marca.count()) {
    await marca.click().catch(() => {})
    await quieto(page)
  }
  await foto(page, dir, 'folvy-5-carta')
  })

  // Revisión: las fotos bajadas, juntas, para comprobar que ninguna enseña una marca.
  const dirFotos = new URL('./activos/fotos/', import.meta.url).pathname
  if (existsSync(dirFotos)) {
    const fotos = readdirSync(dirFotos).filter((f) => f.endsWith('.jpg'))
    const rev = await ctx.newPage()
    await rev.setContent(`<!doctype html><body style="margin:0;background:#fff;display:flex;flex-wrap:wrap;gap:8px;padding:8px;font:14px sans-serif">${
      fotos.map((f) => `<figure style="margin:0;width:300px"><img src="data:image/jpeg;base64,${readFileSync(dirFotos + f).toString('base64')}" style="width:300px;height:220px;object-fit:contain;background:#eee"><figcaption>${f}</figcaption></figure>`).join('')}</body>`)
    await rev.waitForTimeout(500)
    await rev.screenshot({ path: join(dir, 'revision-fotos.png'), fullPage: true })
    await rev.close()
  }
  await navegador.close()
  if (fallos.length) throw new Error(`No salieron: ${fallos.join(', ')}`)
}
