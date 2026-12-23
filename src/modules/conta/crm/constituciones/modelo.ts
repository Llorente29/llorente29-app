// src/modules/conta/crm/constituciones/modelo.ts
//
// CIR1 · El embudo «Constitución por CIRCE» (Julio, 22/12: «embudo con tablero propio»). El despacho prepara el DUE y el
// cliente lo firma con SU certificado (la FNMT: personal e intransferible, así que aquí no se guarda ni se pide el fichero).
// Vive en el objeto «tramite» del CRM, el mismo de la constitución traída de Bitrix24, con otra clave de embudo. Aquí,
// los pasos con sus días y sus puntos, los gastos previstos y las cuentas del tablero. Núcleo puro: se prueba sin base ni
// navegador (tests/unit/modules/conta/crm/constituciones/modelo.test.ts).
import type { Paso } from '@/modules/conta/crm/modelo'

export const OBJETO = 'tramite'
export const EMBUDO = 'constitucion_circe'
export const NOMBRE_EMBUDO = 'Constitución por CIRCE'
/** El embudo de la vía tradicional que creó la traída de Bitrix24 (BTAR). */
export const EMBUDO_ANTERIOR = 'constitucion'

export interface Punto { clave: string; texto: string }
export interface PasoCirce { clave: string; nombre: string; color: string; dias_max?: number; cierre?: 'ganado' | 'perdido'; puntos: readonly Punto[] }

const p = (clave: string, texto: string): Punto => ({ clave, texto })

/** Los pasos, en orden. Los nombres, colores y días se guardan en la base; los puntos se marcan en datos.hechos por su clave. */
export const PASOS: readonly PasoCirce[] = [
  { clave: 'datos', nombre: 'Datos y provisión', color: '#64748B', dias_max: 5, puntos: [
    p('dni', 'DNI o NIE de socios y administradores, y estado civil'),
    p('nombres', 'Hasta cinco nombres, por orden de preferencia'),
    p('actividad', 'Domicilio y actividades, con CNAE y epígrafe de IAE'),
    p('reparto', 'Capital, reparto entre socios y quién administra'),
    p('certificado', 'El cliente tiene su certificado electrónico personal'),
    p('provision', 'Provisión de fondos recibida en el banco'),
  ] },
  { clave: 'nombre', nombre: 'Nombre', color: '#0E7490', dias_max: 3, puntos: [
    p('nombre_pedido', 'Certificación pedida al Registro Mercantil Central, a nombre de un socio'),
    p('nombre_ok', 'Certificación favorable recibida'),
  ] },
  { clave: 'due', nombre: 'DUE y cita', color: '#2563EB', dias_max: 2, puntos: [
    p('estatutos', 'Estatutos elegidos: tipo o a medida'),
    p('due_relleno', 'DUE preparado y datos revisados por el cliente'),
    p('due_firmado', 'DUE firmado por el cliente con su certificado'),
    p('cita', 'Cita en notaría reservada'),
  ] },
  { clave: 'firma', nombre: 'Firma', color: '#7C3AED', dias_max: 7, puntos: [
    p('escritura', 'Escritura firmada'),
    p('titularidad', 'Acta de titularidad real firmada'),
    p('nif_provisional', 'NIF provisional recibido'),
  ] },
  { clave: 'registro', nombre: 'Registro Mercantil', color: '#B45309', dias_max: 10, puntos: [
    p('itp', 'ITP-AJD presentado (exento)'),
    p('defectos', 'Sin defectos, o defectos corregidos'),
    p('inscrita', 'Sociedad inscrita'),
  ] },
  { clave: 'altas', nombre: 'NIF definitivo y altas', color: '#C2410C', dias_max: 5, puntos: [
    p('nif_definitivo', 'NIF definitivo'),
    p('censal', 'Alta censal comprobada'),
    p('reta', 'Alta de autónomo del administrador, si le toca'),
    p('ccc', 'Código de cuenta de cotización, si habrá empleados'),
  ] },
  { clave: 'marcha', nombre: 'Puesta en marcha', color: '#4D7C0F', dias_max: 7, puntos: [
    p('certificado_empresa', 'Certificado electrónico de la sociedad'),
    p('iban', 'Cuenta bancaria abierta e IBAN recibido'),
    p('apoderar', 'Apoderamiento o colaboración social'),
    p('alta_sumied', 'Dada de alta como cliente en Sumied'),
  ] },
  { clave: 'entrega', nombre: 'Entrega', color: '#0F766E', dias_max: 3, puntos: [
    p('correo', 'Documentación y liquidación enviadas al cliente'),
    p('cobrada', 'Liquidación cobrada'),
  ] },
  { clave: 'terminada', nombre: 'Terminada', color: '#047857', cierre: 'ganado', puntos: [] },
  { clave: 'cancelada', nombre: 'Cancelada', color: '#B91C1C', cierre: 'perdido', puntos: [] },
]

/** Lo que guarda conta_crm_crear_embudo (sin los puntos, que son de la pantalla). */
export const PASOS_BASE = PASOS.map(({ clave, nombre, color, dias_max, cierre }) => ({ clave, nombre, color, ...(dias_max ? { dias_max } : {}), ...(cierre ? { cierre } : {}) }))

export const puntosDe = (clave: string): readonly Punto[] => PASOS.find((x) => x.clave === clave)?.puntos ?? []

/** A qué paso de este embudo pasa una constitución del anterior. Lo que en CIRCE ocurre solo va al paso donde se vigila. */
export const PASO_NUEVO: Record<string, string> = {
  denominacion: 'nombre', capital: 'datos', estatutos: 'due', notaria: 'firma', nif_provisional: 'firma', itp_ajd: 'registro',
  registro: 'registro', nif_definitivo: 'altas', alta_censal: 'altas',
}

export type Estatutos = 'tipo' | 'medida'
export interface DatosConstitucion {
  estatutos?: Estatutos
  capital?: number | null
  socio_empresa?: boolean
  contacto?: string
  hechos?: string[]
  [k: string]: unknown
}

export interface Constitucion {
  id: string; titulo: string; paso_id: string | null; paso_desde: string; creado_at: string; actualizado_at: string
  responsable_id: string | null; party_id: string | null; telefono: string | null; correo: string | null; datos: DatosConstitucion
}

/** El título en el CRM dice qué trámite es; en el tablero basta el nombre de la sociedad. */
export const PREFIJO = 'Constitución de '
export const nombreDe = (titulo: string) => (titulo.startsWith(PREFIJO) ? titulo.slice(PREFIJO.length) : titulo)

export interface Gastos { cent: number; provisionCent: number }

/**
 * Los gastos de terceros previstos, con IVA (estudio del 22/12): certificación del nombre 27,27 + acta de titularidad real
 * 76,57 (lo que costó un caso real) + notaría y Registro. 60 y 40 € con estatutos tipo y hasta 3.100 € de capital; 150 y
 * 100 € hasta 30.000 €. Con un socio empresa o más capital no hay tarifa fija: null.
 */
export function gastosPrevistos(d: Pick<DatosConstitucion, 'estatutos' | 'capital' | 'socio_empresa'>): Gastos | null {
  if (d.capital == null || d.socio_empresa || d.capital > 30_000) return null
  const fijo = 2_727 + 7_657
  if (d.estatutos === 'tipo' && d.capital <= 3_100) return { cent: fijo + 7_260 + 4_840, provisionCent: 40_000 }
  return { cent: fijo + 18_150 + 12_100, provisionCent: 60_000 }
}

/** «3.000,50» o «3000.50» → 3000.5; vacío → null; lo que no es un número mayor que cero → NaN. */
export function leerCapital(t: string): number | null {
  const v = t.replace(/[€\s]/g, '')
  if (!v) return null
  const n = Number(/,/.test(v) ? v.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(v) ? v.replace(/\./g, '') : v)
  return n > 0 ? n : NaN
}

export const hechosDe = (d: DatosConstitucion): string[] => (Array.isArray(d.hechos) ? d.hechos.filter((x): x is string => typeof x === 'string') : [])

/** Marca o desmarca un punto sin tocar los demás datos. */
export function conPunto(d: DatosConstitucion, clave: string, hecho: boolean): DatosConstitucion {
  const otros = hechosDe(d).filter((x) => x !== clave)
  return { ...d, hechos: hecho ? [...otros, clave] : otros }
}

/** Los puntos sin marcar de un paso (para avisar al pasar; no bloquea: hay casos en los que un punto no toca). */
export const pendientes = (d: DatosConstitucion, clave: string): Punto[] => {
  const h = new Set(hechosDe(d))
  return puntosDe(clave).filter((x) => !h.has(x.clave))
}

const DIA = 86_400_000
const diasDesde = (iso: string, hasta: number) => Math.max(0, Math.floor((hasta - new Date(iso).getTime()) / DIA))

export interface Tarjeta extends Constitucion { dias: number; parada: boolean; hechos: number; puntos: number }
export interface Columna { paso: Paso; tarjetas: Tarjeta[] }

/** Una columna por paso, en orden; dentro, primero la que más días lleva. */
export function columnas(pasos: readonly Paso[], fichas: readonly Constitucion[], ahora: Date): Columna[] {
  return [...pasos].sort((a, b) => a.orden - b.orden).map((paso) => {
    const suyos = puntosDe(paso.clave)
    return {
      paso,
      tarjetas: fichas.filter((f) => f.paso_id === paso.id).map((f) => {
        const dias = diasDesde(f.paso_desde, ahora.getTime())
        const h = new Set(hechosDe(f.datos))
        return { ...f, dias, parada: !paso.cierre && paso.dias_max != null && dias > paso.dias_max, hechos: suyos.filter((x) => h.has(x.clave)).length, puntos: suyos.length }
      }).sort((a, b) => b.dias - a.dias || a.titulo.localeCompare(b.titulo, 'es')),
    }
  })
}

export interface Cifras { abiertas: number; paradas: number; terminadas: number; mediaDias: number | null }

/** Lo de arriba. La media, desde que se abre hasta que llega a «Terminada»; null si aún no ha terminado ninguna. */
export function cifras(cols: readonly Columna[]): Cifras {
  const abiertas = cols.filter((c) => !c.paso.cierre).flatMap((c) => c.tarjetas)
  const fin = cols.filter((c) => c.paso.cierre === 'ganado').flatMap((c) => c.tarjetas)
  const total = fin.reduce((s, t) => s + diasDesde(t.creado_at, new Date(t.paso_desde).getTime()), 0)
  return { abiertas: abiertas.length, paradas: abiertas.filter((t) => t.parada).length, terminadas: fin.length, mediaDias: fin.length ? Math.round(total / fin.length) : null }
}

export const euros = (cent: number) => `${(cent / 100).toLocaleString('es-ES', { maximumFractionDigits: 0, useGrouping: 'always' })} €`
export const enDias = (n: number) => (n === 1 ? '1 día' : `${n} días`)
