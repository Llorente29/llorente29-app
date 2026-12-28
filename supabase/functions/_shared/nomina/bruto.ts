// NOM2b · Del contrato al bruto: lo que cobra una persona en un mes por su contrato, con los datos que el neto (neto.ts) necesita de él.
// Puro: recibe las filas de su contrato tal cual salen de la base (lab_contrato, lab_contrato_condicion y lab_persona_concepto) y no lee nada.
//
// Se mira día a día qué rige y los días iguales y seguidos forman un tramo: un cambio de jornada el día 15 son dos tramos, no una media.
// Cada concepto suma sus tramos sin redondear y se redondea una vez.
//
// Los días, igual que la Seguridad Social (Reglas de ajuste a 30 días, www.seg-social.es/descarga/es/187219) y que Cegid en las 160 nóminas:
//   · grupos 1 a 7: el mes entero son 30; si entra o sale en el mes, los días que ha estado, entre 30;
//   · con varios tramos en un mes entero, lo que falte o sobre hasta 30 va al último, sea como sea de largo;
//   · grupos 8 a 11: los días reales, entre los del mes.
//
// Las pagas prorrateadas: cada paga entre doce, al céntimo, por las pagas que sean (1.184,00 / 12 = 98,67; dos pagas, 197,34 al mes).
// Un medio céntimo justo sube, como en todo el motor. Cegid lo baja en la parte de las pagas a tiempo parcial (10 nóminas de las 160): no se copia.
// Lo pactado llega ya por su jornada. Lo de la tabla del convenio es de jornada completa y se lleva a la suya.
//
// Quien no tiene sueldo base pactado cobra el de la tabla de su convenio (convenio.ts) que rija cada día, con sus pagas y su antigüedad, y además lo suyo. Quien
// lo tiene, cobra lo pactado: si al año es menos que la tabla, se avisa. Nada se absorbe solo.
//
// Si falta algo no se calcula y dice qué falta. Si algo queda a medias, `avisos`: la nómina no se puede aprobar.
//
// LO QUE ESPERA A OTROS PASOS
//   · NOM4: el mes en que se cobra una paga que no se prorratea, los atrasos y el finiquito. · NOM5: ausencias y bajas.
// Quien llama trae una nómina por contrato y los conceptos (lab_concepto_en) del último día del mes, o del contrato si acaba antes.

import { calcularConceptos, type Calculo, type Entrada, type FilaConcepto, type Linea } from './conceptos.ts'
import { alMes, enLaPaga, filasDeTabla, tablaDelDia, type FilaDeTabla, type PagaConvenio, type TablaConvenio } from './convenio.ts'
import { DatoMalo, escribirCentimos, Fraccion, leerFormula } from './formulas.ts'
import type { DatosNeto } from './neto.ts'

/** De lab_contrato. Las fechas, AAAA-MM-DD. */
export interface FilaContrato { fecha_alta: string | null; fecha_fin_prevista: string | null; fecha_baja: string | null; antiguedad_reconocida: string | null }
/** De lab_contrato_condicion. */
export interface FilaCondicion {
  vigente_desde: string; vigente_hasta: string | null; grupo_cotizacion: string | null; jornada: string | null
  coef_parcial: number | string | null; horas_semana: number | string | null; pagas_anuales: number | null; pagas_prorrateadas: boolean | null
  convenio_codigo?: string | null; categoria?: string | null
}
/** De lab_persona_concepto. `mes`: lo que cobra cada mes; con las pagas prorrateadas, ya las lleva dentro. `paga`: lo que vale cada paga, también la de cada mes. */
export interface FilaPactada {
  concepto_codigo: string; importe: number | string; periodicidad: 'mes' | 'paga'; origen: 'pactado' | 'convenio'; vigente_desde: string; vigente_hasta: string | null
  /** Con lote, viene de Cegid: si es «pactado», es lo que cobró en su última nómina, quizá de medio mes. */
  lote_id: string | null
  /** Acaba porque ese mismo día siguiente empieza otra fila del mismo concepto. Aquí no se mira: es para prever el año (mes.ts). */
  sigue?: boolean
}
/** Lo que hace que ese día no se cobre como siempre: baja, permiso sin sueldo, ERTE, huelga. Las vacaciones no van aquí. */
export interface Ausencia { nombre: string; desde: string; hasta: string | null }

export interface DatosBruto {
  anio: number
  mes: number
  contrato: FilaContrato
  condiciones: readonly FilaCondicion[]
  salario: readonly FilaPactada[]
  conceptos: readonly FilaConcepto[]
  ausencias: readonly Ausencia[]
  /** Las de su convenio y su categoría que rigen algún día del mes. */
  tablas?: readonly TablaConvenio[]
  /** Las horas al día de la jornada completa (lab_convenio.horas_dia). Hace falta si no hay horas a la semana y es a tiempo parcial, o cobra algo por horas. */
  horasDia?: number | string | null
  /** Los festivos de su centro en ese mes (nacionales, de la comunidad y locales). Hace falta a tiempo parcial, o si cobra algo por horas y no está el mes entero. Nulo si no se sabe: no es lo mismo que ninguno. */
  festivos?: readonly string[] | null
}

export interface Tramo { desde: string; hasta: string; dias: number; jornada: string; horas: string | null }
export interface Bruto {
  calculo: Calculo
  /** Lo que el contrato le dice al neto. El resto (tipo de contrato, actividad, retención) lo pone quien llama. */
  datos: Pick<DatosNeto, 'grupo' | 'dias' | 'parcial' | 'pagasDelAnio'>
  tramos: Tramo[]
  avisos: string[]
  /** Lo que cobra de sueldo en un año con lo que rige al final del mes, por su jornada y con las pagas. En céntimos. Sin lo variable. */
  anual: number
}
export type ResultadoBruto = { ok: true; bruto: Bruto } | { ok: false; faltan: string[] }

const CERO = Fraccion.de(0n), UNO = Fraccion.de(1n)
const dos = (n: number): string => String(n).padStart(2, '0')
const fechaDe = (anio: number, mes: number, dia: number): string => `${anio}-${dos(mes)}-${dos(dia)}`
const enEspanol = (f: string): string => f.split('-').reverse().join('/')
const ultimoDia = (anio: number, mes: number): number => new Date(Date.UTC(anio, mes, 0)).getUTCDate()
const deLunesAViernes = (f: string): boolean => { const d = new Date(`${f}T00:00:00Z`).getUTCDay(); return d > 0 && d < 6 }
const cent = (f: Fraccion): Fraccion => Fraccion.centimos(f.aCentimos())
const enCentimos = (f: Fraccion): number => f.aCentimos()
/** Con punto y sin ceros de más, para volver a leerlo: 0.625. Diez decimales, que en una jornada sobran. */
const escribir = (f: Fraccion): string => { const x = f.por(Fraccion.de(10n ** 10n)).sinDecimales().n; return `${x / 10n ** 10n}.${String(x % 10n ** 10n).padStart(10, '0')}`.replace(/\.?0+$/, '') }
/** «Dar de alta» guarda SALARIO_BASE si no se dice otro. */
const codigoDe = (p: FilaPactada): string => (p.concepto_codigo === 'SALARIO_BASE' ? 'salario_base' : p.concepto_codigo)
/** Los años cumplidos ese día. */
const aniosEn = (desde: string, dia: string): number => Math.max(0, Number(dia.slice(0, 4)) - Number(desde.slice(0, 4)) - (dia.slice(5) < desde.slice(5) ? 1 : 0))

/** La última que empezó, si sigue: una condición nueva manda sobre la anterior aunque nadie la haya cerrado. */
function queRige<T extends { vigente_desde: string; vigente_hasta: string | null }>(filas: readonly T[], dia: string): T | null {
  let ultima: T | null = null
  for (const f of filas) {
    if (f.vigente_desde > dia) continue
    if (ultima && ultima.vigente_desde === f.vigente_desde) throw new DatoMalo(`Hay dos datos distintos desde el ${enEspanol(f.vigente_desde)}: sobra uno.`)
    if (!ultima || f.vigente_desde > ultima.vigente_desde) ultima = f
  }
  return ultima && (ultima.vigente_hasta === null || ultima.vigente_hasta >= dia) ? ultima : null
}

export function calcularBruto(d: DatosBruto): ResultadoBruto {
  try { return calcular(d) } catch (e) {
    if (e instanceof DatoMalo) return { ok: false, faltan: [e.message] }
    throw e
  }
}

/** Lo que rige unos días seguidos. */
type Fila = FilaPactada & Partial<Pick<FilaDeTabla, 'tabla' | 'unidad' | 'meses'>>
const esDeTabla = (p: Fila): p is Fila & FilaDeTabla => p.tabla !== undefined
interface Regla { clave: string; condicion: FilaCondicion; salario: Fila[]; antiguedad: number; desde: string; hasta: string; naturales: number; laborables: number }

function calcular(d: DatosBruto): ResultadoBruto {
  const faltan: string[] = [], avisos: string[] = []
  const no = (...f: string[]): ResultadoBruto => ({ ok: false, faltan: [...new Set(f)] })
  const delMes = ultimoDia(d.anio, d.mes), primero = fechaDe(d.anio, d.mes, 1), ultimo = fechaDe(d.anio, d.mes, delMes)
  const { fecha_alta: alta, fecha_baja: baja, fecha_fin_prevista: prevista } = d.contrato
  if (!alta) return no('Falta la fecha de alta.')
  if (baja && baja < alta) return no('La baja es anterior al alta.')
  if (alta > ultimo || (baja && baja < primero)) return no('No está de alta en este mes.')
  if (!baja && prevista && prevista < ultimo) return no(`El contrato acaba el ${enEspanol(prevista)}: falta su baja o su prórroga.`)
  const desde = alta > primero ? alta : primero, hasta = baja && baja < ultimo ? baja : ultimo
  const mesEntero = desde === primero && hasta === ultimo
  const fuera = d.ausencias.filter((a) => a.desde <= hasta && (a.hasta === null || a.hasta >= desde))
  if (fuera.length) return no(...fuera.map((a) => `Tiene «${a.nombre}» en el mes: aún no se calcula.`))
  if (!baja && prevista === ultimo) avisos.push(`El contrato acaba el ${enEspanol(ultimo)}, según lo previsto: si no se prorroga, faltan las vacaciones sin disfrutar, las pagas pendientes y la indemnización.`)
  if (baja && baja <= ultimo) avisos.push(`El contrato acaba el ${enEspanol(baja)}: faltan las vacaciones sin disfrutar, las pagas pendientes y la indemnización, si le tocan.`)

  // ── Qué rige cada día ──
  const conceptos = new Map(d.conceptos.map((c) => [c.codigo, c]))
  /** El concepto de base del que nace, aunque sea a través de otro del despacho. */
  const raiz = (codigo: string): string | null => {
    let c = conceptos.get(codigo)
    for (let n = 0; c && n < 20; n++) { if (!c.propio) return c.codigo; if (c.padre_base) return c.padre; c = conceptos.get(c.padre ?? '') }
    return null
  }
  const porCodigo = new Map<string, FilaPactada[]>()
  for (const p of d.salario) porCodigo.set(codigoDe(p), [...(porCodigo.get(codigoDe(p)) ?? []), p])
  const cuentaAntiguedad = usaAntiguedad(conceptos, [...porCodigo.keys()])
  const antiguedadDesde = d.contrato.antiguedad_reconocida ?? alta
  const tramos: Regla[] = []
  // La mínima a tiempo parcial va por las horas realmente trabajadas (Orden de cotización de 2026, art. 39.2): un festivo no cuenta. Sin saber su horario, de lunes a viernes.
  const esLaborable = (dia: string): boolean => deLunesAViernes(dia) && !d.festivos?.includes(dia)
  for (let n = Number(desde.slice(8)); n <= Number(hasta.slice(8)); n++) {
    const dia = fechaDe(d.anio, d.mes, n)
    const condicion = queRige(d.condiciones, dia)
    if (!condicion) return no(`Faltan las condiciones del contrato del ${enEspanol(dia)}.`)
    const suyo = [...porCodigo.values()].map((f) => queRige(f, dia)).filter((f): f is FilaPactada => f !== null)
    let salario: Fila[] = suyo
    const base = suyo.find((p) => raiz(codigoDe(p)) === 'salario_base')
    if (base?.origen !== 'pactado') {
      const t = tablaDelDia(d.tablas ?? [], condicion.convenio_codigo ?? null, condicion.categoria ?? null, dia)
      const que = (p: FilaPactada): string => raiz(codigoDe(p)) ?? codigoDe(p)
      // Si tuvo un sueldo pactado y se acabó, no se le baja a la tabla sin que nadie lo diga.
      const acabado = !base && d.salario.find((p) => p.origen === 'pactado' && raiz(codigoDe(p)) === 'salario_base' && p.vigente_desde <= dia)
      if (acabado) { if (!suyo.length) return no(`Falta el salario pactado del ${enEspanol(dia)}: el que tenía acabó${acabado.vigente_hasta ? ` el ${enEspanol(acabado.vigente_hasta)}` : ''}.`) }
      else if ('tabla' in t) {
        const tabla = filasDeTabla(t.tabla, dia, (f) => aniosEn(antiguedadDesde, f), raiz), enTabla = new Set(tabla.map(que))
        // Lo pactado con la persona manda sobre lo mismo de la tabla. Lo que se le guardó «del convenio» es una copia sin fecha: manda la tabla.
        const suyas = suyo.filter((p) => p.origen === 'pactado' || !enTabla.has(que(p))), tiene = new Set(suyas.map(que))
        for (const p of suyo) {
          const suya = tabla.find((x) => que(x) === que(p))
          if (p.origen === 'convenio' && suya && Fraccion.leer(p.importe).comparar(Fraccion.leer(suya.importe)) !== 0) avisos.push(`Tenía guardado del convenio ${escribirCentimos(enCentimos(Fraccion.leer(p.importe)))} € de «${conceptos.get(codigoDe(p))?.nombre ?? p.concepto_codigo}» y su tabla dice ${escribirCentimos(enCentimos(Fraccion.leer(suya.importe)))} €: va lo de la tabla.`)
        }
        salario = [...suyas, ...tabla.filter((p) => !tiene.has(que(p)))]
      } else if (!suyo.length) return no(`Falta el salario pactado del ${enEspanol(dia)}. ${t.falta}`)
    }
    const antiguedad = aniosEn(antiguedadDesde, dia)
    const c = condicion
    const clave = JSON.stringify([c.grupo_cotizacion, c.jornada, c.jornada === 'parcial' ? c.coef_parcial : null, c.jornada === 'parcial' ? c.horas_semana : null, c.pagas_anuales, c.pagas_prorrateadas,
      cuentaAntiguedad ? antiguedad : null, ...salario.map((s) => [codigoDe(s), String(s.importe), s.periodicidad, s.origen, ...(esDeTabla(s) ? [s.unidad, s.tabla.codigo, s.tabla.desde] : [])])])
    const ya = tramos.at(-1), laborable = esLaborable(dia) ? 1 : 0
    if (ya?.clave === clave) { ya.hasta = dia; ya.naturales++; ya.laborables += laborable } else tramos.push({ clave, condicion, salario, antiguedad, desde: dia, hasta: dia, naturales: 1, laborables: laborable })
  }

  // ── Grupo, jornada y salario: que se puedan usar ──
  const grupos = [...new Set(tramos.map((t) => Number(t.condicion.grupo_cotizacion ?? NaN)))]
  const grupo = grupos[0]
  if (!grupos.every((g) => Number.isInteger(g) && g >= 1 && g <= 11)) faltan.push('Falta el grupo de cotización, del 1 al 11.')
  else if (grupos.length > 1) faltan.push('Cambia de grupo de cotización dentro del mes: aún no se calcula.')
  const jornadaDe = (c: FilaCondicion): Fraccion | null => {
    if (c.jornada === 'completa') return UNO
    if (c.jornada !== 'parcial' || c.coef_parcial === null) return null
    const x = Fraccion.leer(c.coef_parcial)
    return x.comparar(CERO) > 0 && x.comparar(UNO) < 0 ? x : null
  }
  for (const t of tramos) {
    const suya = jornadaDe(t.condicion)
    if (!suya) faltan.push('Falta la jornada: si es completa o qué parte.')
    // Sin sueldo base unos días, o con dos, saldría una nómina de más o de menos.
    const sueldos = t.salario.filter((p) => raiz(codigoDe(p)) === 'salario_base')
    if (!sueldos.length && t.salario.every((p) => conceptos.has(codigoDe(p)))) faltan.push(`Falta el sueldo base desde el ${enEspanol(t.desde)}: solo hay otros conceptos.`)
    if (sueldos.length > 1) faltan.push(`Hay dos sueldos base el ${enEspanol(t.desde)}: sobra uno.`)
    // El mes de los grupos 1 a 7 es de treinta días todo el año: un sueldo por días saldría a 360.
    if (grupo <= 7 && sueldos.some((p) => esDeTabla(p) && p.unidad === 'dia')) faltan.push(`Su convenio paga a su categoría por días y su grupo de cotización es el ${grupo}, que va por meses: uno de los dos no es.`)
    if (sueldos.some((p) => Fraccion.leer(p.importe).n === 0n && conceptos.get(codigoDe(p))?.formula === null)) faltan.push('El sueldo base está a cero.')
    for (const p of t.salario) {
      const c = conceptos.get(codigoDe(p))
      const nombre = c?.nombre ?? p.concepto_codigo
      if (c && (c.liquidacion !== 'mes' || !['salarial', 'no_salarial', 'especie', 'deduccion'].includes(c.clase))) faltan.push(`«${nombre}» no es algo de todos los meses: no puede ir en el salario pactado.`)
      if (Fraccion.leer(p.importe).comparar(CERO) < 0) faltan.push(`«${nombre}» está en negativo.`)
      if (p.origen === 'pactado' && p.lote_id !== null) faltan.push('El salario está copiado de su última nómina de Cegid, que pudo no ser de un mes entero: hay que confirmar lo pactado.')
      if (esDeTabla(p)) { if (p.meses < 12) avisos.push(`Su convenio paga «${nombre}» ${p.meses} meses al año y aquí va en todos: si está de vacaciones este mes, sobra.`) }
      else if (p.origen === 'convenio') avisos.push('Lleva importes de la tabla del convenio, que no dice de qué año es ni qué entra en las pagas: hay que comprobarlo.')
      // Lo pactado va por la jornada y las pagas de cuando se pactó: si han cambiado después, ya no se sabe cuánto es.
      if (p.origen !== 'pactado' || p.vigente_desde >= t.condicion.vigente_desde) continue
      const entonces = queRige(d.condiciones, p.vigente_desde)
      const suyaEntonces = entonces && jornadaDe(entonces)
      if (!entonces || !suyaEntonces) faltan.push(`«${nombre}» es del ${enEspanol(p.vigente_desde)} y no se sabe con qué jornada se pactó.`)
      else {
        const pagas = (k: FilaCondicion): string => (k.pagas_anuales === 12 ? '12' : `${k.pagas_anuales ?? ''} ${k.pagas_prorrateadas ?? ''}`)
        const cambia = suya && suyaEntonces.comparar(suya) !== 0 ? 'La jornada cambió' : (p.periodicidad === 'paga' || c?.en_extra) && pagas(entonces) !== pagas(t.condicion) ? 'Las pagas cambiaron' : null
        if (cambia) faltan.push(`${cambia} después del ${enEspanol(p.vigente_desde)} y «${nombre}» sigue como estaba: falta decir cuánto cobra desde el ${enEspanol(t.condicion.vigente_desde)}.`)
      }
    }
  }
  if (faltan.length) return no(...faltan)
  if (cuentaAntiguedad && new Set(tramos.map((t) => t.antiguedad)).size > 1) avisos.push('Cumple un año más de antigüedad en el mes y aquí cuenta desde ese día: el convenio puede decir otra cosa.')

  for (const t of tramos) {
    const tabla = t.salario.find(esDeTabla)?.tabla
    if (tabla?.origen === 'cegid') avisos.push(`Su sueldo sale de la tabla que trajo Cegid, del ${enEspanol(tabla.desde)}: nadie la ha comprobado con el boletín.`)
    if (tabla && !tabla.antiguedad) avisos.push('La tabla de su convenio no dice si hay antigüedad: aquí no la lleva.')
    if (tabla?.grupo && tabla.grupo !== grupo) avisos.push(`Su categoría va en el grupo de cotización ${tabla.grupo} y su contrato dice el ${grupo}.`)
  }
  const subenAnios = new Set(tramos.map((t) => t.salario.find((p) => esDeTabla(p) && raiz(codigoDe(p)) === 'antiguedad')?.importe))
  if (subenAnios.size > 1 && tramos.some((t) => t.salario.some((p) => esDeTabla(p) && p.tabla.antiguedad?.cuenta === null))) {
    avisos.push('Le sube la antigüedad dentro del mes y aquí cuenta desde ese día: su convenio no dice desde cuándo.')
  }

  // ── Los días y las horas de cada tramo ──
  const mensual = grupo <= 7, diasMes = mensual ? 30 : delMes
  const laborablesMes = Array.from({ length: delMes }, (_, n) => fechaDe(d.anio, d.mes, n + 1)).filter(esLaborable).length
  const hechos = tramos.map((t, i) => {
    const jornada = jornadaDe(t.condicion) as Fraccion
    const dias = mensual && mesEntero && i === tramos.length - 1 ? t.naturales + 30 - delMes : t.naturales
    // Lo que no suma un día porque el mes ya tiene treinta, se dice.
    if (dias === 0) avisos.push(`Lo que cambia el ${enEspanol(t.desde)} no cuenta en este mes: con sueldo mensual, el mes es de 30 días.`)
    const alDia = t.condicion.horas_semana !== null && t.condicion.horas_semana !== undefined ? Fraccion.leer(t.condicion.horas_semana).entre(Fraccion.de(5n)) : d.horasDia ? Fraccion.leer(d.horasDia).por(jornada) : null
    return { ...t, jornada, dias, horas: alDia ? alDia.por(Fraccion.de(BigInt(t.laborables))) : null, horasMes: alDia ? alDia.por(Fraccion.de(BigInt(laborablesMes))) : null }
  })
  const parciales = hechos.filter((t) => t.jornada.comparar(UNO) !== 0)
  const porHoras = tramos.some((t) => t.salario.some((p) => conceptos.get(codigoDe(p))?.proporcional === 'horas')) && (!mesEntero || tramos.length > 1)
  if (parciales.length || porHoras) {
    if (!d.festivos) return no('Faltan los festivos del mes: la cotización mínima a tiempo parcial, y lo que se cobra por horas, van por las horas trabajadas.')
    const conHoras = porHoras ? hechos : parciales
    if (conHoras.some((t) => !t.horas)) return no('Faltan las horas a la semana, o las de la jornada completa de su convenio.')
    if (conHoras.reduce((s, t) => s.mas(t.horas ?? CERO), CERO).n === 0n) return no('Solo está de alta en fin de semana o festivo: faltan las horas trabajadas.')
  }

  // ── Lo que cobra en cada tramo ──
  let anual = CERO, alAnio = CERO
  const partes = hechos.map((t, i) => {
    const mes = { dias: t.dias, dias_mes: diasMes, coeficiente: escribir(t.jornada), antiguedad: t.antiguedad, ...(t.horas && t.horasMes ? { horas: escribir(t.horas), horas_mes: escribir(t.horasMes) } : {}) }
    const jornada = escribir(t.jornada)
    // La jornada multiplica el importe de la tabla, salvo si la fórmula del concepto ya la tiene en cuenta.
    const llevaJornada = (p: FilaPactada): boolean => p.origen === 'convenio' && t.jornada.comparar(UNO) !== 0 && !/\bcoeficiente\b/.test(conceptos.get(codigoDe(p))?.formula ?? '')
    /** Si entra en esa paga: lo dice el convenio o, si no, el concepto. */
    const entraEn = (paga: PagaConvenio, p: Fila): boolean => {
      const c = conceptos.get(codigoDe(p))
      if (!c || c.clase === 'deduccion') return false
      return esDeTabla(p) && paga.conceptos ? paga.conceptos.includes(codigoDe(p)) || paga.conceptos.includes(raiz(codigoDe(p)) ?? '') : p.periodicidad === 'paga' || c.en_extra
    }
    const delMesEntero = (p: Fila): Fraccion => (esDeTabla(p) ? alMes(p, diasMes, (q) => entraEn(q, p)) : Fraccion.leer(p.importe))
    let entradas = t.salario.map((p): Entrada => ({ codigo: codigoDe(p), importe: enCentimos(delMesEntero(p)), ...(llevaJornada(p) ? { jornada } : {}) }))
    let pagas = t.condicion.pagas_anuales ?? null, prorratea = t.condicion.pagas_prorrateadas ?? null
    // Con el sueldo de la tabla, las pagas son las del convenio. «12» en el contrato quiere decir que las cobra repartidas.
    const delConvenio = t.salario.find((p): p is Fila & FilaDeTabla => esDeTabla(p) && raiz(codigoDe(p)) === 'salario_base')?.tabla.pagas ?? []
    if (delConvenio.length) {
      if (pagas === 12) {
        prorratea = true
        if (t.salario.some((p) => p.periodicidad === 'paga')) faltan.push(`Su contrato dice 12 pagas, su convenio ${12 + delConvenio.length}, y tiene algo pactado «por paga»: no se sabe cuántas veces se cobra.`)
      }
      else if (pagas !== null && pagas !== 12 + delConvenio.length) faltan.push(`Su contrato dice ${pagas} pagas y su convenio, ${12 + delConvenio.length}.`)
      pagas = 12 + delConvenio.length
      if (prorratea === null && delConvenio.every((q) => q.prorratea === delConvenio[0].prorratea)) prorratea = delConvenio[0].prorratea
    }
    // Lo que vale un mes entero: todos sus días y todas sus horas.
    const mesCompleto = { ...mes, dias: diasMes, ...(mes.horas_mes ? { horas: mes.horas_mes } : {}) }
    let enPagas = CERO, dentro = 0
    const suya = t.salario.some((p) => raiz(codigoDe(p)) === 'prorrata_pagas')
    if (pagas === null && !suya) faltan.push('Faltan las pagas al año.')
    else if (pagas !== null && pagas > 12 && prorratea === null && !suya) faltan.push('Falta saber si las pagas extra van repartidas en cada mes.')
    else if (suya && prorratea === false && (pagas ?? 0) > 12) faltan.push('Lleva la parte de las pagas en el salario y, a la vez, dice que no se reparten.')
    else if (pagas !== null && pagas > 12 && !suya) {
      const doce = Fraccion.de(12n), unaPaga: PagaConvenio = { nombre: 'Paga extra', conceptos: null, dias: 30, prorratea }
      const lasPagas = delConvenio.length ? delConvenio : Array.from({ length: pagas - 12 }, () => unaPaga)
      const enPaga = t.salario.flatMap((p, n) => { const c = conceptos.get(codigoDe(p)); return c && lasPagas.some((q) => entraEn(q, p)) ? [{ p, n, c }] : [] })
      // Lo pactado «al mes» con las pagas prorrateadas ya las lleva dentro. Lo que sale de una fórmula, no.
      const yaDentro = (e: (typeof enPaga)[number]): boolean => prorratea === true && e.p.periodicidad === 'mes' && e.p.origen === 'pactado' && e.c.formula === null
      for (const e of enPaga) {
        if (e.c.clase !== 'salarial') faltan.push(`«${e.c.nombre}» no es sueldo y va por pagas: falta decir cuánto es al mes.`)
        else if (prorratea && e.c.proporcional === 'nada' && !yaDentro(e)) faltan.push(`«${e.c.nombre}» no va por días y entra en las pagas: falta decir cuánto es al mes, con todo.`)
      }
      // El importe del mes con las pagas dentro se parte: lo que es sueldo y lo que es de las pagas. Entre los dos, lo pactado.
      for (const e of enPaga) if (yaDentro(e) && e.c.proporcional !== 'nada') {
        const total = entradas[e.n].importe ?? 0
        const sueldo = enCentimos(Fraccion.centimos(total).por(doce).entre(Fraccion.de(BigInt(pagas))))
        entradas = entradas.map((y, n) => (n === e.n ? { ...y, importe: sueldo } : y))
        dentro += total - sueldo
      }
      const aparte = enPaga.filter((e) => !yaDentro(e))
      // Lo de la tabla se reparte entre doce a jornada completa y después se lleva a la suya, como hace Cegid. Con una fórmula o algo pactado, ya con su jornada.
      const deTabla = aparte.length > 0 && aparte.every((e) => e.p.origen === 'convenio' && e.c.formula === null)
      const suJornada = deTabla ? t.jornada : UNO
      /** Lo que vale una paga, sin redondear. */
      const vale = new Map<PagaConvenio, Fraccion>()
      for (const q of lasPagas) if (!vale.has(q)) {
        const suyas = entradas.map((e, n): Entrada => { const p = t.salario[n]; return { ...e, ...(esDeTabla(p) ? { importe: enCentimos(enLaPaga(p, q, (x) => entraEn(x, p))) } : {}), ...(deTabla ? { jornada: undefined } : {}) } })
        const codigos = new Set(aparte.filter((e) => entraEn(q, e.p)).map((e) => codigoDe(e.p)))
        vale.set(q, calcularConceptos(d.conceptos, suyas, mesCompleto).lineas.filter((l) => codigos.has(l.codigo)).reduce((x, l) => x.mas(l.exacto), CERO))
      }
      const sumar = (f: (paga: Fraccion) => Fraccion): Fraccion => lasPagas.reduce((x, q) => x.mas(f(vale.get(q) ?? CERO)), CERO)
      enPagas = sumar((x) => x).por(suJornada)
      if (!prorratea) anual = anual.mas(enPagas.por(Fraccion.de(BigInt(t.dias))))
      else {
        const alMes = sumar((x) => cent(x.entre(doce)))
        if (dentro && alMes.n) entradas = [...entradas, { codigo: 'prorrata_pagas', importe: dentro + enCentimos(alMes.por(suJornada)) }]
        else if (dentro || alMes.n) entradas = [...entradas, { codigo: 'prorrata_pagas', importe: dentro || enCentimos(alMes), ...(!dentro && suJornada.comparar(UNO) !== 0 ? { jornada } : {}) }]
      }
    }
    if (i === hechos.length - 1) {
      // Lo de todo el año con lo que rige al final. La parte de las pagas ya está en enPagas o, si iba dentro de lo pactado, en `dentro`.
      // Lo que la tabla da por días son 365, tenga este mes los que tenga.
      const veces = new Map(t.salario.map((p) => [codigoDe(p), esDeTabla(p) && p.unidad === 'dia' ? Fraccion.de(365n).entre(Fraccion.de(BigInt(diasMes))) : Fraccion.de(BigInt(p.meses ?? 12))]))
      const fijos = calcularConceptos(d.conceptos, entradas.slice(0, t.salario.length), mesCompleto).lineas.filter((l) => l.concepto.clase === 'salarial' && l.concepto.proporcional !== 'nada')
      alAnio = fijos.reduce((x, l) => x.mas(l.exacto.por(veces.get(l.codigo) ?? Fraccion.de(12n))), enPagas).mas(Fraccion.centimos(dentro * 12))
    }
    // Lo que no se reparte por días se cobra una vez, en el último tramo en que está.
    const sueltos = entradas.filter((e) => {
      const c = conceptos.get(e.codigo)
      if (c?.proporcional !== 'nada') return true
      const como = (x: (typeof hechos)[number]) => x.salario.filter((p) => codigoDe(p) === e.codigo).map((p) => `${String(p.importe)} ${p.periodicidad} ${p.origen === 'convenio' ? escribir(x.jornada) : ''}`)
      const luego = hechos.slice(i + 1).flatMap(como)
      if (luego.some((x) => x !== como(t)[0]) || (luego.length > 0 && c.formula !== null)) faltan.push(`«${c.nombre}» cambia dentro del mes y no va por días: falta decir cuánto es este mes.`)
      return luego.length === 0
    })
    return calcularConceptos(d.conceptos, sueltos, mes)
  })
  for (const p of partes) for (const n of p.noCalculados) faltan.push(...n.faltan.map((f) => (f.includes('«') ? f : `${n.nombre}: ${f}`)))
  if (faltan.length) return no(...faltan)

  // ── Los tramos, juntos ──
  const lineas = new Map<string, Linea>()
  for (const p of partes) for (const l of p.lineas) {
    const ya = lineas.get(l.codigo)
    if (!ya) { lineas.set(l.codigo, l); continue }
    const exacto = ya.exacto.mas(l.exacto)
    lineas.set(l.codigo, { ...ya, exacto, centimos: exacto.aCentimos(), cuenta: [ya, l].filter((x) => x.exacto.n !== 0n).map((x) => x.cuenta).join(' + ') || ya.cuenta })
  }
  const dias = hechos.reduce((s, t) => s + t.dias, 0)
  const completos = hechos.filter((t) => t.jornada.comparar(UNO) === 0).reduce((s, t) => s + t.dias, 0)
  if (new Set(hechos.map((t) => escribir(t.jornada))).size > 1) avisos.push('Cambia de jornada en el mes: la base mínima se mira con los tramos juntos, y la Seguridad Social los mira por separado.')
  const delAnio = dias ? enCentimos(anual.entre(Fraccion.de(BigInt(dias)))) : 0
  if (delAnio) avisos.push('Las pagas extra van aparte: el mes que se cobran, aquí no están.')
  comprobarConvenio(d, hechos[hechos.length - 1], enCentimos(alAnio), raiz, avisos)
  const ultimaJornada = hechos[hechos.length - 1].jornada
  return {
    ok: true,
    bruto: {
      calculo: {
        lineas: [...lineas.values()].sort((a, b) => a.concepto.orden - b.concepto.orden || (a.codigo < b.codigo ? -1 : 1)).map((l, entrada) => ({ ...l, entrada })), noCalculados: [],
        porRevisar: [...new Map(partes.flatMap((p) => p.porRevisar).map((c) => [c.codigo, c])).values()],
      },
      datos: {
        grupo, dias,
        ...(parciales.length ? { parcial: { horas: escribir(parciales.reduce((s, t) => s.mas(t.horas ?? CERO), CERO)), coeficiente: escribir(ultimaJornada), ...(completos ? { diasCompletos: completos } : {}) } } : {}),
        ...(delAnio ? { pagasDelAnio: [{ codigo: 'paga_extra', nombre: 'Pagas extra', anual: delAnio }] } : {}),
      },
      tramos: hechos.map((t) => ({ desde: t.desde, hasta: t.hasta, dias: t.dias, jornada: escribir(t.jornada), horas: t.horas ? escribir(t.horas) : null })),
      avisos: [...new Set(avisos)],
      anual: enCentimos(alAnio),
    },
  }
}

/** Quien tiene su sueldo pactado no puede cobrar al año menos que la tabla. Se compara el año entero, porque las pagas se pueden pactar de otra manera. */
function comprobarConvenio(d: DatosBruto, t: Regla, anual: number, raiz: (codigo: string) => string | null, avisos: string[]): void {
  // Sin `tablas` no se han buscado. Si todo sale de la tabla, no hay con qué comparar. Lo que el volcado puso en la persona ya avisa por su cuenta.
  if (!d.tablas || t.salario.every(esDeTabla) || t.salario.some((p) => raiz(codigoDe(p)) === 'salario_base' && p.origen === 'convenio' && !esDeTabla(p))) return
  if (!t.condicion.convenio_codigo) { avisos.push('No se sabe su convenio: no se ha podido comprobar que cobra al menos lo que dice.'); return }
  const suya = { ...t.condicion, vigente_desde: fechaDe(d.anio, d.mes, 1), pagas_anuales: null, pagas_prorrateadas: true }
  const r = calcularBruto({ ...d, salario: [], condiciones: [suya] })
  if (!r.ok) avisos.push(`No se ha podido comprobar que cobra al menos lo de su convenio: ${r.faltan.join(' ').replace(/^Falta el salario pactado del \S+ /, '')}`)
  // Un céntimo al mes es del redondeo.
  else if (anual + 12 < r.bruto.anual) avisos.push(`Cobra ${escribirCentimos(anual)} € al año y su convenio pide ${escribirCentimos(r.bruto.anual)} € para su categoría y su jornada: faltan ${escribirCentimos(r.bruto.anual - anual)} €.`)
}

/** Si alguno de esos conceptos, o de los que nombra su fórmula, mira los años de antigüedad. */
function usaAntiguedad(conceptos: ReadonlyMap<string, FilaConcepto>, codigos: readonly string[]): boolean {
  const vistos = new Set<string>(), cola = [...codigos]
  for (let codigo = cola.pop(); codigo !== undefined; codigo = cola.pop()) {
    if (vistos.has(codigo)) continue
    vistos.add(codigo)
    const l = leerFormula(conceptos.get(codigo)?.formula ?? '0')
    if (!l.ok) continue
    if (l.formula.datos.includes('antiguedad')) return true
    cola.push(...l.formula.conceptos)
  }
  return false
}

/** Los contratos de una persona que están de alta algún día del mes, en su orden: un recibo cada uno.
 *  Dos seguidos que cubren el mes entero suman los días reales (31, o 28 en febrero) y no 30: se dice, y decide una persona. */
export function contratosDelMes<T extends Pick<FilaContrato, 'fecha_alta' | 'fecha_baja'>>(contratos: readonly T[], anio: number, mes: number): { contratos: T[]; aviso: string | null } {
  const primero = fechaDe(anio, mes, 1), dias = ultimoDia(anio, mes), ultimo = fechaDe(anio, mes, dias)
  // Uno sin fecha de alta no se esconde: calcularBruto dirá que le falta.
  const suyos = contratos.filter((c) => (c.fecha_alta ?? '') <= ultimo && (c.fecha_baja === null || c.fecha_baja >= primero)).sort((a, b) => ((a.fecha_alta ?? '') < (b.fecha_alta ?? '') ? -1 : 1))
  const cuantos = (dia: string): number => suyos.filter((c) => c.fecha_alta !== null && c.fecha_alta <= dia && (c.fecha_baja === null || c.fecha_baja >= dia)).length
  const cadaDia = Array.from({ length: dias }, (_, n) => cuantos(fechaDe(anio, mes, n + 1)))
  if (cadaDia.some((n) => n > 1)) return { contratos: suyos, aviso: 'Tiene dos contratos a la vez: los topes de cotización se reparten entre los dos, y aquí no.' }
  return { contratos: suyos, aviso: suyos.length > 1 && dias !== 30 && cadaDia.every((n) => n === 1) ? `Sus contratos cubren el mes entero y, uno a uno, suman ${dias} días. Con sueldo mensual, el mes es de 30: hay que decidir.` : null }
}
