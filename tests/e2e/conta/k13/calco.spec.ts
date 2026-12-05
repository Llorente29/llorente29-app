/// <reference lib="dom" />
// tests/e2e/conta/k13/calco.spec.ts
//
// K13 · La prueba de calco: la factura recibida de Sumied, contra la maqueta (K13r: la 17d, maquetas/17d, aprobada por
// Julio el 05/12, que no se toca; con analítica o sin ella, según la tenga encendida la empresa), al mismo tamaño,
// 1366 × 768 y 1920 × 1080, sin duda y con una duda. Con la analítica, solo los ejes que la empresa tiene encendidos. En staging, en el restaurante de la cuenta del núcleo
// (semillas K11b y K13): K13-CALCO-1, por revisar, y K13-CALCO-2, de un emisor que no se conoce (su duda, en la franja).
//   · Cada `data-campo` de la maqueta tiene que estar en Sumied, en el mismo sitio y del mismo tamaño respecto a la
//     ficha, con 4 px de margen. Si falta o se mueve, en rojo.
//   · K13r · El rótulo de cada casilla, encima de SU casilla: su texto (el de la maqueta) y su sitio (izquierda y arriba
//     del texto, respecto a la ficha), con 4 px de margen. Julio, 05/12: «Local» caía encima de la subcuenta.
//   · Y la altura del título de la ventana a «Visualización del asiento», con 4 px de margen.
//   · La maqueta y Sumied, una al lado de la otra, en docs/conta/capturas/k13 (el artefacto «capturas» del run); y en el
//     resumen del run, cada casilla que ha necesitado margen, con cuánto.
// Solo abre y mide: no escribe nada en la base.

import { test, expect, type Page } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { entrarComo, enCarril } from '../sesion'
import { abierta, NUCLEO } from '../k02/comun'

test.use({ locale: 'es-ES', timezoneId: 'Europe/Madrid' })

const DIR = 'docs/conta/capturas/k13'
const MAQUETAS = path.resolve('maquetas/17d')
const MARGEN = 4
const RESTAURANTE = 'Restaurante de Ejemplo Núcleo, S.L.'
const FICHA = '[data-prueba="ficha-recibida-nucleo"]'
const ficha = (page: Page) => page.locator(`.k-zona[data-activa="si"] ${FICHA}`)
// K13-CALCO-3 y -4 (24/11): una línea por tipo de IVA, con su %; en el restaurante, con la analítica encendida.
// K13r · K13R-CALCO-5 y -6: las mismas en la gestoría, sin ningún eje encendido (la 17d «sin analítica»).
const EMPRESAS = [
  { nombre: RESTAURANTE, sinDuda: enCarril('c0f14000-0000-4000-8000-0000000000f3'), conDuda: enCarril('c0f14000-0000-4000-8000-0000000000f4'), clave: 'con-analitica' },
  { nombre: 'Gestoría de Ejemplo Núcleo, S.L.', sinDuda: enCarril('c0f14000-0000-4000-8000-0000000000f5'), conDuda: enCarril('c0f14000-0000-4000-8000-0000000000f6'), clave: 'sin-analitica' },
] as const

interface Rotulo { texto: string; sitio: [number, number] }
interface Medida { ficha: [number, number]; alto: number | null; campos: Record<string, [number, number, number, number]>; rotulos: Record<string, Rotulo>; analitica: string | null; ejes: string[] }

/**
 * Cada `data-campo` (izquierda, arriba, ancho y alto) respecto a la ficha; el rótulo de cada uno (su texto y dónde empieza
 * el texto: en la maqueta, el `.lab` que va justo antes de su casilla; en Sumied, el `label` de dentro de su casilla); y
 * del título de la ventana a «Visualización».
 */
async function medir(page: Page, raiz: string, fichaSel: string, tituloSel: string, cabeceraSel: string, rotuloSel: string): Promise<Medida> {
  return page.locator(raiz).first().evaluate((r, [fs_, ts, cs, rs]) => {
    const f = r.querySelector(fs_)!.getBoundingClientRect()
    const t = r.querySelector(ts)?.getBoundingClientRect()
    const v = [...r.querySelectorAll(cs)].find((e) => /Visualización del asiento/.test(e.textContent ?? ''))?.getBoundingClientRect()
    const campos: Record<string, [number, number, number, number]> = {}
    const rotulos: Record<string, { texto: string; sitio: [number, number] }> = {}
    // Dónde está el TEXTO (no la caja): un rótulo centrado tiene la caja ancha y el texto en medio.
    const delTexto = (e: Element) => {
      const rg = document.createRange(); rg.selectNodeContents(e)
      const b = rg.getBoundingClientRect()
      return [Math.round(b.left - f.left), Math.round(b.top - f.top)] as [number, number]
    }
    for (const e of r.querySelectorAll('[data-campo]')) {
      const b = e.getBoundingClientRect()
      const campo = e.getAttribute('data-campo')!
      campos[campo] = [b.left - f.left, b.top - f.top, b.width, b.height].map((x) => Math.round(x)) as [number, number, number, number]
      const rot = rs === 'antes' ? (e.previousElementSibling?.classList.contains('lab') ? e.previousElementSibling : null) : e.querySelector(rs)
      if (rot && (rot.textContent ?? '').trim()) rotulos[campo] = { texto: (rot.textContent ?? '').replace(/\s+/g, ' ').trim(), sitio: delTexto(rot) }
    }
    const lienzo = r.querySelector('.kr-lienzo')
    return { ficha: [Math.round(f.width), Math.round(f.height)] as [number, number], alto: t && v ? Math.round(v.top - t.top) : null, campos, rotulos,
      analitica: lienzo ? lienzo.getAttribute('data-analitica') : null, ejes: (lienzo?.getAttribute('data-ejes') ?? '').split(' ').filter(Boolean) }
  }, [fichaSel, tituloSel, cabeceraSel, rotuloSel] as const)
}

async function entrarEn(page: Page, empresa: string) {
  await entrarComo(page, NUCLEO.email)
  await page.goto('/conta/inicio?marca=sumied', { timeout: 30_000 })
  await expect(page.locator('.k-nucleo')).toBeVisible({ timeout: 30_000 })
  await page.evaluate(() => window.sessionStorage.removeItem('folvy.conta.nucleo.pestanas'))
  await page.getByRole('button', { name: /Cambiar de empresa o de ejercicio/ }).click()
  await page.getByRole('group', { name: 'Empresa y ejercicio' }).getByRole('button', { name: new RegExp(`^${empresa}`) }).click()
  await expect(page.getByRole('button', { name: new RegExp(`^${empresa}`) })).toBeVisible({ timeout: 30_000 })
  await abierta(page, 'Inicio')
}

const resumen = (texto: string) => { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto) }

for (const e of EMPRESAS) for (const [ancho, alto] of [[1366, 768], [1920, 1080]] as const) {
  for (const duda of [false, true]) {
    const cual = `${e.clave}-${ancho}${duda ? '-con-duda' : ''}`
    test(`la recibida calcada de la 17d (${e.clave}) a ${ancho} × ${alto}, ${duda ? 'con una duda' : 'sin duda'}`, async ({ page, browser }) => {
      test.setTimeout(180_000)
      const errores: string[] = []
      page.on('pageerror', (e) => errores.push(e.message))
      await page.setViewportSize({ width: ancho, height: alto })
      // La franja amarilla de staging («NO ES PRODUCCIÓN») no está en producción: fuera, para medir la página como la verá Julio.
      await page.addInitScript(() => {
        document.addEventListener('DOMContentLoaded', () => {
          const st = document.createElement('style')
          st.textContent = 'div[role="status"].bg-warning.sticky { display: none !important; }'
          document.head.appendChild(st)
        })
      })
      await entrarEn(page, e.nombre)
      await page.goto(`/conta/documentos/recibidas/${duda ? e.conDuda : e.sinDuda}?ver=por-revisar`, { timeout: 30_000 })
      // La variante de la maqueta va por lo que la empresa tiene encendido: si no cuadra con la que se esperaba, se dice.
      await expect(ficha(page).locator('.kr-lienzo')).toHaveAttribute('data-analitica', e.clave === 'con-analitica' ? 'si' : 'no', { timeout: 30_000 })
      await expect(ficha(page)).toBeVisible({ timeout: 30_000 })
      await expect(ficha(page)).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 })
      // 17d · «Cuadra» ya no se ve en la cabecera del asiento (ERP10 no lo pone); sigue ahí para el lector de pantalla.
      // Sin duda, cuadra; con la duda, dice qué falta (la de la maqueta es la cuenta de gasto).
      await expect(ficha(page).locator('[data-prueba="cuadra"]')).toHaveText(duda ? /\S/ : /Cuadra/, { timeout: 30_000 })
      if (duda) await expect(ficha(page).locator('.kr-dudas .kf-duda')).toHaveCount(1, { timeout: 30_000 })
      else {
        await expect(ficha(page).locator('.kr-dudas > *')).toHaveCount(0)
        // Sin duda, el asiento entero, con todas sus cuentas: ninguna «(falta)» (Julio, 24/11: nunca «()»).
        await expect(ficha(page).locator('.kf-asiento .kr-al, .kf-asiento .kr-ar').first()).toBeVisible({ timeout: 30_000 })
        const faltan = await ficha(page).locator('[data-prueba="cuenta-falta"]').count()
        if (faltan) console.log(`[K13 calco ${cual}] el asiento: ${(await ficha(page).locator('.kf-asiento').innerText()).replace(/\s+/g, ' ').slice(0, 400)}`)
        expect(faltan, 'cuentas que faltan en el asiento, sin duda').toBe(0)
      }
      await page.waitForTimeout(500)
      // K13r (Julio, 05/12) · A 1366 × 768, con analítica y con una duda, la PÁGINA ENTERA (no solo la ficha): la 4.ª línea
      // del asiento se ve entera, dentro de la pantalla y del recuadro rojo, sin que la página ruede. El calco mide dentro
      // de la ficha y no lo veía: la fila de lo abierto y la línea de estado se comían el alto. La franja de staging no
      // cuenta (en producción no está): se quita antes de entrar (arriba).
      if (e.clave === 'con-analitica' && ancho === 1366 && duda) {
        const v = await ficha(page).evaluate((f) => {
          const marco = f.querySelector('.kr-visual-marco')!.getBoundingClientRect()
          const lineas = [...f.querySelectorAll('.kr-visual-marco .kr-al')].map((l) => Math.round(l.getBoundingClientRect().bottom))
          return { lineas, marco: Math.round(marco.bottom), alto: window.innerHeight, rueda: document.documentElement.scrollHeight - window.innerHeight, bajada: window.scrollY }
        })
        console.log(`[K13 calco ${cual}] la página entera: ${JSON.stringify(v)}`)
        // Diagnóstico (se quita en el push siguiente): dónde empieza y acaba cada pieza de arriba a la ventana.
        console.log(`[K13 calco ${cual}] de la cinta a la ventana: ${JSON.stringify(await page.evaluate(() => Object.fromEntries(
          ['.k-cinta-botones', '.k-cuerpo', '.k-trabajo', '.k-panel', '.s-esq-aviso', '.k-zona[data-activa="si"]', '.k-zona[data-activa="si"] .kf-ficha', '.k-zona[data-activa="si"] .kf-ficha > :first-child', '.k-zona[data-activa="si"] .kf-cuerpo', '.k-zona[data-activa="si"] .kp-ventana', '.k-zona[data-activa="si"] .kp-ventana-titulo']
            .map((q) => { const el = document.querySelector(q); const r = el?.getBoundingClientRect(); return [q, r ? [Math.round(r.top), Math.round(r.bottom), el!.className.toString().slice(0, 40)] : null] }))))}`)
        expect(v.lineas.length, 'líneas del asiento (Debe)').toBeGreaterThanOrEqual(4)
        expect(v.rueda, 'la página no rueda').toBeLessThanOrEqual(0)
        expect(v.bajada, 'la página sin bajar').toBe(0)
        expect(v.lineas[3], 'la 4.ª línea, dentro del recuadro rojo').toBeLessThanOrEqual(v.marco)
        expect(v.lineas[3], 'la 4.ª línea, dentro de la pantalla').toBeLessThanOrEqual(v.alto)
        await page.screenshot({ path: `${DIR}/calco-pagina-entera-${cual}.png` })
      }
      const sumied = await medir(page, `.k-zona[data-activa="si"] ${FICHA}`, '.kp-ventana-cuerpo', '.kp-ventana-titulo', '.kr-hd', '.kr-rot')
      // K13r · La maqueta con analítica o sin ella: la que corresponde a lo que la empresa tiene encendido.
      const variante = sumied.analitica === 'no' ? 'sin_analitica' : 'con_analitica'
      const nombreMaqueta = `maqueta_17d_recibida_${variante}_${ancho}${duda ? '_duda' : ''}.html`
      // Los campos de un eje apagado en la empresa no salen en Sumied, a propósito (Julio, 05/12): no se comparan.
      const EJE_DE: Record<string, string> = { 'c2-1': 'local', 'c2-2': 'local', 'c2-3': 'marca', 'c2-4': 'marca', 'c2-5': 'plataforma', 'c2-6': 'plataforma' }
      const apagado = (campo: string) => !!EJE_DE[campo] && !sumied.ejes.includes(EJE_DE[campo])

      // La maqueta, al mismo tamaño.
      const m = await browser.newPage({ viewport: { width: ancho, height: alto } })
      await m.goto(`file://${MAQUETAS}/${nombreMaqueta}`)
      const maqueta = await medir(m, 'body', '.ficha', '.wt', '.hd', 'antes')

      // Casilla a casilla.
      const fallos: string[] = []
      const margen: string[] = []
      for (const [campo, v] of Object.entries(maqueta.campos)) {
        if (apagado(campo)) continue
        const s = sumied.campos[campo]
        if (!s) { fallos.push(`${campo}: falta en Sumied`); continue }
        const d = v.map((x, i) => s[i] - x)
        const texto = `${campo}: maqueta ${v.join(', ')} · Sumied ${s.join(', ')} (Δ izquierda ${d[0]}, arriba ${d[1]}, ancho ${d[2]}, alto ${d[3]})`
        if (d.some((x) => Math.abs(x) > MARGEN)) fallos.push(texto)
        else if (d.some((x) => x !== 0)) margen.push(texto)
      }
      // K13r · Los rótulos: el mismo texto, encima de su casilla, en su sitio.
      for (const [campo, rm] of Object.entries(maqueta.rotulos)) {
        if (!sumied.campos[campo] || apagado(campo)) continue   // la casilla que falta ya está arriba
        const rs = sumied.rotulos[campo]
        if (!rs) { fallos.push(`rótulo de ${campo} («${rm.texto}»): falta en Sumied`); continue }
        const d = rm.sitio.map((x, i) => rs.sitio[i] - x)
        const texto = `rótulo de ${campo}: maqueta «${rm.texto}» ${rm.sitio.join(', ')} · Sumied «${rs.texto}» ${rs.sitio.join(', ')} (Δ izquierda ${d[0]}, arriba ${d[1]})`
        const igual = (a: string) => a.replace(/\s+/g, '')
        if (igual(rs.texto) !== igual(rm.texto) || d.some((x) => Math.abs(x) > MARGEN)) fallos.push(texto)
        else if (d.some((x) => x !== 0)) margen.push(texto)
      }
      for (const campo of Object.keys(sumied.rotulos)) if (sumied.campos[campo] && maqueta.campos[campo] && !maqueta.rotulos[campo]) fallos.push(`rótulo de ${campo} («${sumied.rotulos[campo].texto}»): la maqueta no lleva`)
      const dAlto = sumied.alto === null || maqueta.alto === null ? null : sumied.alto - maqueta.alto
      if (dAlto === null) fallos.push('del título a «Visualización del asiento»: no se ha podido medir')
      else if (Math.abs(dAlto) > MARGEN) fallos.push(`del título a «Visualización del asiento»: maqueta ${maqueta.alto} · Sumied ${sumied.alto} (Δ ${dAlto})`)

      // Una al lado de la otra.
      fs.mkdirSync(DIR, { recursive: true })
      const fotoMaqueta = await m.screenshot()
      const fotoSumied = await page.screenshot()
      await m.close()
      const lado = await browser.newPage({ viewport: { width: ancho * 2 + 24, height: alto + 40 } })
      await lado.setContent(`<body style="margin:0;font:600 16px sans-serif;background:#fff"><div style="display:flex;gap:24px">
        <div><div style="height:32px;padding:6px 8px">Maqueta 17d${variante === 'sin_analitica' ? ' sin analítica' : ''} · ${ancho} × ${alto}${duda ? ' · con una duda' : ''}</div><img src="data:image/png;base64,${fotoMaqueta.toString('base64')}"></div>
        <div><div style="height:32px;padding:6px 8px">Sumied (staging) · ${ancho} × ${alto}${duda ? ' · con una duda' : ''}</div><img src="data:image/png;base64,${fotoSumied.toString('base64')}"></div>
      </div></body>`)
      await lado.screenshot({ path: `${DIR}/calco-${cual}.png` })
      await lado.close()

      console.log(`[K13 calco ${cual}] ficha maqueta ${maqueta.ficha} · Sumied ${sumied.ficha}; título→visualización maqueta ${maqueta.alto} · Sumied ${sumied.alto}`)
      for (const x of margen) console.log(`[K13 calco ${cual}] con margen · ${x}`)
      for (const x of fallos) console.log(`[K13 calco ${cual}] FUERA · ${x}`)
      resumen([
        `\n### Calco 17d${variante === 'sin_analitica' ? ' sin analítica' : ''} · ${ancho} × ${alto}${duda ? ' · con una duda' : ''}\n`,
        `Del título a «Visualización del asiento»: maqueta ${maqueta.alto} px · Sumied ${sumied.alto} px. Lado a lado: \`${DIR}/calco-${cual}.png\` (artefacto «capturas»).\n\n`,
        fallos.length ? `**Fuera del margen de ${MARGEN} px:**\n${fallos.map((x) => `- ${x}`).join('\n')}\n\n` : `Todas las casillas, dentro del margen de ${MARGEN} px.\n\n`,
        margen.length ? `Con margen (aunque sea pequeño):\n${margen.map((x) => `- ${x}`).join('\n')}\n` : '',
      ].join(''))

      expect(fallos, `a ${ancho} × ${alto}${duda ? ', con una duda' : ''}: las casillas fuera del margen de ${MARGEN} px`).toEqual([])
      expect(errores, 'errores de la página').toEqual([])
    })
  }
}
