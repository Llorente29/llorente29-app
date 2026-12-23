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
const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')

/** ¿Por qué no se lee este fichero de la carpeta entera de un cliente? null si se lee. Leer cuesta, y ahí hay de todo. */
export function porQueNoSeLee(f: { nombre: string; ruta: string }): string | null {
  const ruta = llano(f.ruta)
  return OTRO_PAPEL.test(ruta) || OTRO_PAPEL.test(llano(f.nombre)) || CARPETA_DE_VENTAS.test(ruta)
    ? 'Por su nombre o su carpeta no es una factura recibida: no se lee.' : null
}
