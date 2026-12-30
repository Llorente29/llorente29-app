// supabase/functions/_shared/erp10Fecha.ts
//
// FEC1 (29/12) · CAMBIAR LA FECHA DE UN ASIENTO QUE YA ESTÁ EN ERP10, con su mismo número. Julio cierra por meses: el último día del
// mes, el banco y la contabilidad tienen que dar lo mismo, y había apuntes de octubre con fecha 01/11. La API no borra asientos, pero
// los corrige (PUT /api/apuntes/update, FRC2). Primero ERP10 y, solo si se vuelve a leer allí con la fecha nueva y las mismas
// cuentas, Sumied (conta_erp10_fecha_hecha): los dos quedan siempre iguales.
//
// Se cambia SOLO la fecha: las líneas que se mandan son las que ERP10 acaba de dar. Si allí no es el asiento de Sumied (otra fecha,
// otra cuenta, otro importe), no se toca. A la primera que no se pueda, se para: el resto espera a que alguien lo mire.

import type { Apunte } from './erp10Cliente.ts'
import { textoDiez } from './diezTexto.ts'

/** Lo que devuelve conta_erp10_fecha_pendientes: el asiento, su número de ERP10, sus dos fechas y sus cuentas netas en céntimos. */
export interface FechaPendiente {
  entry_id: string; company_id: string; account_id: string
  ejercicio: string; serie: string; documento: number
  antes: string; fecha: string
  netos: Record<string, number>
}
export interface AsientoConFecha {
  Ejercicio: string; Serie: string; Documento: number; Fecha: number; Descripcion?: string
  Detalles: { Linea: number; Cuenta: string; Debe: number; Haber: number; Descripcion?: string }[]
}
export interface PuertoFecha {
  leer(ejercicio: string, serie: string, documento: number): Promise<Apunte | null>
  corregir(ap: AsientoConFecha): Promise<void>
  hecha(entryId: string): Promise<void>
  /** `parar`: hay que mirarlo; si no, se vuelve a intentar en la pasada siguiente. */
  fallo(entryId: string, motivo: string, parar: boolean): Promise<void>
}
export interface ResumenFechas { hechas: number; paradas: number; otra_vez: number }

const dia = (iso: string) => Number(iso.slice(0, 10).replace(/-/g, ''))
const cent = (x: unknown) => Math.round(Number(x ?? 0) * 100)
const enPalabras = (n: unknown) => { const t = String(n ?? ''); return /^\d{8}$/.test(t) ? `${t.slice(6)}/${t.slice(4, 6)}/${t.slice(0, 4)}` : 'sin fecha' }

/** Las cuentas netas de un asiento de ERP10, en céntimos, sin las que quedan a cero. */
export function netosDe(a: Apunte): Record<string, number> {
  const m = new Map<string, number>()
  for (const l of a.Detalles ?? []) { const k = String(l.Cuenta ?? '').trim(); m.set(k, (m.get(k) ?? 0) + cent(l.Debe) - cent(l.Haber)) }
  return Object.fromEntries([...m].filter(([, n]) => n !== 0))
}
const mismas = (a: Record<string, number>, b: Record<string, number>) => {
  const ks = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...ks].every((k) => Number(a[k] ?? 0) === Number(b[k] ?? 0))
}

/** El mismo asiento con otra fecha: las líneas, tal cual las da ERP10. */
export function conOtraFecha(x: FechaPendiente, a: Apunte): AsientoConFecha {
  const que = (a as { Descripcion?: unknown }).Descripcion
  return {
    Ejercicio: x.ejercicio, Serie: x.serie, Documento: x.documento, Fecha: dia(x.fecha), ...(que ? { Descripcion: textoDiez(que) } : {}),
    Detalles: (a.Detalles ?? []).map((l, i) => {
      const d = (l as { Descripcion?: unknown }).Descripcion
      return { Linea: i + 1, Cuenta: String(l.Cuenta ?? '').trim(), Debe: cent(l.Debe) / 100, Haber: cent(l.Haber) / 100, ...(d ? { Descripcion: textoDiez(d) } : {}) }
    }),
  }
}

/** Uno: 'hecha', 'parada' (hay que mirarlo) u 'otra_vez' (ERP10 no contesta: no se sabe nada malo). */
export async function pasarFecha(x: FechaPendiente, p: PuertoFecha): Promise<'hecha' | 'parada' | 'otra_vez'> {
  const donde = `El asiento ${x.serie}/${x.documento} de ERP10`
  const parar = async (m: string) => { await p.fallo(x.entry_id, m, true); return 'parada' as const }
  const luego = async (m: string) => { await p.fallo(x.entry_id, m, false); return 'otra_vez' as const }
  const leer = () => p.leer(x.ejercicio, x.serie, x.documento).catch(() => null)
  const a = await leer()
  if (!a?.Detalles?.length) return luego(`${donde} no se ha podido leer.`)
  if (!mismas(netosDe(a), x.netos)) return parar(`${donde} no lleva las mismas cuentas que en Sumied: no se le cambia la fecha.`)
  if (Number(a.Fecha) !== dia(x.fecha)) {
    if (Number(a.Fecha) !== dia(x.antes)) return parar(`${donde} tiene allí fecha ${enPalabras(a.Fecha)}, y en Sumied ${enPalabras(dia(x.antes))}: no se toca.`)
    let corte = ''
    try { await p.corregir(conOtraFecha(x, a)) } catch (err) { corte = err instanceof Error ? err.message : String(err) }
    // Con un corte no se sabe si ha entrado: manda lo que diga ERP10 al volver a leerlo.
    const b = await leer()
    if (!b?.Detalles?.length) return luego(`${donde}: se ha pedido el cambio de fecha y no se ha podido volver a leer.${corte && ` ${corte}`}`)
    if (!mismas(netosDe(b), x.netos)) return parar(`${donde} ha cambiado de cuentas al cambiarle la fecha: hay que mirarlo en ERP10.`)
    if (Number(b.Fecha) !== dia(x.fecha)) return parar(`${donde} sigue con fecha ${enPalabras(b.Fecha)}: ERP10 no la ha cambiado.${corte && ` ${corte}`}`)
  }
  // ERP10 ya la tiene. Si Sumied no puede ahora (un candado, un corte), la pasada siguiente la encuentra allí cambiada y solo repite esto.
  try { await p.hecha(x.entry_id) } catch (err) { return luego(`${donde} ya tiene la fecha nueva y Sumied todavía no: ${err instanceof Error ? err.message : String(err)}`) }
  return 'hecha'
}

/** Los que tocan, de uno en uno y en orden. Si uno no se puede, los demás esperan. */
export async function pasarFechas(xs: readonly FechaPendiente[], puerto: (x: FechaPendiente) => Promise<PuertoFecha | null>, tope: () => boolean = () => false): Promise<ResumenFechas> {
  const r: ResumenFechas = { hechas: 0, paradas: 0, otra_vez: 0 }
  for (const x of xs) {
    if (tope()) break
    const p = await puerto(x)
    if (!p) break
    const q = await pasarFecha(x, p)
    if (q === 'hecha') { r.hechas++; continue }
    if (q === 'parada') r.paradas++; else r.otra_vez++
    break
  }
  return r
}
