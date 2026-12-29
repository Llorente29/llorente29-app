// NOM2c · Las nóminas de un mes de una empresa: un recibo por persona y contrato, o el motivo por el que no se calcula.
// Puro: recibe lo que devuelve _nom_entrada y entrega lo que guarda _nom_guardar (20261227T1700). No lee ni escribe nada.
//
// Aquí se decide lo que el bruto (bruto.ts) y el neto (neto.ts) no saben:
//   · si el contrato es de los que se saben calcular. Lo que tiene reglas propias se PARA y se dice; nunca sale como un caso normal;
//   · con qué tipo de desempleo cotiza, según la clave del contrato (Orden de cotización de 2026, art. 33.2.a);
//   · si lleva la cuota de los contratos de menos de 30 días (art. 28).
//
// La retención la calcula Sumied (retencion.ts) salvo que una persona del despacho la haya puesto a mano. Si le falta un dato para calcularla, la nómina no sale y lo dice.
//
// LO QUE ESPERA A OTROS PASOS: regularizar la retención a mitad de año, NOM3c. Bajas y ausencias, NOM5. Finiquitos y pagas aparte, NOM4.
//
// LO QUE NO SE PUEDE SABER con los datos de hoy, y por eso no se dice: si trabaja además en una empresa que no lleva este despacho y nadie lo ha apuntado; y desde qué
// día vale la discapacidad, que no lleva fecha. La clave sí la lleva cuando el contrato se transforma desde Sumied (LAB9b): los meses de antes van con la de
// entonces y el mes del cambio, si fue a mitad, no se calcula.

import { calcularBruto, contratosDelMes, type FilaCondicion, type FilaContrato, type FilaPactada } from './bruto.ts'
import type { FilaConcepto } from './conceptos.ts'
import type { TablaConvenio } from './convenio.ts'
import { escribirCentimos, Fraccion, leerFormula } from './formulas.ts'
import { calcularNeto, type DatosNeto, type Neto } from './neto.ts'
import { decirQueImpide, escribirTipo, loQueImpide, retencionDelMes, type DatosDelMes, type DetalleRetencion, type EntradaRetencion, type MesTipo } from './retencion.ts'
import { LectorReglas, type Actividad, type Ambito, type EstadoRegla, type FilaRegla } from './reglas.ts'

/** Se guarda en cada recibo. Se cambia cuando el mismo dato pueda dar otro resultado. */
export const VERSION_MOTOR = 'nom3b-1'

export interface CondicionDelMes extends FilaCondicion {
  /** Solo cifras: 11 en el régimen general; en otro, 15, con el régimen delante. */
  cuenta_cotizacion: string | null
  /** El suyo; si no lo dice, el de su centro o el de su empresa (_lab_convenio_de). */
  convenio_codigo: string | null
  categoria: string | null
  bonificaciones: unknown
  ocupacion_at: string | null
  tipo_contratacion: string | null
  colectivo: string | null
  pluriempleo: boolean | null
  cotizacion_especial: boolean | null
  hijo_autonomo: boolean | null
  guarda_legal: boolean | null
}
export interface EntradaPersona {
  ficha: { nombre: string; nacimiento: string | null; discapacidad: string | null; autonomo: boolean | null; no_residente: boolean | null
    /** Si su ficha dice que se ha ido este mes o antes, cuándo. baja_sin_fecha: ya no está y no dice desde cuándo. */
    baja: string | null; baja_sin_fecha: boolean
    /** De alta este mes en otra empresa de la misma cuenta, por su documento. */
    en_otra_empresa: boolean } & Record<string, unknown>
  contrato: (FilaContrato & { numero: string; clave: string | null; antiguedad_solo_trabajado: boolean | null
    /** Solo si el contrato se transformó a mitad de este mes: desde cuándo vale la clave. */
    clave_desde?: string | null }) | null
  condiciones: CondicionDelMes[]
  /** sueltas: conceptos de la persona que no cuelgan de ningún contrato. */
  salario: { filas: FilaPactada[]; sueltas: number }
  ausencias: { tipo: string; desde: string; hasta: string; estado: 'solicitada' | 'aprobada'; pagada: boolean | null }[]
  actividad: Actividad[]
  /** Con su modelo 145 y lo que ya ha cobrado este año. */
  retencion: EntradaRetencion
  /** tablas: las de su convenio y su categoría que rigen algún día del mes. */
  convenio: { horas_dia: string | null; tablas?: TablaConvenio[] }
  /** Nulo: de ese año no hay ninguno. faltan: lo que no se sabe. */
  festivos: { dias: string[]; faltan: string[] } | null
}
export interface PersonaDelMes { employee_id: string; contrato_id: string | null; fecha_conceptos: string; entrada: EntradaPersona; huellas: Record<string, string> }
export type ConceptoConHuella = FilaConcepto & { huella: string }
/** Lo que devuelve _nom_entrada. */
export interface EntradaMes {
  estado: string | null
  personas: PersonaDelMes[]
  cubre: string[]
  conceptos: ConceptoConHuella[]
  /** Por fecha, los del último día de quien acaba antes, solo si son otros. */
  otros_conceptos: Record<string, ConceptoConHuella[]>
  reglas: FilaRegla[]
  huellas: { reglas: string; conceptos: string }
}

/** En céntimos. */
export interface Totales {
  dias: number; devengado: number; base_comunes: number; base_accidentes: number; base_irpf: number; ss_trabajador: number; irpf: number; especie: number; descuentos: number
  liquido: number; ss_empresa: number; pago_delegado: number; coste: number
}
export interface Recibo {
  employee_id: string
  contrato_id: string | null
  calculado: boolean
  /** Por qué no se ha calculado. */
  motivos: string[]
  /** Lo que queda a medias: el recibo es provisional. */
  avisos: string[]
  totales: Totales | null
  lineas: { codigo: string; nombre: string; clase: string; centimos: number; cuenta: string; cra: string | null; cuenta_contable: string | null }[]
  cuotas: { contingencia: string; paga: string; base: number; tipo: number | null; centimos: number; cuenta: string }[]
  detalle: { tramos: unknown[]; bases: Neto['bases']; retencion: Neto['retencion']; irpf: DetalleRetencion } | null
  entrada: EntradaPersona
  huellas: Record<string, string>
  reglas: { clave: string; ambito: Ambito; valor: number | string; estado: EstadoRegla }[]
  conceptos: Record<string, string>
}

// ── La clave del contrato ──
type Desempleo = 'indefinido' | 'temporal' | 'alternancia'
/** Las de duración determinada que no cotizan como un temporal (art. 33.2.a.1.º): sustitución, relevo y discapacidad. */
const COMO_INDEFINIDO = ['410', '510', '441', '541', '430', '530']
const TEMPORALES = ['401', '501', '402', '502', '500', '450', '550']
/** Se hacen casi siempre por la ayuda que llevan. */
const CON_AYUDA = ['109', '209', '309', '139', '239', '339', '130', '230', '330', '150', '250', '350', '430', '530', '450', '550']
const REGLAS_PROPIAS: Record<string, string> = {
  '403': 'de inserción', '503': 'de inserción', '404': 'predoctoral', '406': 'de una administración pública', '506': 'de una administración pública', '407': 'de artistas', '507': 'de artistas',
  '408': 'de carácter administrativo', '508': 'de carácter administrativo', '418': 'de carácter administrativo', '518': 'de carácter administrativo', '411': 'de personal investigador', '511': 'de personal investigador',
  '412': 'de personal investigador', '413': 'de deportistas', '513': 'de deportistas', '452': 'de una empresa de inserción', '552': 'de una empresa de inserción', '540': 'de jubilación parcial', '420': 'de prácticas', '520': 'de prácticas',
}
const INDEFINIDOS = ['100', '109', '130', '139', '150', '189', '200', '209', '230', '239', '250', '289', '300', '309', '330', '339', '350', '389']
/** Consejeros, socios de cooperativa, programas públicos y artistas (catálogo «colectivo_trabajador»). Las dos de circunstancias de la producción son un temporal normal. */
const COLECTIVOS_NORMALES = ['967', '968']

function desempleoDe(clave: string | null, sustitucion: boolean): Desempleo | string {
  if (!clave) return 'Falta la clave del contrato.'
  if (clave in REGLAS_PROPIAS) return `Un contrato ${REGLAS_PROPIAS[clave]} (${clave}) cotiza con reglas propias: aún no se calcula.`
  if (clave === '421' || clave === '521') return 'alternancia'
  if (INDEFINIDOS.includes(clave) || COMO_INDEFINIDO.includes(clave)) return 'indefinido'
  if (TEMPORALES.includes(clave)) return sustitucion ? 'indefinido' : 'temporal'
  return `No se conoce la clave de contrato «${clave}».`
}

const dos = (n: number): string => String(n).padStart(2, '0')
const enEspanol = (f: string): string => f.split('-').reverse().join('/')
const aniosEn = (desde: string, dia: string): number => Number(dia.slice(0, 4)) - Number(desde.slice(0, 4)) - (dia.slice(5) < desde.slice(5) ? 1 : 0)
const diasEntre = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1
const TIPOS_AUSENCIA: Record<string, string> = {
  baja_medica: 'baja médica', asuntos_propios: 'asuntos propios', permiso_matrimonio: 'permiso por matrimonio', permiso_fallecimiento: 'permiso por fallecimiento', permiso_mudanza: 'permiso por mudanza', otro: 'otra ausencia',
}

/** Las condiciones que rigen algún día entre `desde` y `hasta`: la última que empezó antes y las que empiezan dentro. */
function condicionesEntre(filas: readonly CondicionDelMes[], desde: string, hasta: string): CondicionDelMes[] {
  const orden = [...filas].filter((c) => c.vigente_desde <= hasta).sort((a, b) => (a.vigente_desde < b.vigente_desde ? -1 : 1))
  return orden.filter((c, i) => c.vigente_desde > desde || orden[i + 1] === undefined || orden[i + 1].vigente_desde > desde)
}

/** Lo que el motor no contempla. Vacío si se puede seguir. */
function loQuePara(e: EntradaPersona, condiciones: readonly CondicionDelMes[], ultimo: string): string[] {
  const no: string[] = []
  const alguna = (f: (c: CondicionDelMes) => unknown): boolean => condiciones.some((c) => Boolean(f(c)))
  const varias = (f: (c: CondicionDelMes) => unknown): boolean => new Set(condiciones.map((c) => f(c) ?? null)).size > 1
  if (e.ficha.autonomo) no.push('Su ficha dice que es autónomo: no lleva nómina.')
  if (e.ficha.en_otra_empresa) no.push('Está de alta este mes en otra empresa del despacho: puede ser pluriempleo, y aún no se calcula.')
  if (e.ficha.no_residente) no.push('No es residente en España y paga otro impuesto en lugar del IRPF: aún no se calcula.')
  if (alguna((c) => c.pluriempleo)) no.push('Está en pluriempleo: los topes se reparten entre sus empresas y aún no se calcula.')
  if (alguna((c) => c.cotizacion_especial)) no.push('Tiene una cotización especial: aún no se calcula.')
  if (alguna((c) => c.hijo_autonomo)) no.push('Es hijo del autónomo y puede no cotizar por desempleo: aún no se calcula.')
  if (alguna((c) => c.colectivo && !COLECTIVOS_NORMALES.includes(c.colectivo))) no.push('Es de un colectivo que cotiza con reglas propias (consejeros, cooperativas, programas públicos o artistas): aún no se calcula.')
  if (alguna((c) => !vacio(c.bonificaciones))) no.push('Tiene una bonificación: aún no se calcula.')
  if (e.ficha.nacimiento && aniosEn(e.ficha.nacimiento, ultimo) >= 65) no.push('Tiene 65 años o más y puede no cotizar por todo: aún no se calcula.')
  if (alguna((c) => !c.cuenta_cotizacion)) no.push('Falta la cuenta de cotización, de 11 cifras.')
  else if (varias((c) => c.cuenta_cotizacion)) no.push('Cambia de cuenta de cotización dentro del mes: aún no se calcula.')
  else for (const cuenta of new Set(condiciones.map((c) => c.cuenta_cotizacion))) if (cuenta && cuenta.length !== 11) no.push(`Su cuenta de cotización es del régimen ${cuenta.slice(0, 4)}, que no es el general: aún no se calcula.`)
  if (varias((c) => c.ocupacion_at)) no.push('Cambia de ocupación dentro del mes y cotiza distinto por accidentes: aún no se calcula.')
  return no
}
function vacio(x: unknown): boolean { return x === null || x === undefined || (Array.isArray(x) ? x.length === 0 : typeof x === 'object' && Object.keys(x).length === 0) }

/** Es texto libre y viene de Cegid. Cero si no tiene; nulo si no se entiende. */
function porcentaje(texto: string | null): number | null {
  const t = (texto ?? '').trim().toLowerCase().replace(',', '.').replace(/\s*%$/, '')
  if (['', 'no', 'n', 'ninguna', 'sin discapacidad'].includes(t)) return 0
  return /^\d{1,3}(\.\d+)?$/.test(t) ? Number(t) : null
}

/** El salario mínimo se mira por el año entero y en proporción a la jornada. No para la nómina: se avisa. Con un lector aparte, que esto no es una regla con la que se haya calculado. */
function porDebajoDelMinimo(anual: number, coeficiente: string, marco: Marco): string | null {
  const minimo = new LectorReglas(marco.reglas, marco.ultimo).centimos('salario_minimo_anio')
  if (minimo === null) return 'No está el salario mínimo de este año: no se ha podido comprobar que cobra al menos eso.'
  const suyo = Fraccion.centimos(minimo).por(Fraccion.leer(coeficiente)).aCentimos()
  // Un céntimo al mes es del redondeo.
  return anual + 12 < suyo ? `Cobra ${escribirCentimos(anual)} € al año y el salario mínimo${coeficiente === '1' ? '' : ', por su jornada,'} es de ${escribirCentimos(suyo)} €.` : null
}

/** Los conceptos que entran: los de sus líneas y los que nombran sus fórmulas. */
function conceptosUsados(filas: ReadonlyMap<string, ConceptoConHuella>, codigos: readonly string[]): Record<string, string> {
  const usados: Record<string, string> = {}, cola = [...codigos]
  for (let codigo = cola.pop(); codigo !== undefined; codigo = cola.pop()) {
    const c = filas.get(codigo)
    if (!c || codigo in usados) continue
    usados[codigo] = c.huella
    const f = c.formula ? leerFormula(c.formula) : null
    if (f?.ok) cola.push(...f.formula.conceptos)
  }
  return usados
}

export function calcularMes(m: EntradaMes, anio: number, mes: number): Recibo[] {
  const primero = `${anio}-${dos(mes)}-01`, ultimo = `${anio}-${dos(mes)}-${dos(new Date(Date.UTC(anio, mes, 0)).getUTCDate())}`
  const porFecha = new Map<string, ReadonlyMap<string, ConceptoConHuella>>()
  const conceptosDe = (fecha: string): ReadonlyMap<string, ConceptoConHuella> => {
    const clave = fecha in m.otros_conceptos ? fecha : ''
    let ya = porFecha.get(clave)
    if (!ya) { ya = new Map((clave ? m.otros_conceptos[clave] : m.conceptos).map((c) => [c.codigo, c])); porFecha.set(clave, ya) }
    return ya
  }
  // Lo que se dice de quien tiene más de un contrato en el mes.
  const contratos = new Map<string, (FilaContrato & { numero: string })[]>()
  for (const p of m.personas) if (p.entrada.contrato) contratos.set(p.employee_id, [...(contratos.get(p.employee_id) ?? []), p.entrada.contrato])
  const deVarios = new Map([...contratos].map(([persona, suyos]) => { const x = contratosDelMes(suyos, anio, mes); return [persona, { aviso: x.aviso, varios: x.contratos.length > 1 }] }))
  const reglasIrpf = m.reglas.filter((r) => r.clave.startsWith('irpf_') && r.desde <= ultimo && (r.hasta === null || r.hasta >= primero))

  return m.personas.map((p) => {
    const conceptos = conceptosDe(p.fecha_conceptos)
    const r = calcularRecibo(p.entrada, { anio, mes, primero, ultimo, conceptos: [...conceptos.values()], reglas: m.reglas, reglasIrpf, aviso: deVarios.get(p.employee_id)?.aviso ?? null, varios: deVarios.get(p.employee_id)?.varios ?? false })
    const base = { employee_id: p.employee_id, contrato_id: p.contrato_id, entrada: p.entrada }
    // Sin calcular, cualquier valor o concepto que cambie puede ser el que faltaba: se guarda la huella de todos.
    if (!r.ok) return { ...base, calculado: false, motivos: r.motivos, avisos: [], totales: null, lineas: [], cuotas: [], detalle: null, huellas: { ...p.huellas, ...m.huellas }, reglas: [], conceptos: {} }
    const { neto } = r
    return {
      ...base, calculado: true, motivos: [], avisos: r.avisos, huellas: p.huellas,
      totales: {
        dias: r.dias, devengado: neto.devengado, base_comunes: neto.bases.totalComunes, base_accidentes: neto.bases.totalAccidentes, base_irpf: neto.bases.irpf + neto.bases.irpfAtrasos, ss_trabajador: neto.trabajador,
        irpf: neto.retenido, especie: neto.especie, descuentos: neto.descuentos, liquido: neto.liquido, ss_empresa: neto.empresa, pago_delegado: neto.pagoDelegado, coste: neto.coste,
      },
      lineas: r.lineas, cuotas: neto.cuotas, detalle: { tramos: r.tramos, bases: neto.bases, retencion: neto.retencion, irpf: r.irpf },
      reglas: [...neto.usadas, ...r.usadas].map(({ clave, ambito, valor, estado }) => ({ clave, ambito, valor, estado })),
      conceptos: conceptosUsados(conceptos, r.lineas.map((l) => l.codigo)),
    }
  })
}

/** La Seguridad Social de la persona por una cantidad al año repartida por igual en sus meses: con los tipos de este mes, hasta la base máxima, y la solidaridad de lo que pasa. En céntimos. */
function cuotaDelAnio(n: Neto, reglas: LectorReglas, anual: number, meses: number): number {
  if (meses <= 0) return 0
  const normales = n.cuotas.filter((c) => c.paga === 'trabajador' && c.contingencia !== 'solidaridad').reduce((s, c) => s + c.centimos, 0)
  // Quien cotiza por la mínima paga sobre más de lo que cobra.
  const base = n.bases.comunes.some((t) => t.limite === 'minima') ? n.bases.irpf : n.bases.totalComunes
  if (base <= 0) return 0
  const alMes = anual / meses, tope = reglas.centimos('tope_max_mes') ?? Infinity
  let cuota = (Math.min(alMes, tope) * normales) / base, desde = tope
  for (const tramo of alMes > tope ? [1, 2, 3] : []) {
    const hasta = tramo === 3 ? Infinity : reglas.centimos('solidaridad_hasta', { tramo }) ?? desde
    cuota += (Math.max(0, Math.min(alMes, hasta) - desde) * (reglas.tipo('solidaridad', { paga: 'trabajador', tramo }) ?? 0)) / 10000
    desde = Math.max(desde, hasta)
  }
  return Math.round(cuota * meses)
}

interface Marco { anio: number; mes: number; primero: string; ultimo: string; conceptos: readonly FilaConcepto[]; reglas: readonly FilaRegla[]; reglasIrpf: readonly FilaRegla[]; aviso: string | null; varios: boolean }
type Resultado = { ok: false; motivos: string[] } | { ok: true; neto: Neto; irpf: DetalleRetencion; usadas: FilaRegla[]; dias: number; lineas: Recibo['lineas']; tramos: unknown[]; avisos: string[] }

function calcularRecibo(e: EntradaPersona, marco: Marco): Resultado {
  const no = (motivos: string[]): Resultado => ({ ok: false, motivos: [...new Set(motivos)] })
  const k = e.contrato
  if (!k) return no(['Está de alta en su ficha y no tiene contrato en este mes.'])
  if (!k.fecha_alta) return no(['Falta la fecha de alta del contrato.'])
  const desde = k.fecha_alta > marco.primero ? k.fecha_alta : marco.primero, hasta = k.fecha_baja && k.fecha_baja < marco.ultimo ? k.fecha_baja : marco.ultimo
  const condiciones = condicionesEntre(e.condiciones, desde, hasta)
  if (!condiciones.length) return no(['Faltan las condiciones del contrato.'])
  const motivos = loQuePara(e, condiciones, marco.ultimo)
  if (e.ficha.baja && e.ficha.baja < hasta) motivos.push(`Su ficha dice que se fue el ${enEspanol(e.ficha.baja)} y ${k.fecha_baja ? `su contrato acaba el ${enEspanol(k.fecha_baja)}` : 'su contrato sigue abierto'}.`)
  else if (e.ficha.baja_sin_fecha && !k.fecha_baja) motivos.push('Su ficha está de baja, sin fecha, y su contrato sigue abierto.')
  const avisos: string[] = marco.aviso ? [marco.aviso] : []
  const actual = condiciones[condiciones.length - 1]

  // ── El contrato ──
  const sustitucion = k.clave === '410' || k.clave === '510' || actual.tipo_contratacion === 'interinidad'
  const discapacidad = porcentaje(e.ficha.discapacidad)
  const clase = desempleoDe(k.clave, sustitucion || actual.tipo_contratacion === 'relevo' || (discapacidad ?? 0) >= 33)
  if (clase === 'temporal' && discapacidad === null) motivos.push('La discapacidad de su ficha no es un porcentaje, y con un 33 % o más un contrato temporal cotiza distinto.')
  if (actual.tipo_contratacion === 'otra') avisos.push('El tipo de contratación es «otra»: hay que comprobar cómo cotiza.')
  const contrato: Desempleo | null = clase === 'indefinido' || clase === 'temporal' || clase === 'alternancia' ? clase : null
  if (!contrato) motivos.push(clase)
  if (k.clave_desde) motivos.push(`Su contrato cambió el ${enEspanol(k.clave_desde)}: este mes cotiza en dos tramos y aún no se calcula.`)
  if (k.clave && CON_AYUDA.includes(k.clave)) avisos.push(`El contrato ${k.clave} suele llevar una bonificación y no hay ninguna apuntada.`)
  if (k.clave?.startsWith('3')) avisos.push('Es fijo discontinuo y Sumied no sabe qué días se le ha llamado: aquí va como si hubiera trabajado todos.')
  const parcial = condiciones.some((c) => c.jornada === 'parcial')
  if (/^[25]/.test(k.clave ?? '') && !parcial) avisos.push(`El contrato ${k.clave} es a tiempo parcial y su jornada es completa.`)
  if (/^[14]/.test(k.clave ?? '') && parcial && !condiciones.some((c) => c.guarda_legal)) avisos.push(`El contrato ${k.clave} es a tiempo completo y su jornada es parcial.`)
  if (!e.ficha.nacimiento) avisos.push('Falta la fecha de nacimiento: desde los 65 años se puede cotizar menos.')

  // ── Las ausencias ──
  // Una baja médica cuenta aunque nadie la haya aprobado. Un permiso pagado se cobra como un día normal; lo apuntado como «otro» no se sabe qué es, aunque diga pagado, que es lo que pone la
  // ficha si nadie toca nada.
  const ausencias: { nombre: string; desde: string; hasta: string }[] = []
  for (const a of e.ausencias) {
    if (a.desde > hasta || a.hasta < desde) continue
    const nombre = TIPOS_AUSENCIA[a.tipo] ?? a.tipo
    if (a.tipo === 'otro' && a.estado === 'aprobada') motivos.push(`Tiene una ausencia apuntada como «otra» desde el ${enEspanol(a.desde)}: puede ser una regulación de empleo, una huelga o un nacimiento, y aún no se calcula.`)
    else if (a.tipo === 'baja_medica' || (a.estado === 'aprobada' && a.pagada !== true)) ausencias.push({ nombre: a.tipo === 'baja_medica' ? nombre : `${nombre}, ${a.pagada === false ? 'sin sueldo' : 'sin decir si se paga'}`, desde: a.desde, hasta: a.hasta })
    else if (a.estado === 'solicitada') avisos.push(`Ha pedido «${nombre}» desde el ${enEspanol(a.desde)} y nadie lo ha aprobado ni rechazado.`)
  }

  if (e.salario.sueltas) avisos.push('Tiene conceptos de salario que no cuelgan de ningún contrato: aquí no están.')

  // ── Del contrato al bruto ──
  const b = calcularBruto({
    anio: marco.anio, mes: marco.mes, contrato: k, condiciones: e.condiciones, salario: e.salario.filas, conceptos: marco.conceptos, ausencias, tablas: e.convenio.tablas, horasDia: e.convenio.horas_dia, festivos: e.festivos?.dias ?? null,
  })
  if (!b.ok) motivos.push(...b.faltan)
  const deRetencion = {
    anio: marco.anio, mes: marco.mes, contrato: { fecha_alta: k.fecha_alta, fecha_fin_prevista: k.fecha_fin_prevista, fecha_baja: k.fecha_baja, clave: k.clave }, nacimiento: e.ficha.nacimiento, discapacidad,
    provincia: (actual.cuenta_cotizacion ?? '').slice(0, 2), varios: marco.varios, retencion: e.retencion, reglas: marco.reglasIrpf,
  }
  // Lo que le falta a su retención se dice aunque falte también otra cosa: así se arregla todo de una vez.
  const sinRetencion = (e.retencion.confirmada ?? null) === null ? decirQueImpide(loQueImpide(deRetencion)) : []
  if (!b.ok || !contrato) return no([...motivos, ...sinRetencion])
  if (b.bruto.datos.parcial && e.festivos?.faltan.length) avisos.push(`Para las horas del mes faltan los festivos: ${e.festivos.faltan.join(' y ')}.`)

  // ── Del bruto al neto ──
  const duracion = k.fecha_baja ? diasEntre(k.fecha_alta, k.fecha_baja) : null
  const comunes = { contrato, actividades: e.actividad, ocupacion: actual.ocupacion_at }
  const datos: DatosNeto = {
    ...b.bruto.datos, ...comunes, irpf: 0,
    acabaContratoCorto: /^[45]/.test(k.clave ?? '') && !sustitucion && duracion !== null && duracion < 30 && k.fecha_baja !== null && k.fecha_baja <= marco.ultimo,
  }
  const lector = new LectorReglas(marco.reglas, marco.ultimo)
  // Las bases y la Seguridad Social no dependen de la retención; ella sí de ellas. Por eso va dos veces: la primera, sin retener.
  const antes = calcularNeto(b.bruto.calculo, lector, datos)
  if (!antes.ok) return no([...motivos, ...antes.faltan, ...sinRetencion])

  // ── La retención ──
  const pagas = (x: Pick<DatosNeto, 'pagasDelAnio'>): number => (x.pagasDelAnio ?? []).reduce((s, p) => s + p.anual, 0)
  const deMes = (n: Neto): MesTipo => ({ base: n.bases.irpf, ss: n.trabajador })
  // Lo que rige el último día de este mes, y hasta cuándo. Lo que acaba porque le sigue otro importe se prevé igual: el siguiente es de un mes que aún no ha llegado. El sueldo base no se queda en nada.
  const codigoDe = (f: FilaPactada): string => (f.concepto_codigo === 'SALARIO_BASE' ? 'salario_base' : f.concepto_codigo)
  const esBase = (f: FilaPactada): boolean => codigoDe(f) === 'salario_base' || marco.conceptos.some((c) => c.codigo === codigoDe(f) && c.padre === 'salario_base')
  const suyas = new Map<string, FilaPactada>()
  for (const f of [...e.salario.filas].filter((x) => x.vigente_desde <= hasta && (x.vigente_hasta === null || x.vigente_hasta >= hasta)).sort((x, y) => (x.vigente_desde < y.vigente_desde ? -1 : 1))) {
    suyas.set(codigoDe(f), { ...f, vigente_hasta: f.sigue || esBase(f) ? null : f.vigente_hasta })
  }
  const tablas = e.convenio.tablas?.filter((t) => t.desde <= hasta && (t.hasta === null || t.hasta >= hasta))
  // Los grupos 8 a 11 cotizan por días y hay convenios que pagan por días: ahí febrero no es como marzo.
  const porDias = Number(actual.grupo_cotizacion) >= 8 || (tablas ?? []).some((t) => t.importes.some((x) => x.unidad === 'dia'))
  const antiguedad = k.antiguedad_reconocida ?? k.fecha_alta, fin = k.fecha_baja ?? k.fecha_fin_prevista
  // Los valores de la ley de este mes, también para los que quedan.
  const deAhora = marco.reglas.filter((r) => r.desde <= marco.ultimo && (r.hasta === null || r.hasta >= marco.ultimo)).map((r) => ({ ...r, desde: `${marco.anio}-01-01`, hasta: null }))
  const hechos = new Map<string, ReturnType<DatosDelMes['unMes']>>()
  /** Un mes con lo que rige al final de este: entero si es este mismo, y si es uno de los que quedan, hasta donde lleguen su contrato y cada concepto. */
  const unMes: DatosDelMes['unMes'] = (n) => {
    const dias = new Date(Date.UTC(marco.anio, n, 0)).getUTCDate(), primero = `${marco.anio}-${String(n).padStart(2, '0')}-01`, ultimo = `${primero.slice(0, 8)}${dias}`, este = n === marco.mes
    const acaba = !este && fin !== null && fin < ultimo ? fin : null
    const filas = [...suyas.values()].map((f) => ({ ...f, vigente_desde: primero, vigente_hasta: este || f.vigente_hasta === null || f.vigente_hasta >= ultimo ? null : f.vigente_hasta })).filter((f) => f.vigente_hasta === null || f.vigente_hasta >= primero)
    const cumple = [aniosEn(antiguedad, primero), aniosEn(antiguedad, ultimo)]
    // Los meses que salen iguales se calculan una vez.
    const igual = JSON.stringify([porDias ? dias : 0, acaba, cumple, cumple[0] !== cumple[1] ? n : 0, filas.map((f) => [f.concepto_codigo, f.vigente_hasta])])
    const ya = hechos.get(igual)
    if (ya) return ya
    const entero = calcularBruto({
      anio: marco.anio, mes: n, conceptos: marco.conceptos, ausencias: [], horasDia: e.convenio.horas_dia, festivos: e.festivos?.dias ?? null,
      contrato: { ...k, antiguedad_reconocida: antiguedad, fecha_alta: primero, fecha_baja: acaba, fecha_fin_prevista: null },
      condiciones: [{ ...actual, vigente_desde: primero, vigente_hasta: null }], salario: filas, tablas: tablas?.map((t) => ({ ...t, desde: primero, hasta: null })),
    })
    const x = entero.ok ? calcularNeto(entero.bruto.calculo, new LectorReglas(deAhora, ultimo), { ...entero.bruto.datos, ...comunes, irpf: 0 }) : entero
    const sale: ReturnType<DatosDelMes['unMes']> = x.ok ? { ok: true, mes: deMes(x.neto) } : { ok: false, faltan: [`No se sabe cuánto cobra en un mes entero: ${x.faltan.join(' ')}`] }
    hechos.set(igual, sale)
    return sale
  }
  const cotiza: DatosDelMes['cotiza'] = (anual, meses) => cuotaDelAnio(antes.neto, new LectorReglas(marco.reglas, marco.ultimo), anual, meses)
  const ret = retencionDelMes({ ...deRetencion, neto: antes.neto, pagas: pagas(b.bruto.datos), unMes, cotiza })
  if (!ret.ok || motivos.length) return no([...motivos, ...(ret.ok ? [] : ret.motivos)])
  const n = calcularNeto(b.bruto.calculo, lector, { ...datos, irpf: escribirTipo(ret.tipo) })
  if (!n.ok) return no(n.faltan)
  avisos.push(...ret.avisos)
  if (ret.detalle.de === 'a_mano') n.neto.retencion = n.neto.retencion.map((x, i) => (i === 0 ? { ...x, cuenta: `${x.cuenta}, puesta a mano` } : x))
  const minimoLegal = porDebajoDelMinimo(b.bruto.anual, b.bruto.datos.parcial?.coeficiente ?? '1', marco)
  if (minimoLegal) avisos.push(minimoLegal)
  if (k.antiguedad_solo_trabajado && b.bruto.calculo.lineas.some((l) => [l.codigo, l.concepto.padre].includes('antiguedad') || /\bantiguedad\b/.test(l.concepto.formula ?? ''))) avisos.push('Su antigüedad cuenta solo los días trabajados y aquí va desde el alta.')
  return {
    ok: true, neto: n.neto, irpf: ret.detalle, usadas: ret.usadas, dias: b.bruto.datos.dias, tramos: b.bruto.tramos, avisos: [...new Set([...avisos, ...b.bruto.avisos, ...n.neto.avisos])],
    lineas: b.bruto.calculo.lineas.map((l) => ({ codigo: l.codigo, nombre: l.nombre, clase: l.concepto.clase, centimos: l.centimos, cuenta: l.cuenta, cra: l.concepto.cra, cuenta_contable: l.concepto.cuenta })),
  }
}
