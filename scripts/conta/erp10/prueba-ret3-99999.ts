// scripts/conta/erp10/prueba-ret3-99999.ts
//
// RET3 (26/12) · ¿Cómo guarda ERP10 las recibidas con la retención sobre parte de la base (la asesoría lleva el 15 %, sus extras no) y los
// alquileres al 19 %? Julio, 26/12: «¿eso no lo puedes hacer tú, por la API o de alguna forma? No se pueden quedar pendientes».
//   1 · SOLO LECTURA de varias empresas (LEER_EMPRESA, separadas por comas): sus recibidas con retención de este ejercicio y el anterior, por
//       TipoRetencion y %, y si su BaseRetencion es toda la base o parte. Solo códigos y recuentos: ni importes, ni N.I.F., ni nombres.
//   2 · EN LA EMPRESA DE PRUEBAS (99999, fijada aquí), solo con «escribir: si» Y «confirmar: 99999»: tres compras inventadas (15 % sobre parte, 19 % y
//       7 %) por el mismo código que usa la subida (mandarRecibida). Se leen de vuelta y se comparan; mandadas otra vez, no entran.
// La salida pasa por scripts/conta/salida-segura.mjs.
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=78,589 ESCRIBIR=si CONFIRMAR=99999 npx tsx scripts/conta/erp10/prueba-ret3-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'
import { mandarRecibida, porQueNoVaRecibida, type RecibidaLibro } from '../../../supabase/functions/_shared/erp10RecibidaApi.ts'

const EMPRESA = '99999'
const ACT = 1
const ESCRIBE = process.env.ESCRIBIR === 'si' && process.env.CONFIRMAR === EMPRESA
const LEER = String(process.env.LEER_EMPRESA ?? '').split(',').map((x) => x.trim()).filter((x) => /^\d{1,6}$/.test(x) && x !== EMPRESA)
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }

type Fila = Record<string, unknown>
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave.toLowerCase().replace(/[^a-z0-9_.]/g, '_').slice(0, 48)} ${Math.round(Number(valor))}`)
const num = (v: unknown) => (typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.')) || 0)
const cts = (v: unknown) => Math.round(num(v) * 100)
const vacio = (v: unknown) => v === null || v === undefined || v === '' || v === 0 || v === false || (typeof v === 'string' && (!v.trim() || v.trim() === '0'))
const cliente = (cod: string, escribir: boolean) => new ClienteErp10({
  // `pruebas: true` solo para que el NIF distinto no pare la lectura: el cliente que lee la otra empresa NO escribe.
  base: 'https://apicon.diezsoftware.com', nombreBd: k.nombre_bd, claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [{ companyId: 'x', codEmpresa: cod, nif: 'B00000000', pruebas: true }], codEmpresa: cod,
  almacen: { leer: async () => null, guardar: async () => {}, caida: async () => {} }, escribir, pausaMs: 150,
})
const fallo = (err: unknown, pre: string) => { sal(`${pre}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${pre}.fallo.http`, st) }
const hoy = new Date().toISOString().slice(0, 10)
const ej = Number(hoy.slice(0, 4))
let bien = true

// ── 1 · Cómo las guarda el despacho ────────────────────────────────────────────────────────────────────────
const cuenta = new Map<string, number>()
const mas = (c: string) => cuenta.set(c, (cuenta.get(c) ?? 0) + 1)
for (const cod of LEER) {
  try {
    const l = cliente(cod, false); await l.asegurarToken()
    for (const e of [ej - 1, ej]) {
      const filas = (await l.todas<Fila>(`/api/facturasestimaciones/recibidas?$filter=${encodeURIComponent(`Ejercicio eq ${e}`)}&$orderby=Numero`)).filter((f) => cts(f.CuotaRetencion) !== 0)
      sal(`lee.e${cod}.${e}`, filas.length)
      for (const f of filas) {
        const b = cts(f.BaseRetencion), t = cts(f.TotalBases), q = cts(f.CuotaRetencion), p = num(f.PorcentajeRetencion)
        const k = `t${num(f.TipoRetencion)}.p${String(p).replace('.', '_')}.${b === t ? 'toda' : Math.abs(b) < Math.abs(t) ? 'parte' : 'mas'}`
        mas(`${k}.n`)
        if (Math.abs(q - Math.round((b * p) / 100)) <= 1) mas(`${k}.cuota_bien`)
        if (cts(f.Total) === t + cts(f.TotalCuota) - q) mas(`${k}.total_bien`)
        if (num(f.GrupoGastos2)) mas(`${k}.dos_grupos`)
        if (cts(f.Base2)) mas(`${k}.dos_bases`)
        if (e === ej && k.includes('p19.')) { mas(`${k}.grupo_${num(f.GrupoGastos)}`); for (const [c, v] of Object.entries(f)) if (!vacio(v)) mas(`c19.${c}`) }
        if (k.endsWith('.parte')) for (const [c, v] of Object.entries(f)) if (!vacio(v)) mas(`cp.${c}`)
      }
    }
  } catch (err) { fallo(err, `lee.e${cod}`); bien = false }
}
for (const [c, n] of [...cuenta].sort()) sal(c, n)

// ── 2 · Tres compras inventadas en la 99999 ─────────────────────────────────────────────────────────────────────
sal('escribe', ESCRIBE)
if (ESCRIBE) {
  try {
    const erp10 = cliente(EMPRESA, true); await erp10.asegurarToken()
    const sello = hoy.replaceAll('-', '').slice(2)
    const max = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, top: 1 })
    let siguiente = Math.max(0, ...max.map((f) => Number(f.Numero) || 0)) + 1
    const pruebas = [
      ['parte', '14', 9000, { base: 7000, pct: 15, cuota: 1050 }],
      ['alquiler', '12', 10000, { base: 10000, pct: 19, cuota: 1900 }],
      ['siete', '14', 20000, { base: 20000, pct: 7, cuota: 1400 }],
    ] as const
    for (const [nombre, grupo, base, retencion] of pruebas) {
      const r: RecibidaLibro = {
        id: `prueba-${nombre}`, numeroLibro: siguiente++, fecha: hoy, proveedor: { nombre: 'PROVEEDOR DE PRUEBA SUMIED', nif: '00000000T' }, numeroFactura: `RET3-${sello}-${nombre.toUpperCase()}`,
        grupo, concepto: 'Prueba de Sumied (RET3)', tramos: [{ pct: 21, base, cuota: Math.round(base * 0.21) }], retencion: { ...retencion }, tipo: 1,
      }
      if (porQueNoVaRecibida(r)) { sal(`${nombre}.no_va`, 1); continue }
      const a = await mandarRecibida(erp10, r, { actividad: ACT, empresa: Number(EMPRESA), pdf: async () => null })
      sal(`${nombre}.escrita`, a.r.estado === 'escrita'); sal(`${nombre}.ya_estaba`, a.r.estado === 'ya_estaba')
      if (a.r.estado !== 'escrita' && a.r.estado !== 'ya_estaba') { bien = false; sal(`${nombre}.mal`, 1) }
      const v = await erp10.recibidasEstimacion({ ejercicio: ej, actividad: ACT, numeroFactura: r.numeroFactura, nif: r.proveedor.nif, top: 2 })
      sal(`${nombre}.filas`, v.length)
      if (v.length !== 1) { bien = false; continue }
      const f = v[0]
      sal(`${nombre}.tipo`, num(f.TipoRetencion)); sal(`${nombre}.pct`, num(f.PorcentajeRetencion))
      const ok = cts(f.BaseRetencion) === retencion.base && cts(f.CuotaRetencion) === retencion.cuota && cts(f.TotalBases) === base && cts(f.Total) === base + Math.round(base * 0.21) - retencion.cuota && num(f.PorcentajeRetencion) === retencion.pct
      sal(`${nombre}.importes_bien`, ok); if (!ok) bien = false
      const otra = await mandarRecibida(erp10, { ...r, numeroLibro: siguiente }, { actividad: ACT, empresa: Number(EMPRESA), pdf: async () => null })
      sal(`${nombre}.otra_vez_no_entra`, otra.r.estado === 'ya_estaba'); if (otra.r.estado !== 'ya_estaba') bien = false
    }
  } catch (err) { bien = false; fallo(err, 'escribir') }
}
sal('todo_bien', bien)
process.exit(bien ? 0 : 1)
