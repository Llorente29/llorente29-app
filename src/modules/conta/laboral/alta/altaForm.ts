// src/modules/conta/laboral/alta/altaForm.ts
//
// ALT1b · La lógica de la pantalla «Dar de alta», sin React: el borrador, de dónde sale la clave del contrato, qué se manda a
// lab_alta_guardar y qué faltaría. Los avisos y lo imposible los calcula la base (ALT1a); aquí solo lo que hace falta para
// que el formulario no mande a ciegas y enseñe el resumen.

export type TipoContrato = 'indefinido' | 'temporal' | 'formativo'
export type Formativo = 'alternancia' | 'practica'
export type Motivo = 'imprevisible' | 'previsible'
export type Jornada = 'completa' | 'parcial'
export type PeriodoSalario = 'mes' | 'ano'

export interface Borrador {
  empresa: string
  centro: string
  /** Sin centro en la empresa: el nombre del que se crea («Sede») y su dirección. */
  centroNuevo: string
  centroDireccion: string
  // 1 · Quién es
  nombre: string; nif: string; nacimiento: string; sexo: string; nacionalidad: string; naf: string
  domicilio: string; cp: string; poblacion: string; provincia: string; telefono: string; correo: string; nivelFormativo: string
  // 2 · Contrato
  tipo: TipoContrato; formativo: Formativo; motivo: Motivo | ''; claveOtra: string
  jornada: Jornada | ''; horasSemana: string; horasCompleta: string
  alta: string; fin: string; prueba: string; cno: string; cuentaCotizacion: string
  // 3 · Puesto y salario
  convenio: string; categoria: string; puesto: string; grupo: string
  salario: string; periodo: PeriodoSalario; pagas: string; prorrateadas: '' | 'si' | 'no'
  // 4 · IRPF
  irpf: 'despues' | 'ahora'; situacionFamiliar: string; nifConyuge: string; tipoVoluntario: string
  // 5 · Cómo cobra
  pago: 'transferencia' | 'otra'; iban: string
}

export const VACIO: Borrador = {
  empresa: '', centro: '', centroNuevo: 'Sede', centroDireccion: '',
  nombre: '', nif: '', nacimiento: '', sexo: '', nacionalidad: '', naf: '',
  domicilio: '', cp: '', poblacion: '', provincia: '', telefono: '', correo: '', nivelFormativo: '',
  tipo: 'indefinido', formativo: 'alternancia', motivo: '', claveOtra: '',
  jornada: '', horasSemana: '', horasCompleta: '',
  alta: '', fin: '', prueba: '', cno: '', cuentaCotizacion: '',
  convenio: '', categoria: '', puesto: '', grupo: '',
  salario: '', periodo: 'mes', pagas: '', prorrateadas: '',
  irpf: 'despues', situacionFamiliar: '', nifConyuge: '', tipoVoluntario: '',
  pago: 'transferencia', iban: '',
}

// ───────── La clave del contrato ─────────
/** De tipo y jornada sale la clave del catálogo del SEPE. «Otra clave» la pisa. */
export function claveDe(b: Pick<Borrador, 'tipo' | 'formativo' | 'jornada' | 'claveOtra'>): string {
  if (b.claveOtra) return b.claveOtra
  if (b.jornada === '') return ''
  const parcial = b.jornada === 'parcial'
  if (b.tipo === 'indefinido') return parcial ? '200' : '100'
  if (b.tipo === 'temporal') return parcial ? '502' : '402'
  if (b.formativo === 'alternancia') return parcial ? '521' : '421'
  return parcial ? '520' : '420'
}
/** ¿La clave es de un temporal por circunstancias de la producción? (402 y 502: piden el motivo.) */
export const esProduccion = (clave: string): boolean => clave === '402' || clave === '502'

// ───────── Números y fechas ─────────
/** «1.234,56» o «1234.56» → número; null si no es un número. */
export function numeroDe(texto: string): number | null {
  const t = texto.trim().replace(/\s/g, '').replace(/€/g, '')
  if (t === '') return null
  const limpio = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : (/^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t)
  const n = Number(limpio)
  return Number.isFinite(n) ? n : null
}
const redondear = (n: number): number => Math.round(n * 100) / 100

// ───────── NIF/NIE (misma comprobación que la base) ─────────
const LETRAS = 'TRWAGMYFPDXBNJZSQVHLCKE'
export const normalizarNif = (t: string): string => t.toUpperCase().replace(/[^0-9A-Z]/g, '')
export function nifValido(texto: string): boolean {
  const n = normalizarNif(texto)
  let cuerpo: string
  if (/^[0-9]{8}[A-Z]$/.test(n)) cuerpo = n.slice(0, 8)
  else if (/^[XYZ][0-9]{7}[A-Z]$/.test(n)) cuerpo = `${'XYZ'.indexOf(n[0])}${n.slice(1, 8)}`
  else return false
  return LETRAS[Number(cuerpo) % 23] === n[8]
}

// ───────── Salario y pagas ─────────
export interface SalarioGuardado { importe: number; periodicidad: 'mes' | 'paga' }
/** Lo que se guarda y el bruto al año que resulta; null si falta algo para saberlo. */
export function salarioDe(b: Pick<Borrador, 'salario' | 'periodo' | 'pagas' | 'prorrateadas'>): { guardado: SalarioGuardado; anual: number | null } | null {
  const n = numeroDe(b.salario)
  if (n === null || n < 0) return null
  const pagas = Number(b.pagas) || null
  const prorrateadas = b.prorrateadas === 'si' || pagas === 12
  if (b.periodo === 'mes') {
    return { guardado: { importe: redondear(n), periodicidad: 'mes' }, anual: pagas ? redondear(n * (prorrateadas ? 12 : pagas)) : null }
  }
  // Al año: hace falta saber en cuántas pagas se reparte.
  if (!pagas) return null
  if (prorrateadas) return { guardado: { importe: redondear(n / 12), periodicidad: 'mes' }, anual: redondear(n) }
  return { guardado: { importe: redondear(n / pagas), periodicidad: 'paga' }, anual: redondear(n) }
}

/** Horas de la jornada completa: las escritas o, si el convenio da las horas al día, esas por cinco. */
export function horasCompletas(b: Pick<Borrador, 'horasCompleta'>, convenioHorasDia: number | null): number | null {
  const e = numeroDe(b.horasCompleta)
  if (e !== null && e > 0) return e
  return convenioHorasDia && convenioHorasDia > 0 ? redondear(convenioHorasDia * 5) : null
}
/** Coeficiente de una parcial: horas a la semana entre las de la completa. */
export function coeficiente(b: Pick<Borrador, 'horasSemana'>, completa: number | null): number | null {
  const h = numeroDe(b.horasSemana)
  return h !== null && h > 0 && completa ? Math.round((h / completa) * 10000) / 10000 : null
}

// ───────── Lo que obliga (lo mismo que pide la base) ─────────
export interface Fallo { campo: string; mensaje: string }
export function fallosDe(b: Borrador, convenioHorasDia: number | null): Fallo[] {
  const f: Fallo[] = []
  if (!b.empresa) f.push({ campo: 'empresa', mensaje: 'Falta la empresa.' })
  if (!b.nombre.trim()) f.push({ campo: 'nombre', mensaje: 'Falta el nombre.' })
  if (!b.nif.trim()) f.push({ campo: 'nif', mensaje: 'Falta el NIF.' })
  else if (!nifValido(b.nif)) f.push({ campo: 'nif', mensaje: 'El NIF no es válido: revisa los números y la letra.' })
  if (!b.alta) f.push({ campo: 'alta', mensaje: 'Falta la fecha de alta.' })
  if (b.fin && b.alta && b.fin < b.alta) f.push({ campo: 'fin', mensaje: 'El fin del contrato no puede ser anterior al alta.' })
  if (b.nacimiento && b.alta && b.nacimiento >= b.alta) f.push({ campo: 'nacimiento', mensaje: 'El nacimiento tiene que ser anterior al alta.' })
  if (!b.jornada) f.push({ campo: 'jornada', mensaje: 'Falta la jornada (completa o parcial).' })
  if (b.jornada === 'parcial') {
    const completa = horasCompletas(b, convenioHorasDia)
    if (numeroDe(b.horasSemana) === null) f.push({ campo: 'horasSemana', mensaje: 'Una jornada parcial necesita las horas a la semana.' })
    else if (!completa) f.push({ campo: 'horasCompleta', mensaje: 'Sin convenio, una jornada parcial necesita las horas de la jornada completa.' })
    else if ((numeroDe(b.horasSemana) ?? 0) >= completa) f.push({ campo: 'horasSemana', mensaje: 'Una jornada parcial tiene menos horas que la completa.' })
  }
  if (b.salario.trim() !== '' && salarioDe(b) === null) {
    f.push(numeroDe(b.salario) === null || (numeroDe(b.salario) ?? 0) < 0
      ? { campo: 'salario', mensaje: 'El salario es un importe, sin negativos.' }
      : { campo: 'pagas', mensaje: 'Para pasar un bruto anual a lo que cobra cada vez, di cuántas pagas son.' })
  }
  if (b.tipo === 'indefinido' && b.fin) f.push({ campo: 'fin', mensaje: 'Un contrato indefinido no tiene fecha de fin.' })
  if (b.prueba.trim() !== '' && !/^[0-9]{1,4}$/.test(b.prueba.trim())) f.push({ campo: 'prueba', mensaje: 'Los días de prueba son un número entero.' })
  return f
}

// ───────── Qué faltaría (el mismo reparto que lab_alta_falta) ─────────
export interface Falta { seguridadSocial: string[]; sepe: string[]; nomina: string[]; irpf: string[]; pago: string[] }
export function faltaDe(b: Borrador): Falta {
  const v = (t: string) => t.trim() === ''
  return {
    seguridadSocial: [v(b.naf) && 'afiliación', v(b.grupo) && 'grupo de cotización', v(b.cno) && 'ocupación', v(b.cuentaCotizacion) && 'cuenta de cotización', !b.alta && 'fecha de alta'].filter(Boolean) as string[],
    sepe: [v(b.nivelFormativo) && 'nivel formativo', v(b.poblacion) && 'municipio', v(b.domicilio) && 'domicilio'].filter(Boolean) as string[],
    nomina: [!b.convenio && 'convenio', v(b.categoria) && 'categoría', v(b.salario) && 'salario', !b.pagas && 'pagas'].filter(Boolean) as string[],
    irpf: b.irpf === 'ahora' && b.situacionFamiliar ? [] : ['modelo 145'],
    pago: b.pago === 'transferencia' && v(b.iban) ? ['IBAN'] : [],
  }
}
export const totalFalta = (f: Falta): number => f.seguridadSocial.length + f.sepe.length + f.nomina.length + f.irpf.length + f.pago.length

// ───────── Lo que se manda a lab_alta_guardar ─────────
const o = (t: string): string | undefined => (t.trim() === '' ? undefined : t.trim())
export interface Contexto { centroId: string | null; convenioHorasDia: number | null; reingreso?: boolean }

export function cargaDe(b: Borrador, c: Contexto): Record<string, unknown> {
  const completa = b.jornada === 'parcial' ? horasCompletas(b, c.convenioHorasDia) : null
  const sal = salarioDe(b)
  const clave = claveDe(b)
  const quitar = <T extends Record<string, unknown>>(x: T): T => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as T
  return quitar({
    empresa: b.empresa,
    centro: c.centroId ?? undefined,
    reingreso: c.reingreso ? true : undefined,
    nombre: b.nombre.trim(),
    nif: b.nif.trim(),
    nacimiento: o(b.nacimiento), sexo: o(b.sexo), nacionalidad: o(b.nacionalidad), naf: o(b.naf),
    domicilio: o(b.domicilio), cp: o(b.cp), poblacion: o(b.poblacion), provincia: o(b.provincia),
    telefono: o(b.telefono), correo: o(b.correo), nivel_formativo: o(b.nivelFormativo),
    iban: b.pago === 'transferencia' ? o(b.iban) : undefined,
    contrato: quitar({
      clave, fecha_alta: b.alta, fecha_fin: b.tipo === 'indefinido' ? undefined : o(b.fin), prueba_dias: o(b.prueba),
      motivo_temporal: esProduccion(clave) ? (b.motivo || undefined) : undefined,
    }),
    condicion: quitar({
      jornada: b.jornada,
      horas_semana: numeroDe(b.horasSemana) ?? undefined,
      horas_completa: completa && !c.convenioHorasDia ? completa : undefined,
      grupo_cotizacion: o(b.grupo), cno: o(b.cno), categoria: o(b.categoria), puesto: o(b.puesto),
      convenio_codigo: o(b.convenio), cuenta_cotizacion: o(b.cuentaCotizacion),
      pagas: b.pagas ? Number(b.pagas) : undefined,
      pagas_prorrateadas: b.prorrateadas === '' ? undefined : b.prorrateadas === 'si',
    }),
    salario: sal ? { importe: sal.guardado.importe, periodicidad: sal.guardado.periodicidad } : undefined,
    irpf: b.irpf === 'ahora' && b.situacionFamiliar
      ? quitar({ situacion_familiar: Number(b.situacionFamiliar), nif_conyuge: o(b.nifConyuge), tipo_voluntario_pct: numeroDe(b.tipoVoluntario) ?? undefined })
      : undefined,
  })
}

// ───────── Lo que se dice al acabar (regla 8) ─────────
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
export function fechaLarga(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-').map(Number)
  return `${d} de ${MESES[m - 1]} de ${a}`
}
interface FaltaBase { seguridad_social?: { nombre: string }[]; sepe?: { nombre: string }[]; nomina?: { nombre: string }[]; irpf?: { nombre: string }[]; pago?: { nombre: string }[]; total?: number }
export function resultadoDe(nombre: string, empresa: string, alta: string, hoy: string, falta: FaltaBase | null | undefined): string {
  const cuando = alta > hoy ? `empieza el ${fechaLarga(alta)}` : `está de alta desde el ${fechaLarga(alta)}`
  const lista = (x?: { nombre: string }[]) => (x ?? []).map((y) => y.nombre.toLowerCase()).join(', ')
  const ss = lista(falta?.seguridad_social)
  const base = `${nombre} ${cuando} en ${empresa}.`
  return ss ? `${base} Falta para la Seguridad Social: ${ss}.` : `${base} Para la Seguridad Social no falta nada.`
}
