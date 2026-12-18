// scripts/conta/erp10/prueba-rect1-99999.ts
//
// RECT1 (18/12) · Rectificativas, varios tipos de I.V.A. y recargo por la API de ERP10, con el MISMO código que usa la función
// (ClienteErp10 + mandarUna). Dos partes:
//   1 · SOLO LECTURA (siempre): cómo guarda ERP10 las emitidas de estimación de una empresa (LEER_EMPRESA, la actividad que sea):
//       por serie, cuántas, cuántas con FacturaRectificativa, en negativo, y los valores de TipoFactura y Clave340. Así se ve cómo
//       lleva ERP10 las rectificativas de la serie 2 que ya tiene. Nada se escribe en esa empresa: su cliente no tiene «escribir».
//   2 · EN LA EMPRESA DE PRUEBAS (99999, fijada aquí), solo con «escribir: si» Y «confirmar: 99999»: cuatro facturas inventadas (que
//       no son de nadie): una normal, su rectificativa en negativo, una con tres tipos (21, 10 y 0 %) y una con recargo. Cada una se lee
//       de vuelta y se compara (diferencias(), con los cuatro tramos, el recargo, TipoFactura y Clave340).
// Medido el 18/12 (run 50240904140): las de ERP10 llevan TipoFactura 1 y Clave340 1, y sus rectificativas (serie 2) van en negativo
// sin FacturaRectificativa; las cuatro inventadas entraron y se leyeron iguales.
// La salida son solo recuentos (scripts/conta/salida-segura.mjs).
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… ESCRIBIR=si CONFIRMAR=99999 npx tsx scripts/conta/erp10/prueba-rect1-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { mandarUna } from '../../../supabase/functions/_shared/erp10LibroApi.ts'
import type { LeidaLibro } from '../../../supabase/functions/_shared/erp10LibroIngresos.ts'

const EMPRESA = '99999'
const ESCRIBE = process.env.ESCRIBIR === 'si' && process.env.CONFIRMAR === EMPRESA
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const claves = { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password }
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const cliente = (cod: string, escribir: boolean) => new ClienteErp10({
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: el cliente de la lectura NO escribe (escribir: false).
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd, claves, lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }],
  codEmpresa: cod, almacen, escribir, pausaMs: 100,
})
const fallo = (err: unknown, pre: string) => {
  sal(`${pre}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${pre}.fallo.http`, st)
  sal(err instanceof Error && err.name === 'FrenoErp10' ? `${pre}.fallo.freno` : `${pre}.fallo.otro`, 1)
}

let bien = true

// ── 1 · Cómo guarda ERP10 sus rectificativas (solo lectura) ────────────────────────────────────────────────────────
if (LEER && /^\d{1,6}$/.test(LEER)) {
  console.log('@@ # rect1.lectura')
  try {
    const l = cliente(LEER, false)
    sal('entrar', !!(await l.asegurarToken()))
    const anio = new Date().getUTCFullYear()
    for (const ej of [anio, anio - 1]) {
      const filas = await l.todas<Record<string, unknown>>(`/api/facturasestimaciones/emitidas?$filter=${encodeURIComponent(`Ejercicio eq ${ej}`)}`)
      sal(`e${ej}.n`, filas.length)
      const porSerie = new Map<string, Record<string, unknown>[]>()
      for (const f of filas) { const s = String(f.NumeroFactura ?? '').split('/')[1] ?? 'x'; porSerie.set(/^\d{1,2}$/.test(s) ? s : 'x', [...(porSerie.get(/^\d{1,2}$/.test(s) ? s : 'x') ?? []), f]) }
      for (const [s, xs] of [...porSerie].sort()) {
        const p = `e${ej}.s${s}`
        sal(`${p}.n`, xs.length)
        sal(`${p}.rectificativa`, xs.filter((x) => x.FacturaRectificativa === true).length)
        sal(`${p}.total_negativo`, xs.filter((x) => Number(x.Total) < 0).length)
        sal(`${p}.base1_negativa`, xs.filter((x) => Number(x.Base1) < 0).length)
        sal(`${p}.no303`, xs.filter((x) => x.No303 === true).length)
        sal(`${p}.con_iva2`, xs.filter((x) => Number(x.Base2 ?? 0) !== 0).length)
        sal(`${p}.con_recargo`, xs.filter((x) => Number(x.CuotaRecargo1 ?? 0) !== 0).length)
        for (const campo of ['TipoFactura', 'Clave340'] as const) {
          const h = new Map<number, number>()
          for (const x of xs) { const v = Number(x[campo] ?? -1); h.set(Number.isInteger(v) ? v : -2, (h.get(Number.isInteger(v) ? v : -2) ?? 0) + 1) }
          for (const [v, n] of [...h].sort((a, b) => a[0] - b[0])) sal(`${p}.${campo.toLowerCase()}_${v < 0 ? `m${-v}` : v}`, n)
        }
      }
    }
  } catch (err) { fallo(err, 'lectura'); bien = false }
}

// ── 2 · Las cuatro inventadas en la 99999 ─────────────────────────────────────────────────────────────────────────
console.log(`@@ # rect1.escritura.${EMPRESA}`)
try {
  const erp10 = cliente(EMPRESA, ESCRIBE)
  sal('entrar', !!(await erp10.asegurarToken()))
  const e = await erp10.empresaAbierta(); sal('pruebas', e.pruebas)
  if (!ESCRIBE) { sal('solo_lectura', 1); process.exit(bien ? 0 : 1) }
  const hoy = new Date().toISOString().slice(0, 10)
  const sello = hoy.replaceAll('-', '').slice(2) + String(Date.now()).slice(-4)
  const base = (n: number, x: Partial<LeidaLibro>): LeidaLibro => ({
    id: `prueba-${n}`, entryId: null, serie: '1', numero: `RECT1-${sello}-${n}`, fecha: hoy, nif: '00000000T', nombre: 'CLIENTE DE PRUEBA SUMIED', grupo: '01',
    iva: [], retencion: null, base: 0, cuotas: 0, total: 0, descripcion: 'Prueba de Sumied (RECT1)', pdf: null, ...x,
  })
  const facturas: [string, LeidaLibro][] = [
    ['normal', base(1, { iva: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: { base: 10000, pct: 15, cuota: 1500 }, base: 10000, cuotas: 2100, total: 10600 })],
    ['rectificativa', base(2, { serie: '2', iva: [{ pct: 21, base: -10000, cuota: -2100 }], retencion: { base: -10000, pct: 15, cuota: -1500 }, base: -10000, cuotas: -2100, total: -10600, rectificativa: true })],
    ['tres_tipos', base(3, { iva: [{ pct: 21, base: 10000, cuota: 2100 }, { pct: 10, base: 5000, cuota: 500 }, { pct: 0, base: 3000, cuota: 0 }], base: 18000, cuotas: 2600, total: 20600 })],
    ['recargo', base(4, { iva: [{ pct: 21, base: 10000, cuota: 2100, recargoPct: 5.2, recargo: 520 }], base: 10000, cuotas: 2100, total: 12620, recargo: 520 })],
  ]
  const o = { actividad: 1, empresa: Number(EMPRESA), pdf: async () => null }
  for (const [nombre, x] of facturas) {
    const r = await mandarUna(erp10, x, o)
    sal(`${nombre}.escrita`, r.r.estado === 'escrita'); sal(`${nombre}.entro`, r.entro)
    if (r.r.estado !== 'escrita') { bien = false; if (r.r.motivo) { sal(`${nombre}.con_motivo`, r.r.motivo.length); const h = /\((\d{3})\)|contesta (\d{3})/.exec(r.r.motivo); if (h) sal(`${nombre}.http`, Number(h[1] ?? h[2])) } }
    // Las diferencias, una a una, por su nombre de campo (escrito aquí: no es un dato).
    for (const c of ['Base1', 'Base2', 'Base3', 'Cuota1', 'Cuota2', 'CuotaRecargo1', 'CuotaRetencion', 'Total', 'TipoFactura', 'Clave340', 'Fecha', 'GrupoIngresos']) {
      if (r.r.motivo?.includes(c)) sal(`${nombre}.difiere.${c.toLowerCase()}`, 1)
    }
    // Lo que ERP10 guarda de lo que no compara diferencias(): TipoFactura, Clave340 y RecargoEquivalencia.
    const v = await erp10.emitidasEstimacion({ ejercicio: Number(hoy.slice(0, 4)), actividad: 1, numeroFactura: x.numero, top: 1 })
    if (v[0]) {
      sal(`${nombre}.leida.tipofactura`, Number(v[0].TipoFactura ?? -1)); sal(`${nombre}.leida.clave340`, Number(v[0].Clave340 ?? -1))
      sal(`${nombre}.leida.rectificativa`, v[0].FacturaRectificativa === true); sal(`${nombre}.leida.recargo_eq`, v[0].RecargoEquivalencia === true)
      sal(`${nombre}.leida.total_negativo`, Number(v[0].Total) < 0)
    }
  }
  process.exit(bien ? 0 : 1)
} catch (err) {
  fallo(err, 'escritura')
  process.exit(1)
}
