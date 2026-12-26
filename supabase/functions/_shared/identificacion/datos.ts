// supabase/functions/_shared/identificacion/datos.ts
//
// Lo que un cliente nuevo dice de sí mismo para identificarse, como pide la Ley 10/2010 (art. 3, 4 y 5) y su reglamento (RD 304/2014, art. 6, 8,
// 9 y 10). Lo usan la página del cliente (src/publicas/identificacion.ts), la función de borde conta-identificacion y la revisión del despacho.
// Núcleo puro: tests/unit/modules/conta/crm/alta/datos.test.ts.
import { fecha } from '../renta/papeles.ts'

export interface Titular { nombre: string; nif: string; porcentaje: number | null; nacimiento: string; nacionalidad: string; residencia: string }
export interface Persona { nombre: string; nif: string; nacimiento: string; lugar: string; nacionalidad: string; caduca: string }
export interface Identificacion {
  tipo: 'persona' | 'empresa'
  /** El nombre legal y el NIF de quien contrata: la persona o la empresa. */
  nombre: string; nif: string
  /** Quien contrata, o quien firma por la empresa. */
  representante: Persona & { cargo: string }
  domicilio: string; telefono: string
  actividad: string
  /** Empresa: quién tiene más del 25 %. Vacío con sin_titulares: nadie, y entonces responden los administradores. */
  titulares: Titular[]; sin_titulares: boolean; administradores: string
  cuenta_propia: boolean | null; por_cuenta_de: string
  cargo_publico: boolean | null; cargo_publico_cual: string
}
export const VACIA: Identificacion = {
  tipo: 'persona', nombre: '', nif: '', representante: { nombre: '', nif: '', nacimiento: '', lugar: '', nacionalidad: 'España', caduca: '', cargo: '' }, domicilio: '', telefono: '', actividad: '',
  titulares: [], sin_titulares: false, administradores: '', cuenta_propia: null, por_cuenta_de: '', cargo_publico: null, cargo_publico_cual: '',
}

export type QuePapel = 'dni_delante' | 'dni_detras' | 'escrituras' | 'titular' | 'otro'
export const TITULO_PAPEL: Readonly<Record<QuePapel, string>> = {
  dni_delante: 'Documento de identidad, por delante', dni_detras: 'Documento de identidad, por detrás', escrituras: 'Escrituras o certificado del Registro Mercantil', titular: 'Documentos de los dueños', otro: 'Otros documentos',
}
export const esQuePapel = (x: unknown): x is QuePapel => typeof x === 'string' && Object.hasOwn(TITULO_PAPEL, x)

const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {})
// eslint-disable-next-line no-control-regex -- se quitan justo los caracteres de control
const texto = (x: unknown, tope: number) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, tope) : '')
export const limpiarNif = (x: unknown) => (typeof x === 'string' ? x.toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, 20) : '')
const siNo = (x: unknown) => (typeof x === 'boolean' ? x : null)

/** Lo que llega, limpio: solo lo que se pregunta y con su forma. Lo demás se tira. */
export function leerIdentificacion(x: unknown): Identificacion {
  const d = objeto(x), r = objeto(d.representante), empresa = d.tipo === 'empresa'
  const persona = { nombre: texto(r.nombre, 140), nif: limpiarNif(r.nif), nacimiento: fecha(r.nacimiento), lugar: texto(r.lugar, 120), nacionalidad: texto(r.nacionalidad, 60), caduca: fecha(r.caduca), cargo: empresa ? texto(r.cargo, 80) : '' }
  const titulares = empresa && Array.isArray(d.titulares) ? d.titulares.slice(0, 4).map((t): Titular => {
    const o = objeto(t), p = Number(o.porcentaje)
    return { nombre: texto(o.nombre, 140), nif: limpiarNif(o.nif), porcentaje: Number.isFinite(p) && p > 0 && p <= 100 ? Math.round(p * 100) / 100 : null, nacimiento: fecha(o.nacimiento), nacionalidad: texto(o.nacionalidad, 60), residencia: texto(o.residencia, 60) }
  }) : []
  return {
    tipo: empresa ? 'empresa' : 'persona', nombre: empresa ? texto(d.nombre, 200) : persona.nombre, nif: empresa ? limpiarNif(d.nif) : persona.nif, representante: persona,
    domicilio: texto(d.domicilio, 300), telefono: texto(d.telefono, 30), actividad: texto(d.actividad, 500), titulares, sin_titulares: empresa && d.sin_titulares === true, administradores: empresa ? texto(d.administradores, 500) : '',
    cuenta_propia: siNo(d.cuenta_propia), por_cuenta_de: d.cuenta_propia === false ? texto(d.por_cuenta_de, 300) : '', cargo_publico: siNo(d.cargo_publico), cargo_publico_cual: d.cargo_publico === true ? texto(d.cargo_publico_cual, 300) : '',
  }
}

const mal = (nif: string) => nif.length < 5 || !/\d/.test(nif)
/** Lo primero que falta y dónde, o null. `hoy`, AAAA-MM-DD. */
export function loQueFalta(d: Identificacion, papeles: readonly { que: string }[], hoy: string): { donde: string; frase: string } | null {
  const r = d.representante, tiene = (q: QuePapel) => papeles.some((p) => p.que === q), falta = (donde: string, frase: string) => ({ donde, frase })
  if (d.tipo === 'empresa') {
    if (d.nombre.length < 3) return falta('nombre', 'Escribe el nombre de la empresa, como sale en las escrituras.')
    if (mal(d.nif)) return falta('nif', 'Escribe el NIF de la empresa.')
  }
  if (r.nombre.length < 3) return falta('r.nombre', 'Escribe tu nombre y tus apellidos.')
  if (mal(r.nif)) return falta('r.nif', 'Escribe tu DNI o NIE.')
  if (!r.nacimiento || r.nacimiento > hoy) return falta('r.nacimiento', 'Escribe tu fecha de nacimiento.')
  if (!r.lugar) return falta('r.lugar', 'Escribe dónde naciste.')
  if (!r.nacionalidad) return falta('r.nacionalidad', 'Escribe tu nacionalidad.')
  if (!r.caduca) return falta('r.caduca', 'Escribe cuándo caduca tu documento de identidad.')
  if (r.caduca < hoy) return falta('r.caduca', 'Tu documento de identidad está caducado: hace falta uno en vigor.')
  if (d.tipo === 'empresa' && !r.cargo) return falta('r.cargo', 'Di qué cargo tienes en la empresa.')
  if (d.domicilio.length < 5) return falta('domicilio', d.tipo === 'empresa' ? 'Escribe el domicilio de la empresa.' : 'Escribe tu domicilio.')
  if (!tiene('dni_delante')) return falta('dni_delante', 'Falta la foto de tu documento de identidad.')
  if (d.actividad.length < 3) return falta('actividad', d.tipo === 'empresa' ? 'Cuenta a qué se dedica la empresa.' : 'Cuenta a qué te dedicas.')
  if (d.tipo === 'empresa') {
    if (!tiene('escrituras')) return falta('escrituras', 'Faltan las escrituras de la empresa.')
    if (!d.titulares.length && !d.sin_titulares) return falta('titulares', 'Di quién tiene más del 25 % de la empresa, o marca que nadie llega.')
    if (d.sin_titulares && !d.titulares.length && !d.administradores) return falta('administradores', 'Escribe quién administra la empresa.')
    for (const [i, t] of d.titulares.entries()) {
      if (t.nombre.length < 3 || mal(t.nif)) return falta(`titular-${i}`, 'Escribe el nombre y el DNI de cada dueño.')
      if (t.porcentaje === null || t.porcentaje <= 25) return falta(`titular-${i}`, `Pon qué parte tiene ${t.nombre}: solo cuentan los que pasan del 25 %.`)
      if (!t.nacimiento || t.nacimiento > hoy || !t.nacionalidad || !t.residencia) return falta(`titular-${i}`, `Completa los datos de ${t.nombre}.`)
    }
    if (d.titulares.reduce((s, t) => s + (t.porcentaje ?? 0), 0) > 100.01) return falta('titulares', 'Los porcentajes suman más de 100.')
  }
  if (d.cuenta_propia === null) return falta('cuenta_propia', 'Di si contratas para ti o para otra persona.')
  if (!d.cuenta_propia && !d.por_cuenta_de) return falta('cuenta_propia', 'Di para quién contratas.')
  if (d.cargo_publico === null) return falta('cargo_publico', 'Di si tú o alguien cercano tenéis un cargo público importante.')
  if (d.cargo_publico && !d.cargo_publico_cual) return falta('cargo_publico', 'Di quién tiene el cargo y cuál es.')
  return null
}

/** El riesgo que se propone al despacho, con sus motivos. No decide: quien revisa elige y escribe por qué. */
export function riesgoPropuesto(d: Identificacion): { riesgo: 'normal' | 'alto'; motivos: string[] } {
  const m: string[] = [], fuera = (x: string) => !!x && !/^espa(ñ|n)/i.test(x.trim())
  if (d.cargo_publico) m.push('Hay una persona con un cargo público, o cercana a ella.')
  if (d.cuenta_propia === false) m.push('Contrata por cuenta de otra persona.')
  if (d.titulares.some((t) => fuera(t.residencia))) m.push('Uno de los dueños vive fuera de España.')
  if (d.tipo === 'empresa' && d.sin_titulares) m.push('Nadie declara más del 25 % de la empresa.')
  return m.length ? { riesgo: 'alto', motivos: m } : { riesgo: 'normal', motivos: ['Nada de lo que ha contestado llama la atención.'] }
}
/** Cuándo volver a mirarlo. Con riesgo alto, cada año: lo pide el reglamento (RD 304/2014, art. 11). Lo demás lo fija cada despacho: aquí, una propuesta. */
export const ANOS_REVISION: Readonly<Record<'bajo' | 'normal' | 'alto', number>> = { alto: 1, normal: 3, bajo: 5 }
export function revisarEl(riesgo: 'bajo' | 'normal' | 'alto', hoy: string): string {
  const a = Number(hoy.slice(0, 4)) + ANOS_REVISION[riesgo], md = hoy.slice(5) === '02-29' ? '02-28' : hoy.slice(5)
  return `${a}-${md}`
}
