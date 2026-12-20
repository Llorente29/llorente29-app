// src/modules/conta/crm/equipo/montar.ts
//
// CRMORG5 · «Montar el organigrama» (crm/equipo/empezar), núcleo puro: lo que el asistente propone y el plan que se
// manda a conta_crm_montar (20261219T2130). Sin base ni navegador: tests/unit/modules/conta/crm/montar.test.ts.
//
// Tres pasos, sin Bitrix24 por defecto:
//   1. Tus áreas: las seis de una asesoría, ya marcadas. Se quitan o se añaden con un clic.
//   2. Quién está en cada área: cada persona, su área (una o varias) y la corona del jefe (uno por área).
//   3. Capacidad: se propone sola y se puede dejar.
// Con Bitrix24, y solo entonces, cada paso viene relleno: el área por el nombre de sus departamentos («Contabilidad» →
// Contable, «Dirección» → General), su gente y su jefe, y la capacidad por lo que llevaba.
//
// LA CAPACIDAD SUGERIDA (una sola regla, la del §4 del diseño):
//   con Bitrix24 y algo que llevaba en el área: lo que llevaba × 1,15, redondeado hacia arriba a la decena;
//   si no: clientes del área ÷ su gente × 1,15, redondeado hacia arriba a la decena.
//   Sin clientes en el área, ninguna (se deja vacía: el reparto no la necesita para empezar).

import { AREAS, NOMBRE_AREA, esArea, type Area } from '@/modules/conta/crm/equipo/organigrama'

/** Las seis de una asesoría, en el orden en que se piden (General primero: es el responsable por defecto). */
export const AREAS_ASESORIA: readonly Area[] = ['general', 'fiscal', 'contable', 'laboral', 'renta', 'mercantil']

export interface PersonaMontar {
  clave: string; persona_id: string | null; user_id: string | null; bitrix_id: string | null
  nombre: string | null; cargo: string | null; foto_ruta: string | null; con_acceso: boolean
  ultima_conexion: string | null
  bitrix_departamentos: string[]
  areas: { area: Area; papel: 'miembro' | 'apoyo' | null; capacidad: number | null }[]
  jefe_de: Area[]
  /** Clientes que llevaba en cada área (vigentes o propuestas sin descartar). */
  llevaba: Partial<Record<Area, number>>
  /** CRMORG5 B · Clientes DISTINTOS que lleva en todas sus áreas (un cliente en dos áreas cuenta una vez). Falta en bases sin la 2232. */
  clientes?: number
}

export interface DepartamentoBitrix { bitrix_id: string; nombre: string; jefe: string | null; corresponde_a: string | null; gente: number }

export interface DatosMontar {
  con_bitrix: boolean
  despacho: string | null
  clientes_por_area: Partial<Record<Area, number>>
  clientes_total: number
  equipos: { id: string; nombre: string; area: Area | null; responsable_id: string | null }[]
  bitrix: DepartamentoBitrix[]
  personas: PersonaMontar[]
  ultimo: { id: string; hecho_at: string; resumen: ResultadoMontar; deshecho_at: string | null } | null
}

export interface ResultadoMontar { id?: string; areas: number; personas: number; clientes: number; equipos_nuevos?: number; frase: string }

/** Lo que se va eligiendo. La capacidad, solo la que se ha cambiado a mano (la otra, la sugerida). */
export interface Borrador {
  areas: Area[]
  /** Por clave de persona: sus áreas y de cuáles es jefe. */
  gente: Record<string, { areas: Area[]; jefe_de: Area[] }>
  capacidad: Record<string, Partial<Record<Area, number | null>>>
  /** Con Bitrix24: a qué área va cada departamento suyo (null = fuera). */
  bitrix: Record<string, Area | null>
}

// ── El área por el nombre ────────────────────────────────────────────────────────────────────────────────────────

const sinTildes = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Palabras que delatan cada área en el nombre de un departamento, de la más segura a la menos. */
const PISTAS: readonly [Area, RegExp][] = [
  ['contable', /contab|contable|asientos|cuentas anuales/],
  ['laboral', /laboral|nomina|rrhh|recursos humanos|seguridad social|personal/],
  ['renta', /renta|irpf|patrimonio/],
  ['mercantil', /mercantil|societ|socied|juridic|legal|registro/],
  ['fiscal', /fiscal|impuesto|tribut|iva\b|hacienda/],
  ['general', /direcc|gerenc|general|administraci|recepcion|atencion|socios|comercial/],
]

/** «Contabilidad» → contable, «Dirección» → general. null si el nombre no dice nada. */
export function areaPorNombre(nombre: string | null | undefined): Area | null {
  if (!nombre) return null
  const n = sinTildes(nombre)
  for (const [a, re] of PISTAS) if (re.test(n)) return a
  return null
}

// ── La propuesta ─────────────────────────────────────────────────────────────────────────────────────────────────

const enOrden = (xs: Iterable<Area>): Area[] => { const s = new Set(xs); return AREAS_ASESORIA.filter((a) => s.has(a)) }

/** Lo que el asistente trae relleno. Si el organigrama ya está montado, lo de ahora; si no, con Bitrix24, lo suyo; si
 *  no, las seis áreas y nadie colocado. */
export function proponer(d: DatosMontar): Borrador {
  const yaMontado = d.personas.some((p) => p.areas.length > 0)
  const bitrix: Record<string, Area | null> = {}
  for (const b of d.bitrix) {
    const eq = b.corresponde_a ? d.equipos.find((e) => e.id === b.corresponde_a) : null
    bitrix[b.bitrix_id] = eq?.area ?? areaPorNombre(b.nombre) ?? areaPorNombre(eq?.nombre)
  }
  const gente: Borrador['gente'] = {}
  for (const p of d.personas) {
    if (yaMontado || !d.con_bitrix) {
      gente[p.clave] = { areas: enOrden(p.areas.map((a) => a.area).filter(esArea)), jefe_de: enOrden(p.jefe_de.filter(esArea)) }
    } else {
      const areas = enOrden(p.bitrix_departamentos.map((b) => bitrix[b]).filter((a): a is Area => !!a))
      gente[p.clave] = { areas, jefe_de: [] }
    }
  }
  // Los jefes de Bitrix24: el de cada departamento, en su área (uno por área: el primero).
  if (!yaMontado && d.con_bitrix) {
    const conJefe = new Set<Area>()
    for (const b of d.bitrix) {
      const a = bitrix[b.bitrix_id]
      if (!a || !b.jefe || conJefe.has(a)) continue
      const p = d.personas.find((x) => x.bitrix_id === b.jefe)
      if (!p) continue
      const g = gente[p.clave]
      if (!g.areas.includes(a)) g.areas = enOrden([...g.areas, a])
      g.jefe_de = enOrden([...g.jefe_de, a])
      conJefe.add(a)
    }
  }
  const usadas = new Set<Area>([
    ...Object.values(gente).flatMap((g) => g.areas),
    ...d.equipos.map((e) => e.area).filter((a): a is Area => !!a),
    ...(yaMontado ? [] : (Object.values(bitrix).filter(Boolean) as Area[])),
  ])
  const areas = yaMontado || (d.con_bitrix && usadas.size > 0) ? enOrden(usadas) : [...AREAS_ASESORIA]
  // La capacidad que ya tenía puesta, como si se hubiera cambiado a mano (no se pisa con la sugerida).
  const capacidad: Borrador['capacidad'] = {}
  for (const p of d.personas) for (const a of p.areas) {
    if (a.capacidad != null) (capacidad[p.clave] ??= {})[a.area] = a.capacidad
  }
  return { areas, gente, capacidad, bitrix }
}

// ── Cambios (cada clic del asistente) ────────────────────────────────────────────────────────────────────────────

/** Quitar o poner un área del despacho. Al quitarla, sale de cada persona, de su corona y de Bitrix24. */
export function alternarArea(b: Borrador, a: Area): Borrador {
  if (!b.areas.includes(a)) return { ...b, areas: enOrden([...b.areas, a]) }
  const gente = Object.fromEntries(Object.entries(b.gente).map(([k, g]) => [k, { areas: g.areas.filter((x) => x !== a), jefe_de: g.jefe_de.filter((x) => x !== a) }]))
  const bitrix = Object.fromEntries(Object.entries(b.bitrix).map(([k, x]) => [k, x === a ? null : x]))
  return { ...b, areas: b.areas.filter((x) => x !== a), gente, bitrix }
}

/** Poner o quitar a una persona en un área. Al quitarla, pierde también la corona de esa área. */
export function alternarPersonaArea(b: Borrador, clave: string, a: Area): Borrador {
  const g = b.gente[clave] ?? { areas: [], jefe_de: [] }
  const esta = g.areas.includes(a)
  const nueva = esta ? { areas: g.areas.filter((x) => x !== a), jefe_de: g.jefe_de.filter((x) => x !== a) } : { areas: enOrden([...g.areas, a]), jefe_de: g.jefe_de }
  return { ...b, gente: { ...b.gente, [clave]: nueva } }
}

/** La corona: un jefe por área. Ponérsela a una persona se la quita a quien la tuviera; si no estaba en el área, entra. */
export function alternarJefe(b: Borrador, clave: string, a: Area): Borrador {
  const g = b.gente[clave] ?? { areas: [], jefe_de: [] }
  if (g.jefe_de.includes(a)) return { ...b, gente: { ...b.gente, [clave]: { ...g, jefe_de: g.jefe_de.filter((x) => x !== a) } } }
  const gente = Object.fromEntries(Object.entries(b.gente).map(([k, x]) => [k, k === clave ? x : { ...x, jefe_de: x.jefe_de.filter((y) => y !== a) }]))
  gente[clave] = { areas: enOrden([...g.areas, a]), jefe_de: enOrden([...g.jefe_de, a]) }
  return { ...b, gente }
}

export function ponerCapacidad(b: Borrador, clave: string, a: Area, n: number | null): Borrador {
  return { ...b, capacidad: { ...b.capacidad, [clave]: { ...b.capacidad[clave], [a]: n } } }
}

export function ponerAreaBitrix(b: Borrador, bitrixId: string, a: Area | null): Borrador {
  return { ...b, bitrix: { ...b.bitrix, [bitrixId]: a } }
}

// ── Lo que se lee en pantalla ────────────────────────────────────────────────────────────────────────────────────

/** Redondeado hacia arriba a la decena, sin el error de la coma flotante (96 × 1,15 = 110,4 → 120; 100 × 1,15 → 120). */
export const aLaDecena = (x: number): number => Math.ceil(Math.round(x * 1000) / 10000) * 10

export const gentePorArea = (b: Borrador, a: Area): string[] => Object.entries(b.gente).filter(([, g]) => g.areas.includes(a)).map(([k]) => k)

export interface Sugerida { n: number | null; como: string }

/** La capacidad sugerida de una persona en un área, con su cuenta para enseñarla («96 × 1,15»). */
export function capacidadSugerida(d: DatosMontar, b: Borrador, clave: string, a: Area): Sugerida {
  const p = d.personas.find((x) => x.clave === clave)
  const llevaba = p?.llevaba[a] ?? 0
  if (d.con_bitrix && llevaba > 0) return { n: aLaDecena(llevaba * 1.15), como: `Llevaba ${llevaba} × 1,15` }
  const clientes = d.clientes_por_area[a] ?? 0
  const suGente = gentePorArea(b, a).length
  if (clientes > 0 && suGente > 0) {
    return { n: aLaDecena((clientes / suGente) * 1.15), como: `${clientes} ${clientes === 1 ? 'cliente' : 'clientes'} ÷ ${suGente} × 1,15` }
  }
  return { n: null, como: 'Sin clientes en el área todavía' }
}

/** La capacidad que se manda: la puesta a mano, o la sugerida. */
export function capacidadDe(d: DatosMontar, b: Borrador, clave: string, a: Area): number | null {
  const puesta = b.capacidad[clave]
  if (puesta && a in puesta) return puesta[a] ?? null
  return capacidadSugerida(d, b, clave, a).n
}

export const jefeDe = (b: Borrador, a: Area): string | null => Object.entries(b.gente).find(([, g]) => g.jefe_de.includes(a))?.[0] ?? null

export interface ResumenPaso { areas: number; colocadas: number; sinArea: number; sinJefe: Area[] }

export function resumenBorrador(d: DatosMontar, b: Borrador): ResumenPaso {
  const colocadas = d.personas.filter((p) => (b.gente[p.clave]?.areas.length ?? 0) > 0).length
  return { areas: b.areas.length, colocadas, sinArea: d.personas.length - colocadas, sinJefe: b.areas.filter((a) => !jefeDe(b, a)) }
}

// ── El plan ──────────────────────────────────────────────────────────────────────────────────────────────────────

export interface Plan {
  areas: Area[]
  personas: { clave: string; areas: { area: Area; capacidad: number | null }[]; jefe_de: Area[] }[]
  bitrix: { bitrix_id: string; area: Area }[]
}

/** Lo que se manda a conta_crm_montar. Van las personas colocadas y las que tenían áreas (para quitárselas). */
export function planDe(d: DatosMontar, b: Borrador): Plan {
  const personas = d.personas
    .filter((p) => (b.gente[p.clave]?.areas.length ?? 0) > 0 || p.areas.length > 0)
    .map((p) => {
      const g = b.gente[p.clave] ?? { areas: [], jefe_de: [] }
      const areas = g.areas.filter((a) => b.areas.includes(a))
      return { clave: p.clave, areas: areas.map((a) => ({ area: a, capacidad: capacidadDe(d, b, p.clave, a) })), jefe_de: g.jefe_de.filter((a) => areas.includes(a)) }
    })
  const bitrix = Object.entries(b.bitrix)
    .filter((e): e is [string, Area] => !!e[1] && b.areas.includes(e[1]))
    .map(([bitrix_id, area]) => ({ bitrix_id, area }))
  return { areas: [...b.areas], personas, bitrix }
}

export const nombreArea = (a: Area): string => NOMBRE_AREA[a]
export { AREAS }
