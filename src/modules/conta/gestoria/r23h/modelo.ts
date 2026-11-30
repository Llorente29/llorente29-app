// src/modules/conta/gestoria/r23h/modelo.ts
//
// R23h · «Datos de los clientes»: lo que la pantalla dice de lo que devuelve conta_clientes_datos (la 0701), en palabras
// de todos los días. Sin red ni React: así se prueba con datos inventados.

export type Campo = 'nombre' | 'nif' | 'tipo' | 'calle' | 'cp' | 'ciudad' | 'provincia' | 'correo' | 'telefono' | 'codigo_cegid'
export type Estado = 'bien' | 'solo' | 'mirar'
export type Fuente = 'qbo' | 'bitrix' | 'cegid' | 'gocardless' | 'cartociudad'

export interface Dato {
  campo: Campo
  ficha: string | null
  fuentes: Partial<Record<Fuente, string | null>>
  coinciden: boolean
  propuesta: string | null
  fuente: string | null
  porque: string
  ojo: string | null
  opciones: string[]
  estado: Estado
}
export interface Cliente { partyId: string; codigo: number | null; nombre: string; seFactura: boolean; estado: Estado; notaNombre: string | null; datos: Dato[] }
export interface Resumen { total: number; bien: number; solos: number; mirar: number; datosSolos: number; porCampo: Partial<Record<Campo, number>> }
export interface DatosClientes { resumen: Resumen; clientes: Cliente[]; bitrix: { copiar: boolean; porque: string } }

export const CAMPOS: Campo[] = ['nombre', 'nif', 'tipo', 'calle', 'cp', 'ciudad', 'provincia', 'correo', 'telefono', 'codigo_cegid']
export const NOMBRE_CAMPO: Record<Campo, string> = {
  nombre: 'Nombre fiscal', nif: 'NIF', tipo: 'Persona o sociedad', calle: 'Calle', cp: 'Código postal', ciudad: 'Ciudad', provincia: 'Provincia',
  correo: 'Correo', telefono: 'Teléfono', codigo_cegid: 'Código de cliente en Cegid',
}
/** En plural, para «qué cambia» de la confirmación. */
const PLURAL: Record<Campo | 'notas', [string, string]> = {
  nombre: ['nombre fiscal', 'nombres fiscales'], nif: ['NIF', 'NIF'], tipo: ['persona o sociedad', 'personas o sociedades'], calle: ['calle', 'calles'],
  cp: ['código postal', 'códigos postales'], ciudad: ['ciudad', 'ciudades'], provincia: ['provincia', 'provincias'], correo: ['correo', 'correos'],
  telefono: ['teléfono', 'teléfonos'], codigo_cegid: ['código de Cegid', 'códigos de Cegid'], notas: ['nota en Observaciones', 'notas en Observaciones'],
}
export const NOMBRE_FUENTE: Record<Fuente, string> = { qbo: 'QBO', bitrix: 'Bitrix24', cegid: 'Cegid', gocardless: 'GoCardless', cartociudad: 'CartoCiudad (callejero del IGN)' }
export const ORDEN_FUENTES: Fuente[] = ['qbo', 'bitrix', 'cegid', 'gocardless', 'cartociudad']

/** El valor como se lee: el tipo, en palabras. */
export function valorVisto(campo: Campo, v: string | null): string {
  if (v === null || v === '') return '—'
  if (campo === 'tipo') return v === 'company' ? 'Sociedad' : v === 'self_employed' ? 'Persona (autónomo)' : v === 'person' ? 'Persona (particular)' : v
  return v
}

const n = (x: number, uno: string, varios: string) => `${x.toLocaleString('es-ES')} ${x === 1 ? uno : varios}`

/** La línea de arriba: «N clientes bien · N se arreglan solos · N necesitan que lo mires». */
export function lineaResumen(r: Resumen): { bien: string; solos: string; mirar: string } {
  return {
    bien: n(r.bien, 'cliente bien', 'clientes bien'),
    solos: `${r.solos.toLocaleString('es-ES')} se ${r.solos === 1 ? 'arregla solo' : 'arreglan solos'}`,
    mirar: `${r.mirar.toLocaleString('es-ES')} ${r.mirar === 1 ? 'necesita' : 'necesitan'} que lo mires`,
  }
}

/** La confirmación de «Aplicar los que se arreglan solos»: cuántos, en cuántos clientes y qué cambia, campo a campo. */
export function confirmacion(d: DatosClientes): { titulo: string; lineas: string[]; aviso: string } | null {
  const r = d.resumen
  if (!r.datosSolos) return null
  const conDatos = d.clientes.filter((c) => c.datos.some((x) => x.estado === 'solo')).length
  const notas = d.clientes.filter((c) => c.notaNombre && c.datos.some((x) => x.campo === 'nombre' && x.estado === 'solo')).length
  const lineas = CAMPOS.filter((c) => (r.porCampo[c] ?? 0) > 0).map((c) => {
    const k = r.porCampo[c] ?? 0
    return `${k.toLocaleString('es-ES')} ${k === 1 ? PLURAL[c][0] : PLURAL[c][1]}`
  })
  if (notas) lineas.push(`${notas.toLocaleString('es-ES')} ${notas === 1 ? PLURAL.notas[0] : PLURAL.notas[1]} (lo de entre paréntesis del nombre de Bitrix24)`)
  return {
    titulo: `Se van a escribir ${n(r.datosSolos, 'dato', 'datos')} en ${n(conDatos, 'ficha de cliente', 'fichas de clientes')}`,
    lineas,
    aviso: 'Solo lo que coincide entre las fuentes o sigue las reglas aprobadas. Lo que hay que mirar no se toca. Cada cambio queda apuntado con quién, cuándo, de dónde sale y lo que había antes.',
  }
}

/** Lo que se ve de un cliente en la lista: los datos que hay que mirar primero, luego los que se arreglan solos. */
export function datosParaMirar(c: Cliente): Dato[] {
  const orden: Record<Estado, number> = { mirar: 0, solo: 1, bien: 2 }
  return [...c.datos].sort((a, b) => orden[a.estado] - orden[b.estado] || CAMPOS.indexOf(a.campo) - CAMPOS.indexOf(b.campo))
}

/** Las opciones para elegir de un dato: la propuesta, las de sus fuentes y lo que ya tiene la ficha, sin repetir. */
export function opcionesDe(d: Dato): { valor: string; de: string }[] {
  const vistos = new Map<string, string>()
  const poner = (v: string | null | undefined, de: string) => { const t = (v ?? '').trim(); if (t && !vistos.has(t)) vistos.set(t, de) }
  poner(d.propuesta, d.fuente ? `Propuesta (${d.fuente})` : 'Propuesta')
  for (const o of d.opciones) poner(o, 'Opción')
  if (d.campo !== 'calle' && d.campo !== 'cp' && d.campo !== 'ciudad' && d.campo !== 'provincia') for (const f of ORDEN_FUENTES) poner(d.fuentes[f], NOMBRE_FUENTE[f])
  poner(d.ficha, 'Lo que tiene la ficha')
  return [...vistos.entries()].map(([valor, de]) => ({ valor, de }))
}

/** De qué fuente se apunta una opción elegida (para el apunte). */
export function fuenteDeOpcion(d: Dato, valor: string): string {
  if (valor === d.propuesta && d.fuente) return d.fuente
  for (const f of ORDEN_FUENTES) if ((d.fuentes[f] ?? '').trim() === valor) return NOMBRE_FUENTE[f]
  if (valor === d.ficha) return 'La ficha de Sumied'
  return 'Opción'
}
