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

export interface Hijo { nacimiento: string; adopcion: string; discapacidad: string; ayuda: boolean; entero: boolean }
export interface Mayor { nacimiento: string; discapacidad: string; ayuda: boolean; conviven: string }
export const HIJO_VACIO: Hijo = { nacimiento: '', adopcion: '', discapacidad: '', ayuda: false, entero: false }
export const MAYOR_VACIO: Mayor = { nacimiento: '', discapacidad: '', ayuda: false, conviven: '' }

export type SiNo = '' | 'si' | 'no'
export interface Bonificacion { texto: string; desde: string }
export interface Concepto { nombre: string; importe: string; periodicidad: 'mes' | 'paga' }
/** Las horas de un día: mañana (md–mh) y tarde (td–th), en HH:MM. */
export interface Dia { md: string; mh: string; td: string; th: string }
export const BONIFICACION_VACIA: Bonificacion = { texto: '', desde: '' }
export const CONCEPTO_VACIO: Concepto = { nombre: '', importe: '', periodicidad: 'mes' }
export const DIA_VACIO: Dia = { md: '', mh: '', td: '', th: '' }
export const SEMANA_VACIA: Dia[] = Array.from({ length: 7 }, () => DIA_VACIO)

/** Lo que Cegid también guarda y va plegado en cada bloque. Todo opcional. */
export interface Ampliado {
  // Sus datos
  via: string; viaNumero: string; viaEscalera: string; viaPiso: string; viaPuerta: string; municipio: string
  nombrePila: string; apellido1: string; apellido2: string; documentoTipo: string; noResidente: SiNo; codigoTrabajador: string
  telefonoFijo: string; estadoCivil: string; estudios: string; profesion: string; autonomo: SiNo; foto: string
  // Contrato
  ocupacionAt: string; tipoContratacion: string; colectivo: string; pluriempleo: SiNo; guardaLegal: SiNo; cotizacionEspecial: SiNo; hijoAutonomo: SiNo
  bonificaciones: Bonificacion[]
  oficinaEmpleo: string; sepeEmitido: string; sepePresentado: string; sepeIdentificador: string; funciones: string
  semana: Dia[]; diaADia: boolean
  // Puesto y salario
  origenSalario: '' | 'pactado' | 'convenio'; conceptos: Concepto[]
  antiguedadTope: string; antiguedadPct: string; antiguedadSoloTrabajado: SiNo
  // IRPF
  ejercicio: string; ceutaMelilla: string; rentasIrregulares: string; otrosGastos: string; prevision: string; irpfMin: string; irpfMax: string
  // Cómo cobra
  iban2: string; iban3: string; fijoPrincipal: string; cuentaContable: string
}
export const AMPLIADO_VACIO: Ampliado = {
  via: '', viaNumero: '', viaEscalera: '', viaPiso: '', viaPuerta: '', municipio: '',
  nombrePila: '', apellido1: '', apellido2: '', documentoTipo: '', noResidente: '', codigoTrabajador: '',
  telefonoFijo: '', estadoCivil: '', estudios: '', profesion: '', autonomo: '', foto: '',
  ocupacionAt: '', tipoContratacion: '', colectivo: '', pluriempleo: '', guardaLegal: '', cotizacionEspecial: '', hijoAutonomo: '',
  bonificaciones: [], oficinaEmpleo: '', sepeEmitido: '', sepePresentado: '', sepeIdentificador: '', funciones: '', semana: SEMANA_VACIA, diaADia: false,
  origenSalario: '', conceptos: [], antiguedadTope: '', antiguedadPct: '', antiguedadSoloTrabajado: '',
  ejercicio: '', ceutaMelilla: '', rentasIrregulares: '', otrosGastos: '', prevision: '', irpfMin: '', irpfMax: '',
  iban2: '', iban3: '', fijoPrincipal: '', cuentaContable: '',
}

/** El banco de un IBAN español, por el código de entidad (posiciones 5 a 8). Solo los habituales; si no, vacío. */
const BANCOS: Record<string, string> = {
  '0019': 'Deutsche Bank', '0049': 'Santander', '0073': 'Openbank', '0081': 'Sabadell', '0128': 'Bankinter', '0182': 'BBVA', '0186': 'Mediolanum', '0239': 'EVO Banco',
  '1465': 'ING', '1491': 'Triodos', '2038': 'CaixaBank', '2080': 'Abanca', '2085': 'Ibercaja', '2095': 'Kutxabank', '2100': 'CaixaBank', '2103': 'Unicaja', '3058': 'Cajamar',
}
export function bancoDeIban(iban: string): string {
  const n = iban.replace(/\s/g, '').toUpperCase()
  return /^ES\d{6}/.test(n) ? (BANCOS[n.slice(4, 8)] ?? '') : ''
}

export interface Borrador extends Ampliado {
  empresa: string
  centro: string
  /** Sin centro en la empresa: el nombre del que se crea («Sede») y su dirección. */
  centroNuevo: string
  centroDireccion: string
  // 1 · Quién es
  nombre: string; nif: string; nacimiento: string; sexo: string; nacionalidad: string; naf: string
  domicilio: string; cp: string; poblacion: string; provincia: string; telefono: string; correo: string; nivelFormativo: string; discapacidad: string
  // 2 · Contrato
  tipo: TipoContrato; formativo: Formativo; motivo: Motivo | ''; claveOtra: string
  jornada: Jornada | ''; horasSemana: string; horasCompleta: string
  alta: string; fin: string; prueba: string; cno: string; cuentaCotizacion: string
  /** Si no se pone el fin, cuánto dura (meses y días): de ahí sale la fecha de fin. */
  meses: string; dias: string
  /** Desde cuándo cuenta la antigüedad; vacío = la fecha de alta. */
  antiguedad: string
  // 3 · Puesto y salario
  convenio: string; categoria: string; puesto: string; grupo: string
  salario: string; periodo: PeriodoSalario; pagas: string; prorrateadas: '' | 'si' | 'no'
  // 4 · IRPF
  irpf: 'despues' | 'ahora'; situacionFamiliar: string; nifConyuge: string; tipoVoluntario: string
  discapacidad145: string; movilidad: boolean; vivienda: boolean; pension: string; alimentos: string; hijos: Hijo[]; mayores: Mayor[]
  // 5 · Cómo cobra
  pago: 'transferencia' | 'otra'; iban: string
}

export const VACIO: Borrador = {
  empresa: '', centro: '', centroNuevo: 'Sede', centroDireccion: '',
  nombre: '', nif: '', nacimiento: '', sexo: '', nacionalidad: '', naf: '',
  domicilio: '', cp: '', poblacion: '', provincia: '', telefono: '', correo: '', nivelFormativo: '', discapacidad: '',
  tipo: 'indefinido', formativo: 'alternancia', motivo: '', claveOtra: '',
  jornada: '', horasSemana: '', horasCompleta: '',
  alta: '', fin: '', prueba: '', cno: '', cuentaCotizacion: '', meses: '', dias: '', antiguedad: '',
  convenio: '', categoria: '', puesto: '', grupo: '',
  salario: '', periodo: 'mes', pagas: '', prorrateadas: '',
  irpf: 'despues', situacionFamiliar: '', nifConyuge: '', tipoVoluntario: '',
  discapacidad145: '', movilidad: false, vivienda: false, pension: '', alimentos: '', hijos: [], mayores: [],
  pago: 'transferencia', iban: '',
  ...AMPLIADO_VACIO,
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

/** La fecha de fin: la escrita o, si no, la que sale de la duración (meses y días) contada desde el alta, con los dos incluidos. */
export function finDe(b: Pick<Borrador, 'tipo' | 'alta' | 'fin' | 'meses' | 'dias'>): string {
  if (b.tipo === 'indefinido') return ''
  if (b.fin) return b.fin
  const meses = /^\d{1,3}$/.test(b.meses.trim()) ? Number(b.meses) : 0
  const dias = /^\d{1,4}$/.test(b.dias.trim()) ? Number(b.dias) : 0
  if (!b.alta || (meses === 0 && dias === 0)) return ''
  const [a, m, d] = b.alta.split('-').map(Number)
  // El mismo día dentro de N meses (o el último del mes si no lo hay); con días sueltos, se suman; el último es el anterior.
  const ultimo = new Date(Date.UTC(a, m - 1 + meses + 1, 0)).getUTCDate()
  const t = new Date(Date.UTC(a, m - 1 + meses, Math.min(d, ultimo)))
  t.setUTCDate(t.getUTCDate() + dias - (meses > 0 && d > ultimo ? 0 : 1))
  return t.toISOString().slice(0, 10)
}

/** ¿Se ha puesto algo del 145 además de la situación familiar? Sin la situación no se guarda nada de él. */
export function hay145(b: Borrador): boolean {
  return b.irpf === 'ahora' && (b.nifConyuge.trim() !== '' || b.tipoVoluntario.trim() !== '' || b.discapacidad145 !== '' || b.movilidad || b.vivienda
    || b.pension.trim() !== '' || b.alimentos.trim() !== '' || b.hijos.length > 0 || b.mayores.length > 0
    || b.ejercicio.trim() !== '' || b.ceutaMelilla !== '' || b.rentasIrregulares.trim() !== '' || b.otrosGastos.trim() !== '' || b.prevision.trim() !== '')
}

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
  if (b.tipo !== 'indefinido') {
    if (b.meses.trim() !== '' && !/^\d{1,3}$/.test(b.meses.trim())) f.push({ campo: 'meses', mensaje: 'Los meses son un número entero.' })
    if (b.dias.trim() !== '' && !/^\d{1,4}$/.test(b.dias.trim())) f.push({ campo: 'dias', mensaje: 'Los días son un número entero.' })
  }
  if (b.antiguedad && b.alta && b.antiguedad > b.alta) f.push({ campo: 'antiguedad', mensaje: 'La antigüedad no puede ser posterior al alta.' })
  if (b.discapacidad.trim() !== '') {
    const p = numeroDe(b.discapacidad)
    if (p === null || p < 0 || p > 100) f.push({ campo: 'discapacidad', mensaje: 'La discapacidad es un porcentaje entre 0 y 100.' })
  }
  if (b.irpf === 'ahora') {
    if (hay145(b) && !b.situacionFamiliar) f.push({ campo: 'situacionFamiliar', mensaje: 'Para guardar el modelo 145, elige la situación familiar.' })
    for (const [campo, t, que] of [['pension', b.pension, 'La pensión compensatoria'], ['alimentos', b.alimentos, 'Las anualidades por alimentos']] as const) {
      if (t.trim() !== '' && !((numeroDe(t) ?? -1) >= 0)) f.push({ campo, mensaje: `${que} es un importe, sin negativos.` })
    }
    const v = numeroDe(b.tipoVoluntario)
    if (b.tipoVoluntario.trim() !== '' && (v === null || v < 0 || v > 100)) f.push({ campo: 'tipoVoluntario', mensaje: 'El tipo voluntario está entre 0 y 100.' })
  }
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
  return [...f, ...fallosAmpliados(b)]
}

/** Lo plegado: solo se mira lo que se ha escrito. */
function fallosAmpliados(b: Borrador): Fallo[] {
  const f: Fallo[] = []
  const porcentaje = (t: string) => t.trim() === '' || (numeroDe(t) !== null && numeroDe(t)! >= 0 && numeroDe(t)! <= 100)
  const importe = (t: string) => t.trim() === '' || (numeroDe(t) ?? -1) >= 0
  if (!porcentaje(b.antiguedadPct)) f.push({ campo: 'antiguedadPct', mensaje: 'El porcentaje de antigüedad está entre 0 y 100.' })
  if (!porcentaje(b.irpfMin)) f.push({ campo: 'irpfMin', mensaje: 'El mínimo de IRPF está entre 0 y 100.' })
  if (!porcentaje(b.irpfMax)) f.push({ campo: 'irpfMax', mensaje: 'El máximo de IRPF está entre 0 y 100.' })
  if (porcentaje(b.irpfMin) && porcentaje(b.irpfMax) && (numeroDe(b.irpfMin) ?? 0) > (numeroDe(b.irpfMax) ?? 100)) f.push({ campo: 'irpfMax', mensaje: 'El máximo de IRPF no puede ser menor que el mínimo.' })
  if (b.pago === 'transferencia' && !importe(b.fijoPrincipal)) f.push({ campo: 'fijoPrincipal', mensaje: 'El importe fijo no puede ser negativo.' })
  if (b.irpf === 'ahora') {
    if (b.ejercicio.trim() !== '' && !/^20\d{2}$/.test(b.ejercicio.trim())) f.push({ campo: 'ejercicio', mensaje: 'El año del modelo 145 son cuatro cifras.' })
    for (const [campo, nombre, t] of [['rentasIrregulares', 'Rentas irregulares', b.rentasIrregulares], ['otrosGastos', 'Otros gastos', b.otrosGastos], ['prevision', 'Previsión de salario', b.prevision]] as const) {
      if (!importe(t)) f.push({ campo, mensaje: `${nombre}: es un importe, sin negativos.` })
    }
  }
  if (b.bonificaciones.some((x) => x.desde && !x.texto.trim())) f.push({ campo: 'bonificaciones', mensaje: 'A una bonificación le falta el nombre.' })
  if (b.conceptos.some((x) => (x.nombre.trim() || x.importe.trim()) && (!x.nombre.trim() || (numeroDe(x.importe) ?? -1) < 0))) f.push({ campo: 'conceptos', mensaje: 'Cada concepto necesita nombre e importe.' })
  const medio = (de: string, a: string) => (de === '') !== (a === '') || (de !== '' && de === a)
  if (b.semana.some((d) => medio(d.md, d.mh) || medio(d.td, d.th))) f.push({ campo: 'semana', mensaje: 'El horario necesita principio y final en cada tramo.' })
  // La base solo guarda de dónde sale un salario que exista
  if (b.origenSalario === 'convenio' && b.salario.trim() === '') f.push({ campo: 'salario', mensaje: 'Si el salario sale del convenio, pon también el importe.' })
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

/** Los trámites de la tarjeta de la persona: lo que falta de cada uno y cuántos datos pide en total (los puntos). */
export const TRAMITES: readonly { clave: keyof Falta; titulo: string; pide: number }[] = [
  { clave: 'seguridadSocial', titulo: 'Alta en la Seguridad Social', pide: 5 }, { clave: 'sepe', titulo: 'Contrato en el SEPE', pide: 3 },
  { clave: 'nomina', titulo: 'Calcular la nómina', pide: 4 }, { clave: 'irpf', titulo: 'IRPF', pide: 1 }, { clave: 'pago', titulo: 'Pagarle', pide: 1 },
]

export type Bloque = 'datos' | 'contrato' | 'puesto' | 'irpf' | 'cobro'
/** Cuántos datos faltan en cada bloque de «Ahora o más adelante». */
export function faltaPorBloque(f: Falta): Record<Bloque, number> {
  const hay = (lista: string[], ...n: string[]) => n.filter((x) => lista.includes(x)).length
  return {
    datos: hay(f.seguridadSocial, 'afiliación') + f.sepe.length,
    contrato: hay(f.seguridadSocial, 'ocupación', 'cuenta de cotización'),
    puesto: hay(f.seguridadSocial, 'grupo de cotización') + f.nomina.length,
    irpf: f.irpf.length,
    cobro: f.pago.length,
  }
}
/** El bloque donde está un campo, para abrirlo cuando falla. */
const BLOQUE_DE: Partial<Record<keyof Borrador, Bloque>> = {
  nacimiento: 'datos', discapacidad: 'datos', naf: 'datos', prueba: 'contrato', antiguedad: 'puesto', salario: 'puesto', pagas: 'puesto',
  situacionFamiliar: 'irpf', pension: 'irpf', alimentos: 'irpf', tipoVoluntario: 'irpf', nifConyuge: 'irpf', iban: 'cobro',
  antiguedadPct: 'puesto', conceptos: 'puesto', bonificaciones: 'contrato', semana: 'contrato', irpfMin: 'irpf', irpfMax: 'irpf', ejercicio: 'irpf',
  rentasIrregulares: 'irpf', otrosGastos: 'irpf', prevision: 'irpf', fijoPrincipal: 'cobro', codigoTrabajador: 'datos', foto: 'datos', sepeEmitido: 'contrato', sepePresentado: 'contrato', antiguedadTope: 'puesto',
}
export const bloqueDe = (campos: readonly string[]): Bloque | null => {
  for (const c of campos) { const x = BLOQUE_DE[c as keyof Borrador]; if (x) return x }
  return null
}

// ───────── Lo que se manda a lab_alta_guardar ─────────
const o = (t: string): string | undefined => (t.trim() === '' ? undefined : t.trim())
export interface Contexto { centroId: string | null; convenioHorasDia: number | null; reingreso?: boolean }

export function cargaDe(b: Borrador, c: Contexto): Record<string, unknown> {
  const completa = b.jornada === 'parcial' ? horasCompletas(b, c.convenioHorasDia) : null
  const sal = salarioDe(b)
  const clave = claveDe(b)
  const quitar = <T extends Record<string, unknown>>(x: T): T => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined)) as T
  const oVacio = <T extends Record<string, unknown>>(x: T): T | undefined => { const y = quitar(x); return Object.keys(y).length > 0 ? y : undefined }
  const sn = (v: SiNo): boolean | undefined => (v === '' ? undefined : v === 'si')
  const num = (t: string): string | undefined => { const n = numeroDe(t); return n === null ? undefined : String(n) }
  const bonos = b.bonificaciones.filter((x) => x.texto.trim()).map((x) => quitar({ texto: x.texto.trim(), desde: o(x.desde) }))
  const conceptos = b.conceptos.filter((x) => x.nombre.trim()).map((x) => ({ nombre: x.nombre.trim(), importe: num(x.importe) ?? '', periodicidad: x.periodicidad }))
  const horario = horarioDe(b.semana)
  return quitar({
    empresa: b.empresa,
    centro: c.centroId ?? undefined,
    reingreso: c.reingreso ? true : undefined,
    nombre: b.nombre.trim(),
    nif: b.nif.trim(),
    nacimiento: o(b.nacimiento), sexo: o(b.sexo), nacionalidad: o(b.nacionalidad), naf: o(b.naf),
    domicilio: o(b.domicilio), cp: o(b.cp), poblacion: o(b.poblacion), provincia: o(b.provincia),
    telefono: o(b.telefono), correo: o(b.correo), nivel_formativo: o(b.nivelFormativo), discapacidad: o(b.discapacidad),
    iban: b.pago === 'transferencia' ? o(b.iban) : undefined,
    via: oVacio({ tipo: o(b.via), numero: o(b.viaNumero), escalera: o(b.viaEscalera), piso: o(b.viaPiso), puerta: o(b.viaPuerta), municipio: o(b.municipio) }),
    nombre_pila: o(b.nombrePila), apellido1: o(b.apellido1), apellido2: o(b.apellido2), documento_tipo: o(b.documentoTipo), no_residente: sn(b.noResidente),
    codigo_trabajador: o(b.codigoTrabajador), telefono_fijo: o(b.telefonoFijo), estado_civil: o(b.estadoCivil), estudios: o(b.estudios), profesion: o(b.profesion),
    autonomo: sn(b.autonomo), foto: b.foto || undefined,
    cobro: b.pago === 'transferencia' ? oVacio({ iban2: o(b.iban2), iban3: o(b.iban3), fijo_principal: num(b.fijoPrincipal), cuenta_contable: o(b.cuentaContable) })
      : oVacio({ cuenta_contable: o(b.cuentaContable) }),
    conceptos: conceptos.length > 0 ? conceptos : undefined,
    contrato: quitar({
      clave, fecha_alta: b.alta, fecha_fin: o(finDe(b)), prueba_dias: o(b.prueba), antiguedad: o(b.antiguedad),
      motivo_temporal: esProduccion(clave) ? (b.motivo || undefined) : undefined,
      oficina_empleo: o(b.oficinaEmpleo), sepe_emitido_el: o(b.sepeEmitido), sepe_presentado_el: o(b.sepePresentado), sepe_identificador: o(b.sepeIdentificador),
      funciones: o(b.funciones), antiguedad_tope: o(b.antiguedadTope), antiguedad_pct: num(b.antiguedadPct), antiguedad_solo_trabajado: sn(b.antiguedadSoloTrabajado),
    }),
    condicion: quitar({
      jornada: b.jornada,
      horas_semana: numeroDe(b.horasSemana) ?? undefined,
      horas_completa: completa && !c.convenioHorasDia ? completa : undefined,
      grupo_cotizacion: o(b.grupo), cno: o(b.cno), categoria: o(b.categoria), puesto: o(b.puesto),
      convenio_codigo: o(b.convenio), cuenta_cotizacion: o(b.cuentaCotizacion),
      pagas: b.pagas ? Number(b.pagas) : undefined,
      pagas_prorrateadas: b.prorrateadas === '' ? undefined : b.prorrateadas === 'si',
      ocupacion_at: o(b.ocupacionAt), tipo_contratacion: o(b.tipoContratacion), colectivo: o(b.colectivo), pluriempleo: sn(b.pluriempleo),
      guarda_legal: sn(b.guardaLegal), cotizacion_especial: sn(b.cotizacionEspecial), hijo_autonomo: sn(b.hijoAutonomo),
      irpf_min_pct: num(b.irpfMin), irpf_max_pct: num(b.irpfMax), horario, bonificaciones: bonos.length > 0 ? bonos : undefined,
    }),
    salario: sal ? quitar({ importe: sal.guardado.importe, periodicidad: sal.guardado.periodicidad, origen: o(b.origenSalario) }) : undefined,
    irpf: b.irpf === 'ahora' && b.situacionFamiliar
      ? quitar({
        situacion_familiar: Number(b.situacionFamiliar), nif_conyuge: o(b.nifConyuge), tipo_voluntario_pct: numeroDe(b.tipoVoluntario) ?? undefined,
        discapacidad: o(b.discapacidad145), movilidad_geografica: b.movilidad || undefined, prestamo_vivienda: b.vivienda || undefined,
        pension_compensatoria: numeroDe(b.pension) ?? undefined, anualidades_alimentos: numeroDe(b.alimentos) ?? undefined,
        ejercicio: o(b.ejercicio), ceuta_melilla_palma: o(b.ceutaMelilla), rentas_irregulares: num(b.rentasIrregulares), otros_gastos: num(b.otrosGastos),
        prevision_retribucion: num(b.prevision),
        hijos: b.hijos.length > 0 ? b.hijos.map((h) => quitar({ nacimiento: o(h.nacimiento), adopcion: o(h.adopcion), discapacidad: o(h.discapacidad), ayuda: h.ayuda || undefined, entero: h.entero || undefined })) : undefined,
        ascendientes: b.mayores.length > 0 ? b.mayores.map((m) => quitar({ nacimiento: o(m.nacimiento), discapacidad: o(m.discapacidad), ayuda: m.ayuda || undefined, conviven: o(m.conviven) })) : undefined,
      })
      : undefined,
  })
}

/** El horario de la semana como lo guarda la base: {"1":{"m":[de,a],"t":[de,a]},…}; sin nada escrito, nada. */
export function horarioDe(semana: readonly Dia[]): Record<string, { m?: [string, string]; t?: [string, string] }> | undefined {
  const dias = semana.flatMap((d, i) => {
    const tramos = { ...(d.md && d.mh ? { m: [d.md, d.mh] as [string, string] } : {}), ...(d.td && d.th ? { t: [d.td, d.th] as [string, string] } : {}) }
    return Object.keys(tramos).length > 0 ? [[String(i + 1), tramos] as const] : []
  })
  return dias.length > 0 ? Object.fromEntries(dias) : undefined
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
  const base = `${nombre} ${cuando} en ${empresa.replace(/\.$/, '')}.`
  return ss ? `${base} Falta para la Seguridad Social: ${ss}.` : `${base} Para la Seguridad Social no falta nada.`
}
