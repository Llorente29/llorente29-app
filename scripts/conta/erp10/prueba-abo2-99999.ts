// scripts/conta/erp10/prueba-abo2-99999.ts
//
// ESP7 (22/12) · Los ABONOS DE PROVEEDOR (recibidas en negativo) en ERP10: cómo quedan los metidos a mano. SOLO LECTURA de LEER_EMPRESA:
//   · una sociedad (LEER_EMITIDAS = sus documentos de la serie 2): códigos, signos, si llevan rectificativa y su asiento, y cuántas
//     recibidas en negativo hay en los dos últimos meses (para no meter otra vez un abono que ya esté);
//   · un autónomo en estimación (LEER_EMITIDAS = Numeros de sus recibidas): los mismos códigos y signos.
// Nunca un importe, un nombre ni un número de factura: solo recuentos, códigos y signos (scripts/conta/salida-segura.mjs).
//   ERP10_PRUEBAS='{…}' LEER_EMPRESA=… LEER_EMITIDAS=… npx tsx scripts/conta/erp10/prueba-abo2-99999.ts

import { ClienteErp10 } from '../../../supabase/functions/_shared/erp10Cliente.ts'

const BASE = 'https://apicon.diezsoftware.com'
const LEER = String(process.env.LEER_EMPRESA ?? '').trim()
const DOCS = String(process.env.LEER_EMITIDAS ?? '').split(',').map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x > 0).slice(0, 6)
const EJ = new Date().getUTCFullYear()
const k = JSON.parse(process.env.ERP10_PRUEBAS || '{}') as Record<string, string>
for (const c of ['client_id', 'client_secret', 'username', 'password', 'nombre_bd']) if (!k[c]) { console.log(`@@ secreto.falta.${c} 1`); process.exit(1) }
if (!/^\d{1,6}$/.test(LEER)) { console.log('@@ falta.leer_empresa 1'); process.exit(1) }
const sal = (clave: string, valor: number | boolean) => console.log(`@@ ${clave.slice(0, 48)} ${typeof valor === 'boolean' ? (valor ? 1 : 0) : Math.trunc(valor)}`)
const quitar = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
const almacen = { leer: async () => null, guardar: async () => {}, caida: async () => {} }
const l = new ClienteErp10({
  // `pruebas: true` solo para que el NIF distinto no pare la lectura; el cliente no escribe.
  base: BASE, nombreBd: k.nombre_bd, claves: { client_id: k.client_id, client_secret: k.client_secret, username: k.username, password: k.password },
  lista: [{ companyId: 'x', codEmpresa: LEER, nif: 'B00000000', pruebas: true }], codEmpresa: LEER, almacen, escribir: false, pausaMs: 100,
})
type F = Record<string, unknown>
const una = (j: unknown): F | null => {
  const x = Array.isArray(j) ? j[0] : ((j as { Datos?: unknown[] })?.Datos ? (j as { Datos: unknown[] }).Datos[0] : j)
  return x && typeof x === 'object' ? x as F : null
}
const fallo = (err: unknown, pre: string) => { sal(`${pre}.fallo`, 1); const st = (err as { status?: number })?.status; if (typeof st === 'number') sal(`${pre}.fallo.http`, st) }

/** Los códigos y los signos de una factura; de lo demás, solo si lleva algo. */
function volcar(p: string, f: F) {
  for (const [c, v] of Object.entries(f)) {
    const n = `${p}.${quitar(c)}`
    if (v === null || v === undefined || v === '' || v === 0 || v === false) { if (/rectif/i.test(c)) sal(`${n}.vacio`, 1); continue }
    if (v === true) { sal(`${n}.si`, 1); continue }
    if (Array.isArray(v)) { sal(`${n}.filas`, v.length); continue }
    if (typeof v === 'object') continue
    if (/cuenta|cif|nif|nombre|direc|poblac|documento|codigo|numero/i.test(c)) { sal(`${n}.lleno`, 1); continue }
    if (/fecha/i.test(c)) { sal(`${n}.es_la_del_asiento`, String(v) === String(f.Fecha)); continue }
    if (typeof v === 'number') { const imp = /^(base|cuota|total|importe)/i.test(c); sal(`${n}.${imp ? 'signo' : 'es'}`, imp ? Math.sign(v) : v); continue }
    if (/^\d{1,2}$/.test(String(v))) { sal(`${n}.es`, Number(v)); continue }
    sal(`${n}.largo`, String(v).length)
  }
}

const par = una((await l.get<unknown>('/api/parametros')).json)
const tipo = Number(par?.TipoContabilidad ?? -1)
sal('tipo_contabilidad', tipo)
const libro = await l.get<{ ResultadosTotales?: number }>('/api/facturasestimaciones/emitidas?$top=1&$skip=0').catch(() => null)
const estimacion = libro?.status === 200

for (const doc of DOCS) {
  const p = `d${doc}`
  console.log(`@@ # leida.${doc}`)
  try {
    if (estimacion) {
      const f = (await l.recibidasEstimacion({ ejercicio: EJ, actividad: 2, numero: doc, top: 1 }))[0]
      sal(`${p}.esta`, !!f)
      if (f) volcar(p, f)
      continue
    }
    const r = await l.get<unknown>(`/api/facturas/factura/${EJ}/2/${doc}`)
    sal(`${p}.http`, r.status)
    const f = una(r.json)
    if (!f) continue
    volcar(p, f)
    for (const [i, a] of ((f.Apuntes as { Importe?: number }[] | undefined) ?? []).entries()) sal(`${p}.apunte${i + 1}.signo`, Math.sign(Number(a.Importe ?? 0)))
    const as = una((await l.get<unknown>(`/api/apuntes/asiento/${EJ}/2/${doc}`)).json)
    for (const x of ((as?.Detalles as { Cuenta?: string; Debe?: number; Haber?: number }[] | undefined) ?? [])) {
      const c = String(x.Cuenta ?? '').slice(0, 3)
      if (/^\d{3}$/.test(c)) { sal(`${p}.asiento.${c}.debe`, Math.sign(Number(x.Debe ?? 0))); sal(`${p}.asiento.${c}.haber`, Math.sign(Number(x.Haber ?? 0))) }
    }
  } catch (err) { fallo(err, p) }
}

if (!estimacion) {
  // ¿Hay ya algún abono metido en los dos últimos meses? Cuántas recibidas hay (serie 2) y cuántas van en negativo.
  console.log('@@ # negativas')
  for (const mes of [`${EJ}-11`, `${EJ}-12`]) {
    try {
      const fs = (await l.facturasDelMes(mes)).filter((f) => String(f.Serie) === '2')
      sal(`mes${mes.slice(5)}.recibidas`, new Set(fs.map((f) => f.Documento)).size)
      sal(`mes${mes.slice(5)}.negativas`, new Set(fs.filter((f) => Number(f.TotalFactura) < 0).map((f) => f.Documento)).size)
    } catch (err) { fallo(err, `mes${mes.slice(5)}`) }
  }
}
