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
        const mas = (c: string) => cuenta.set(c, (cuenta.get(c) ?? 0) + 1)
        const lineas: string[] = []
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
