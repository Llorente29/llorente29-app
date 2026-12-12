#!/usr/bin/env node
// scripts/capturas-hubrise/capturas.mjs — HR2 · capturas de Folvy para HubRise.
//
//   node scripts/capturas-hubrise/capturas.mjs reconocer <salida>
//   node scripts/capturas-hubrise/capturas.mjs capturar <salida>
//
// Corre en .github/workflows/capturas-hubrise.yml, contra staging-conta, con la
// persona administradora de la cuenta A de SU carril (scripts/e2e/carril.sh).
// El carril se borra al acabar. Nada de producción. Los datos son los de
// sembrar.sql: inventados.
//
// Tamaño: ventana de 1600×1000 con deviceScaleFactor 1,6 → PNG de 2560×1600
// (misma proporción que 1280×800 ×2; cabe más pantalla: el modo cocinero entero).
// La franja «BUILD LOCAL · NO ES PRODUCCIÓN» (de staging, no del producto) se
// oculta solo en la captura, con CSS.

import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'
import { enCarril, correoDelCarril } from '../e2e/carril.mjs'

const [modo, salida] = process.argv.slice(2)
if (!['reconocer', 'capturar'].includes(modo) || !salida) {
  console.error('uso: capturas.mjs reconocer|capturar <salida>')
  process.exit(2)
}
const URL_SUPA = process.env.VITE_SUPABASE_URL
const ANON = process.env.VITE_SUPABASE_ANON_KEY
const CLAVE = process.env.CLAVE_PRUEBAS
const CARRIL = Number(process.env.E2E_CARRIL)
const APP = process.env.CAPT_URL || 'http://127.0.0.1:4173'
if (!URL_SUPA || !ANON || !CLAVE || !Number.isInteger(CARRIL)) {
  console.error('Faltan VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, CLAVE_PRUEBAS o E2E_CARRIL.')
  process.exit(2)
}
if (!URL_SUPA.includes('oseymswjlzplqoxrfjzi')) { console.error('No es staging-conta: paro.'); process.exit(2) }

const CUENTA = enCarril('c01a0000-0000-4000-8000-00000000000a', CARRIL)
const CORREO = correoDelCarril('a.admin@prueba.folvy.test', CARRIL)
const CLAVE_STORAGE = 'sb-oseymswjlzplqoxrfjzi-auth-token'
const CLAVE_LOCAL = 'andy-app-active-location'
const SIN_FRANJA = `
(() => { const st = document.createElement('style'); st.textContent = 'div[role=status].bg-warning{display:none!important}';
  const poner = () => document.head && document.head.appendChild(st); if (document.head) poner(); else document.addEventListener('DOMContentLoaded', poner) })()
`
// Los logos inventados de las marcas (SVG hechos aquí, sin derechos de nadie):
// sembrar.sql apunta logo_url a https://capturas.folvy.invalid/<fichero> y el
// navegador los sirve desde esta carpeta.
const DIR_ACTIVOS = new URL('./activos/', import.meta.url).pathname

async function sesion() {
  const r = await fetch(`${URL_SUPA}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: CORREO, password: CLAVE }),
  })
  if (!r.ok) throw new Error(`No se pudo entrar: HTTP ${r.status}`)
  return await r.json()
}

async function api(s, ruta) {
  const r = await fetch(`${URL_SUPA}/rest/v1/${ruta}`, { headers: { apikey: ANON, Authorization: `Bearer ${s.access_token}` } })
  const t = await r.text()
  if (!r.ok) throw new Error(`${ruta}: HTTP ${r.status} ${t}`)
  return JSON.parse(t)
}

async function contexto(navegador, s, local) {
  const ctx = await navegador.newContext({
    viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1.6, locale: 'es-ES', timezoneId: 'Europe/Madrid',
  })
  await ctx.addInitScript(([k, v, kl, vl]) => {
    window.localStorage.setItem(k, v)
    if (vl) window.localStorage.setItem(kl, vl)
  }, [CLAVE_STORAGE, JSON.stringify(s), CLAVE_LOCAL, local ?? ''])
  await ctx.addInitScript(SIN_FRANJA)
  await ctx.route('https://capturas.folvy.invalid/**', async (route) => {
    const f = join(DIR_ACTIVOS, new URL(route.request().url()).pathname.replace(/^\//, ''))
    if (!existsSync(f)) return route.fulfill({ status: 404, body: '' })
    const tipo = f.endsWith('.svg') ? 'image/svg+xml' : f.endsWith('.png') ? 'image/png' : 'image/jpeg'
    return route.fulfill({ status: 200, contentType: tipo, headers: { 'Access-Control-Allow-Origin': '*' }, body: readFileSync(f) })
  })
  return ctx
}

async function foto(page, dir, nombre) {
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(600)
  await page.screenshot({ path: join(dir, `${nombre}.png`) })
  const texto = await page.evaluate(() => document.body.innerText)
  writeFileSync(join(dir, `${nombre}.txt`), texto)
  console.log(`· ${nombre}`)
}

async function quieto(page) {
  await page.waitForLoadState('networkidle', { timeout: 20000 }).catch(() => {})
  await page.waitForTimeout(1500)
}

// ── reconocer: lo que hay hoy en cada pantalla, para saber qué sembrar ──────
async function reconocer() {
  const dir = join(salida, 'reconocer')
  mkdirSync(dir, { recursive: true })
  const s = await sesion()
  const locales = await api(s, `locations?select=id,name&account_id=eq.${CUENTA}&order=name`)
  writeFileSync(join(dir, 'locales.json'), JSON.stringify(locales, null, 2))
  const navegador = await chromium.launch({ args: ['--lang=es-ES'] })
  for (const [i, l] of locales.entries()) {
    const ctx = await contexto(navegador, s, l.id)
    const page = await ctx.newPage()
    page.on('pageerror', (e) => console.log(`[error de la página] ${e.message}`))
    await page.goto(`${APP}/orders`)
    await quieto(page)
    await foto(page, dir, `pedidos-${i}`)
    if (i === 0) {
      const receta = page.getByTitle('Ver ficha técnica').first()
      if (await receta.count()) {
        await receta.click(); await quieto(page); await foto(page, dir, 'cocinero')
        await page.keyboard.press('Escape'); await page.waitForTimeout(500)
      }
      const tiques = page.getByTitle('Tickets · reimprimir').first()
      if (await tiques.count()) {
        await tiques.click(); await quieto(page); await foto(page, dir, 'tiques-bolsa')
        for (const t of ['Cocina', 'Pegatinas']) {
          const b = page.getByRole('button', { name: new RegExp(t, 'i') }).first()
          if (await b.count()) { await b.click(); await page.waitForTimeout(800); await foto(page, dir, `tiques-${t.toLowerCase()}`) }
        }
      }
      await page.goto(`${APP}/kitchen/menu`); await quieto(page); await foto(page, dir, 'carta')
    }
    await ctx.close()
  }
  await navegador.close()
}

async function capturar() {
  const { capturar: c } = await import('./guion.mjs')
  await c({ salida, sesion, api, contexto, foto, quieto, APP, CUENTA, CARRIL, enCarril })
}

try {
  if (modo === 'reconocer') await reconocer()
  else await capturar()
} catch (e) {
  console.error(e)
  process.exit(1)
}
