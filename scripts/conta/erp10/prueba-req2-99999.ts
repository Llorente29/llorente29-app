// scripts/conta/erp10/prueba-req2-99999.ts
//
// REQ2 (21/12) · ¿Cómo lleva ERP10 el recargo de equivalencia de un autónomo? SOLO LECTURA, sin importes, NIF ni textos (el
// repositorio es público). Por ejercicio y libro (emitidas, recibidas) cuenta:
//   · documentos con recargo (la marca RecargoEquivalencia, o BaseRecargo/CuotaRecargo de algún tramo);
//   · tramos con recargo por «tipo de I.V.A. / tipo del recargo» (el del tramo, o recargo ÷ base) y si casa con las casillas de
//     Sumied (REQ1: 5,2 y 1,75 con el 21; 1,4 con el 10; 0,5 con el 4);
//   · rectificativas con recargo y su actividad (RecargoEquivalencia de la actividad).
// Y una HUELLA (sha-256, 16 hex) de «libro|trimestre|tipo|recargo|base|cuota del recargo» en céntimos, para casarla con Sumied.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… [EJERCICIOS=2025,2026] npx tsx scripts/conta/erp10/prueba-req2-99999.ts

import { createHash } from 'node:crypto'
import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { cajasRecargo } from '../../../supabase/functions/_shared/erp10Cuadre303.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const EJS = String(process.env.EJERCICIOS || '2025,2026').split(',').map((x) => Number(x.trim())).filter((x) => x >= 2000 && x <= 2100)
const sal = (clave: string, valor: number | string) => console.log(`@@ ${clave} ${typeof valor === 'string' ? valor : Math.trunc(valor)}`)

type Fila = Record<string, unknown>
const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? 0) || 0)
const cent = (v: unknown) => Math.round(num(v) * 100)
const si = (v: unknown) => v === true || v === 1 || v === '1' || v === 'true' || v === 'S'
const limpia = (k: string) => k.toLowerCase().replace(/[^a-z0-9_]/g, '_')
const huella = (lineas: string[]) => createHash('sha256').update([...lineas].sort().join('\n')).digest('hex').slice(0, 16)

if (!LEER || !/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const l = new ClienteErp10({
  base: BASE, nombreBd: k.nombre_bd,
  claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: este cliente NO escribe.
  lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
})

const leer = async (ruta: string): Promise<Fila[]> => {
  for (let intento = 1; ; intento++) {
    try { return await l.todas<Fila>(ruta) } catch (err) {
      if (intento >= 3) throw err
      await new Promise((r) => setTimeout(r, 5000 * intento))
    }
  }
}

let bien = true
try {
  sal('entrar', (await l.asegurarToken()) ? 1 : 0)
  try {
    const acts = await leer('/api/actividades?$orderby=Codigo')
    sal('actividades.n', acts.length)
    sal('actividades.con_recargo', acts.filter((a) => si(a.RecargoEquivalencia)).length)
  } catch { sal('actividades.fallo', 1) }
  for (const ej of EJS) {
    for (const [lib, ruta] of [['e', '/api/facturasestimaciones/emitidas'], ['r', '/api/facturasestimaciones/recibidas']] as const) {
      const p = `y${ej}.${lib}`
      try {
        const filas = await leer(`${ruta}?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}`)
        sal(`${p}.n`, filas.length)
        const cuenta = new Map<string, number>()
        const cuenta3 = new Map<string, number>()
        const mas = (c: string) => cuenta.set(c, (cuenta.get(c) ?? 0) + 1)
        const lineas: string[] = []
        // REQ3 (21/12) · Cómo guarda ERP10 una RECIBIDA de un minorista en recargo, frente a una corriente de la misma empresa: qué
        // suma su Total y su ImporteGasto (lo que va al gasto del 130), si lleva cuota de I.V.A. y de recargo, y los campos que
        // puedan decir «no deducible». Solo recuentos por clase («m» con la marca, «r» con recargo sin marca, «n» las demás).
        if (lib === 'r') {
          const claves = new Set<string>(); for (const f of filas) for (const k of Object.keys(f)) claves.add(k)
          for (const k of [...claves].sort()) sal(`${p}.k.${limpia(k)}`.slice(0, 48), 1)
          const raros = [...claves].filter((k) => /deduc|prorr|no303|clave340|tipooper|bienes|inversion|criterio|caja|exent|regimen|recargo/i.test(k) && !/^(CuotaRecargo|BaseRecargo|PorcentajeRecargo)\d$/.test(k))
          for (const f of filas) {
            const tr = [1, 2, 3, 4].map((i) => ({ b: cent(f[`Base${i}`]), c: cent(f[`Cuota${i}`]), r: cent(f[`CuotaRecargo${i}`]), pct: cent(f[`Iva${i}`]), pr: cent(f[`PorcentajeRecargo${i}`] ?? f[`Recargo${i}`]) }))
            const b = tr.reduce((s, t) => s + t.b, 0), c = tr.reduce((s, t) => s + t.c, 0), r = tr.reduce((s, t) => s + t.r, 0)
            const ret = cent(f.CuotaRetencion), tot = cent(f.Total)
            const g = [1, 2, 3, 4, 5].reduce((s, i) => s + cent(f[`ImporteGasto${i}`]), 0)
            const clase = si(f.RecargoEquivalencia) ? 'm' : r !== 0 ? 'r' : 'n'
            const q = `${p}.q.${clase}`
            const mas3 = (k: string) => { const kk = `${q}.${k}`.slice(0, 48); cuenta3.set(kk, (cuenta3.get(kk) ?? 0) + 1) }
            mas3('docs')
            mas3(`tipofactura${Math.trunc(num(f.TipoFactura))}`)
            mas3(c !== 0 ? 'iva_si' : 'iva_no'); mas3(r !== 0 ? 'rec_si' : 'rec_no')
            if (tr.some((t) => t.b !== 0 && t.pct !== 0 && t.c === 0)) mas3('tramo_pct_sin_cuota')
            if (tr.some((t) => t.b !== 0 && t.pct === 0)) mas3('tramo_sin_pct')
            if (tr.some((t) => t.b !== 0 && t.pct !== 0 && t.c !== 0 && t.r === 0 && t.pr === 0)) mas3('tramo_iva_sin_rec')
            if (tr.some((t) => t.pr !== 0)) mas3('pct_recargo_puesto')
            const cerca = (x: number, y: number) => Math.abs(x - y) <= 2
            mas3(`total.${cerca(tot, b + c + r - ret) ? 'bcr_ret' : cerca(tot, b + c - ret) ? 'bc_ret' : cerca(tot, b - ret) ? 'b_ret' : tot === 0 ? 'cero' : 'otro'}`)
            mas3(`gasto.${g === 0 ? 'cero' : cerca(g, b) ? 'base' : cerca(g, b + c + r) ? 'bcr' : cerca(g, b + c) ? 'bc' : cerca(g, b + r) ? 'br' : 'otro'}`)
            for (const k of raros) {
              const v = f[k]
              const val = typeof v === 'boolean' ? String(v) : typeof v === 'number' && Math.abs(v) <= 100 && Number.isInteger(v) ? (v < 0 ? `m${-v}` : `v${v}`) : typeof v === 'string' && /^[A-Za-z0-9]{0,3}$/.test(v) ? `t${v.toLowerCase()}` : v == null ? 'nulo' : 'x'
              mas3(`c.${limpia(k)}.${val}`)
            }
          }
        }
        for (const f of filas) {
          const tramos = [1, 2, 3, 4].map((i) => ({ base: cent(f[`Base${i}`]), pct: cent(f[`Iva${i}`]), recargo: cent(f[`CuotaRecargo${i}`]), baseRec: cent(f[`BaseRecargo${i}`]), pctRec: cent(f[`Recargo${i}`]) }))
          const con = si(f.RecargoEquivalencia) || tramos.some((t) => t.recargo !== 0 || t.baseRec !== 0)
          if (!con) continue
          mas('docs_con_recargo')
          if (si(f.RecargoEquivalencia)) mas('marca_recargo')
          if (num(f.TipoFactura) !== 0) mas(`tipofactura${Math.trunc(num(f.TipoFactura))}`)
          if (tramos.some((t) => t.base < 0)) mas('negativas')
          mas(`actividad${Math.trunc(num(f.Actividad))}`)
          const fe = String(f.Fecha ?? '').replace(/[^0-9]/g, '').slice(0, 8)
          const q = Math.floor((Number(fe.slice(4, 6)) - 1) / 3) + 1
          for (const t of tramos) {
            if (t.recargo === 0 && t.baseRec === 0) continue
            const caja = cajasRecargo({ base: t.base, pct: t.pct, recargo: t.recargo })
            mas(`tramo.iva${t.pct / 100}.rec${t.pctRec / 100}.${caja ? `casa_${caja[0]}` : 'no_casa'}`)
            if (t.baseRec !== 0 && t.baseRec !== t.base) mas('tramo.base_recargo_distinta')
            lineas.push(`${lib}|${q}|${t.pct}|${caja ? caja[0] : 'x'}|${t.base}|${t.recargo}`)
          }
        }
        for (const [c, n] of [...cuenta.entries()].sort()) sal(`${p}.${c}`, n)
        for (const [c, n] of [...cuenta3.entries()].sort()) sal(c, n)
        if (lineas.length) sal(`${p}.huella`, huella(lineas))
      } catch (err) {
        sal(`${p}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${p}.fallo.http`, st)
        bien = false
      }
    }
  }
} catch (err) {
  sal('fallo', 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal('fallo.http', st)
  bien = false
}
process.exit(bien ? 0 : 1)
