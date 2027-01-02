// supabase/functions/_shared/drive/aPunto.ts
//
// MIG1 · La carpeta de Drive de un cliente que entra desde ERP10, y qué se lee de ella. Puro: sin red ni base (tests/conta/mig1/).
// La carpeta es la que ya tiene apuntada, la que lleva su NIF en el nombre o la que se llama igual que él, con las palabras en
// cualquier orden («PÉREZ GIL, ANA» = «Ana Pérez Gil»). Ante la duda, ninguna: leer la de otro mezclaría dos contabilidades.

import { nifLimpio, normalizarNombre, type SubcarpetaDrive } from './guardar.ts'

export type PorBuscar = { company_id: string; account_id: string; madre: string; party_id: string | null; nombre: string; nif: string | null; apuntada: string | null; homonimo: boolean }
export type Buscada = { carpetas: { id: string; nombre: string }[]; dudosa: string | null }

const palabras = (s: string) => normalizarNombre(s).split(' ').filter(Boolean).sort().join(' ')

export function buscarParaLeer(hijas: readonly SubcarpetaDrive[], c: PorBuscar): Buscada {
  const de = (h: SubcarpetaDrive) => ({ id: h.id, nombre: h.name })
  const nif = nifLimpio(c.nif)
  const halladas = new Map<string, { id: string; nombre: string }>()
  if (c.apuntada) halladas.set(c.apuntada, { id: c.apuntada, nombre: hijas.find((h) => h.id === c.apuntada)?.name ?? c.nombre })
  const porNif = nif.length >= 8 ? hijas.filter((h) => nifLimpio(h.name).includes(nif)) : []
  for (const h of porNif) halladas.set(h.id, de(h))
  if (halladas.size) return { carpetas: [...halladas.values()], dudosa: null }

  // Por nombre, con dos palabras o más, y nunca una carpeta que lleve el NIF de otro.
  const clave = palabras(c.nombre)
  if (clave.split(' ').length < 2) return { carpetas: [], dudosa: null }
  const porNombre = hijas.filter((h) => palabras(h.name) === clave && !/\d{7}/.test(h.name))
  if (!porNombre.length) return { carpetas: [], dudosa: null }
  if (c.homonimo) return { carpetas: [], dudosa: 'Hay otro cliente que se llama igual: hace falta el NIF en el nombre de la carpeta.' }
  if (porNombre.length > 1) return { carpetas: [], dudosa: `Hay ${porNombre.length} carpetas con su nombre.` }
  return { carpetas: porNombre.map(de), dudosa: null }
}

const OTRO_PAPEL = /(nomina|seguros? social|\btc[12]\b|\bdni\b|\bnie\b|pasaporte|passport|\bmodelos?\b|contrato|escritura|poder notarial|certificado|vida laboral|\brenta (20)?\d\d\b|extracto|\bemitidas?\b)/
const CARPETA_DE_VENTAS = /\b(ventas?|ingresos?)\b/
/** CTL1 · Lo que Sumied saca de un ZIP lleva en el nombre la carpeta de dentro: «2026-12-06 correo - zip - VENTAS - F12.pdf». Sin la última parte, que es el fichero. */
const dentroDelZip = (nombre: string) => (/^\d{4}-\d\d-\d\d (correo|whatsapp) - /.test(nombre) ? nombre.split(' - ').slice(1, -1).join(' ') : '')
const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')

/** ¿Por qué no se lee este fichero de la carpeta entera de un cliente? null si se lee. Leer cuesta, y ahí hay de todo. */
export function porQueNoSeLee(f: { nombre: string; ruta: string }): string | null {
  const ruta = llano(f.ruta)
  return OTRO_PAPEL.test(ruta) || OTRO_PAPEL.test(llano(f.nombre)) || CARPETA_DE_VENTAS.test(ruta) || CARPETA_DE_VENTAS.test(llano(dentroDelZip(f.nombre)))
    ? 'Por su nombre o su carpeta no es una factura recibida: no se lee.' : null
}

// ── DSP1 · La carpeta de todos los clientes, compartida con el lector ───────

export interface EmpresaSinCarpeta { id: string; nombre: string; nif: string | null }
export interface CarpetaPropuesta { empresa: string; nombre: string; carpeta: { id: string; nombre: string } | null; porque: string | null }

/**
 * Qué subcarpeta es de cada empresa, con la misma regla que buscarParaLeer. Es una propuesta: la confirma una persona.
 * `ocupadas` son las que ya se leen para otra empresa. Una que encaja con dos no se propone para ninguna.
 */
export function repartirCarpetas(cuenta: string, madre: string, hijas: readonly SubcarpetaDrive[], empresas: readonly EmpresaSinCarpeta[], ocupadas: ReadonlySet<string>, todas: readonly string[]): CarpetaPropuesta[] {
  const veces = new Map<string, number>()
  for (const n of todas) veces.set(palabras(n), (veces.get(palabras(n)) ?? 0) + 1)
  const libres = hijas.filter((h) => !ocupadas.has(h.id))
  const halladas = empresas.map((e) => ({ e, b: buscarParaLeer(libres, { company_id: e.id, account_id: cuenta, madre, party_id: null, nombre: e.nombre, nif: e.nif, apuntada: null, homonimo: (veces.get(palabras(e.nombre)) ?? 0) > 1 }) }))
  const usos = new Map<string, number>()
  for (const { b } of halladas) for (const c of b.carpetas) usos.set(c.id, (usos.get(c.id) ?? 0) + 1)
  return halladas.map(({ e, b }) => {
    const nada = (porque: string) => ({ empresa: e.id, nombre: e.nombre, carpeta: null, porque })
    if (b.dudosa) return nada(b.dudosa)
    if (!b.carpetas.length) return nada('No hay ninguna carpeta con su NIF ni con su nombre.')
    if (b.carpetas.length > 1) return nada(`Hay ${b.carpetas.length} carpetas con su NIF.`)
    if (usos.get(b.carpetas[0].id)! > 1) return nada('La carpeta que se le parece encaja también con otra empresa.')
    return { empresa: e.id, nombre: e.nombre, carpeta: b.carpetas[0], porque: null }
  })
}
