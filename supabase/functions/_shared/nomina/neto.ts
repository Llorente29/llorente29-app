// NOM2a · Del bruto al neto: las bases, las cuotas de cada contingencia, la retención, el líquido y lo que cuesta.
// Puro: recibe los devengos ya calculados (conceptos.ts), los valores del día (reglas.ts) y los datos del mes, y no lee nada.
//
// Si falta algo no se calcula y dice qué falta: nunca cero. Si algo queda a medias (un valor sin publicar, un concepto sin revisar, unos
// atrasos que cotizan en otros meses), se calcula, lo dice en `avisos` y sale «Provisional»: no se puede aprobar.
//
// Cómo se redondea, fijado con las 160 nóminas ya hechas por Cegid (27/12/2026; las 160 dan la Seguridad Social del trabajador y de la empresa):
//   · cada contingencia por su lado, y la del trabajador aparte de la de la empresa: no el total por la suma de los tipos;
//   · sobre la base de todo el mes, pasando por cuatro decimales: 1.381,34 × 0,67 % = 9,254978 → 9,2550 → 9,26;
//   · accidentes, en cambio, por trozos (lo trabajado y cada baja) y directo a céntimos;
//   · la base mínima se lleva a los días y se redondea, y con ella se compara.
//
// Las normas son la Orden de cotización de cada año (docs/conta/fuentes/textos): el número de los artículos es el de la de 2026.
// Cada nómina, con su propio LectorReglas: es él quien apunta lo que se ha usado y lo que falta.
// Quien llama trae ya hechas dos cosas: la base de cada día de baja (NOM5) y el porcentaje de retención (NOM3).

import type { Calculo, Linea } from './conceptos.ts'
import { DatoMalo, escribirCentimos, Fraccion } from './formulas.ts'
import { decirQueFalta, enCentesimas, type Actividad, type Ambito, type FilaRegla, type LectorReglas } from './reglas.ts'

export interface Situacion {
  /** baja: enfermedad, accidente, nacimiento… cotiza por su base de cada día. sin_sueldo: de alta y sin cobrar, por la mínima (art. 7). */
  motivo: 'baja' | 'sin_sueldo'
  dias: number
  /** En céntimos. La de la baja: la del mes anterior a que empezara, entre sus días (art. 6). */
  baseDiaria?: number
  /** La prestación se la paga la Seguridad Social o la mutua directamente: su parte de cuota no la descuenta la empresa. */
  pagoDirecto?: boolean
}

export interface DatosNeto {
  /** Grupo de cotización. Del 1 al 7 se cotiza por meses de 30 días; del 8 al 11, por los días reales. */
  grupo: number
  /** Para el desempleo. «indefinido» vale también para sustitución, relevo, formativos y discapacidad del 33 % o más (art. 33.2.a). */
  contrato: 'indefinido' | 'temporal'
  /** Los días que cotizan por lo cobrado, sin los de `situaciones`. En los grupos 1 a 7, un mes entero son 30. */
  dias: number
  /** Solo a tiempo parcial: las horas del mes por las que se cobra, con los festivos, y la parte de la jornada completa. */
  parcial?: { horas: number | string; coeficiente: number | string }
  /** La actividad con la que cotiza la cuenta, en cada clasificación: hasta 2025, la de 2009. Se coge la del día. */
  actividades: readonly Actividad[]
  ocupacion?: string | null
  trabajo?: string | null
  /** El porcentaje de retención: '2' o '12.35'. */
  irpf: number | string
  /** Lo que se cobra más de una vez al año y NO va ya repartido en las líneas: su importe de todo el año, en céntimos (art. 1.1, segunda). */
  pagasDelAnio?: readonly { nombre: string; anual: number }[]
  situaciones?: readonly Situacion[]
  /** Los días de vacaciones que se pagan al acabar el contrato. Obligatorio si hay una línea de vacaciones no disfrutadas. */
  diasVacaciones?: number
  /** Lo que la ley obliga a pagar por el despido o el fin del contrato, en céntimos. Obligatorio si hay una indemnización con límite. */
  indemnizacionLegal?: number
  /** La prestación que la empresa adelanta y se descuenta de los seguros sociales, en céntimos. */
  pagoDelegado?: number
  /** Acaba en este mes un contrato de duración determinada de menos de 30 días (art. 28). */
  acabaContratoCorto?: boolean
}

export type Contingencia = 'comunes' | 'equidad' | 'desempleo' | 'garantia_salarial' | 'formacion' | 'incapacidad_temporal' | 'invalidez_y_muerte'
  | 'horas_extra' | 'horas_extra_mayor' | 'solidaridad' | 'contrato_corto'
export interface Cuota { contingencia: Contingencia; paga: 'trabajador' | 'empresa'; base: number; tipo: number | null; centimos: number; cuenta: string }
/** Un trozo de la base. `limite` dice si lo que sale de lo cobrado se ha tenido que subir a la mínima o bajar a la máxima. */
export interface Trozo { que: 'mes' | Situacion['motivo'] | 'vacaciones' | 'otros_meses'; dias: number | null; calculada: number; base: number; limite: 'minima' | 'maxima' | null; cuenta: string }

/** Todo en céntimos. */
export interface Neto {
  devengado: number
  bases: { comunes: Trozo[]; accidentes: Trozo[]; totalComunes: number; totalAccidentes: number; irpf: number; irpfAtrasos: number; exentoIrpf: number }
  cuotas: Cuota[]
  trabajador: number
  empresa: number
  pagoDelegado: number
  retencion: { base: number; tipo: number; centimos: number; cuenta: string }[]
  retenido: number
  /** Lo cobrado en especie: está en el devengado y ya se ha entregado, así que se resta para llegar al líquido. */
  especie: number
  /** Anticipos, embargos, préstamos y cuotas. */
  descuentos: number
  liquido: number
  /** Devengado más la cuota de la empresa, menos lo que ha adelantado. */
  coste: number
  provisional: boolean
  avisos: string[]
  /** Los valores de la ley que ha usado. */
  usadas: FilaRegla[]
}
export type ResultadoNeto = { ok: true; neto: Neto } | { ok: false; faltan: string[] }

const CERO = Fraccion.de(0n), TREINTA = Fraccion.de(30n)
const sumar = (a: readonly number[]): number => a.reduce((x, y) => x + y, 0)
const pct = (tipo: number): string => `${escribirCentimos(tipo)} %`
const dias = (n: number): string => (n === 1 ? '1 día' : `${n} días`)

/** Base (céntimos) por tipo (centésimas de punto), directo a céntimos. El medio céntimo, hacia arriba. */
export const cuotaDirecta = (base: number, tipo: number): number => Math.floor((base * tipo * 2 + 10000) / 20000)
/** Lo mismo, pasando antes por cuatro decimales de euro, como hace Cegid. */
export const cuotaACuatro = (base: number, tipo: number): number => Math.floor((Math.floor((base * tipo * 2 + 100) / 200) * 2 + 100) / 200)

export function calcularNeto(calculo: Calculo, reglas: LectorReglas, d: DatosNeto): ResultadoNeto {
  try { return calcular(calculo, reglas, d) } catch (e) {
    if (e instanceof DatoMalo) return { ok: false, faltan: [e.message] }
    throw e
  }
}

function calcular(calculo: Calculo, reglas: LectorReglas, d: DatosNeto): ResultadoNeto {
  const faltan: string[] = []
  const avisos: string[] = []
  const importe = (clave: string, ambito: Ambito = {}): Fraccion => Fraccion.centimos(reglas.centimos(clave, ambito) ?? 0)
  const tipo = (clave: string, ambito: Ambito = {}): number => reglas.tipo(clave, ambito) ?? 0
  const situaciones = d.situaciones ?? []
  const mensual = d.grupo <= 7

  // ── Lo que llega ──
  for (const n of calculo.noCalculados) faltan.push(...n.faltan.map((f) => (f.includes('«') ? f : `${n.nombre}: ${f}`)))
  if (!Number.isInteger(d.grupo) || d.grupo < 1 || d.grupo > 11) faltan.push('Falta el grupo de cotización, del 1 al 11.')
  if (d.contrato !== 'indefinido' && d.contrato !== 'temporal') faltan.push('Falta saber si el contrato es indefinido o temporal.')
  const diasDeSituacion = sumar(situaciones.map((s) => s.dias))
  const diasEnteros = [d.dias, ...situaciones.map((s) => s.dias), d.diasVacaciones ?? 0].every((n) => Number.isInteger(n) && n >= 0)
  if (!diasEnteros) faltan.push('Los días de cotización son enteros y no negativos.')
  // A tiempo parcial los días de baja son los naturales (art. 40): el mes de 31 no se corta.
  else if (d.dias > (mensual ? 30 : 31) || d.dias + diasDeSituacion > (mensual && !d.parcial ? 30 : 31)) faltan.push('Los días de cotización pasan de los del mes.')
  for (const s of situaciones) {
    if (s.motivo === 'baja' && !centimosBuenos(s.baseDiaria)) faltan.push('Falta la base de cotización de cada día de baja.')
  }
  const tipoIrpf = porcentaje(d.irpf)
  if (tipoIrpf === null) faltan.push('El porcentaje de retención va de 0 a 100, con dos decimales como mucho.')
  const horas = d.parcial ? Fraccion.leer(d.parcial.horas) : null
  const jornada = d.parcial ? Fraccion.leer(d.parcial.coeficiente) : Fraccion.de(1n)
  if (horas && horas.comparar(CERO) < 0) faltan.push('Las horas del mes no pueden ser negativas.')
  if (jornada.comparar(CERO) <= 0 || jornada.comparar(Fraccion.de(1n)) > 0) faltan.push('El coeficiente de jornada va de más de 0 a 1.')
  const deVacaciones = calculo.lineas.some((l) => l.concepto.liquidacion === 'vacaciones')
  if (deVacaciones && !d.diasVacaciones) faltan.push('Faltan los días de vacaciones no disfrutadas que se pagan.')
  if (!deVacaciones && d.diasVacaciones) faltan.push('Hay días de vacaciones no disfrutadas y ninguna línea que las pague.')
  const sinDescuentos = calculo.lineas.filter((l) => l.concepto.clase !== 'deduccion')
  const delegado = d.pagoDelegado ?? 0
  const repartida = calculo.lineas.find((l) => l.concepto.cotiza_cc === 'prorrata' || l.concepto.cotiza_at === 'prorrata')
  if (repartida && !d.pagasDelAnio?.length) faltan.push(`«${repartida.nombre}» cotiza repartida entre los doce meses: falta su importe del año.`)
  if (!centimosBuenos(delegado)) faltan.push('Lo que la empresa adelanta por la Seguridad Social se escribe en positivo.')
  else if (delegado > sumar(sinDescuentos.filter((l) => l.concepto.clase === 'prestacion').map((l) => l.centimos))) faltan.push('Se descuenta de los seguros sociales más prestación de la que se paga.')
  if (faltan.length) return { ok: false, faltan: [...new Set(faltan)] }

  // ── 1 · Lo que cotiza y lo que tributa de cada línea ──
  let legalCotiza = d.indemnizacionLegal ?? 0
  let legalTributa = legalCotiza
  const partes = sinDescuentos.map((l) => {
    const c = l.concepto
    const exceso = [c.cotiza_cc, c.cotiza_at, c.tributa].includes('exceso')
    let exentoCotiza = 0, exentoTributa = 0
    if (exceso && c.exento_por === 'indemnizacion_legal') {
      if (d.indemnizacionLegal === undefined) faltan.push(`Falta la indemnización que marca la ley para «${c.nombre}».`)
      if (c.cotiza_cc === 'exceso' || c.cotiza_at === 'exceso') { exentoCotiza = Math.min(legalCotiza, l.centimos); legalCotiza -= exentoCotiza }
      if (c.tributa === 'exceso') {
        // En el IRPF, además, con el techo de la ley (art. 7.e).
        legalTributa = Math.min(legalTributa, importe(c.exento_clave ?? 'exento_indemnizacion', c.exento_ambito ?? {}).aCentimos())
        exentoTributa = Math.min(legalTributa, l.centimos); legalTributa -= exentoTributa
      }
    } else if (exceso) exentoCotiza = exentoTributa = Math.min(exentoDe(l), l.centimos)
    const cotiza = (como: string) => (como === 'si' ? l.centimos : como === 'exceso' ? l.centimos - exentoCotiza : 0)
    return {
      liquidacion: c.liquidacion, nombre: c.nombre, comunes: cotiza(c.cotiza_cc), accidentes: cotiza(c.cotiza_at), extra: c.hora_extra, centimos: l.centimos, tributa: c.tributa,
      irpf: c.tributa === 'exceso' ? l.centimos - exentoTributa : c.tributa === 'no' ? 0 : l.centimos,
    }
  })
  /** El límite exento de una línea: por día o kilómetro, el suyo por los que sean; el seguro médico, el de un mes por cada persona. */
  function exentoDe(l: Linea): number {
    const c = l.concepto
    if (!c.exento_clave) { faltan.push(`«${c.nombre}» tiene una parte exenta y no dice cuál es su límite.`); return 0 }
    if (!l.unidades) { faltan.push(c.exento_por === 'persona_anio' ? `Falta a cuántas personas cubre «${c.nombre}».` : `Falta de cuántas unidades es «${c.nombre}».`); return 0 }
    const limite = importe(c.exento_clave, c.exento_ambito ?? {}).por(l.unidades)
    return (c.exento_por === 'persona_anio' ? limite.entre(Fraccion.de(12n)) : limite).aCentimos()
  }

  // ── 2 · Lo que se cobra más de una vez al año, repartido (art. 1.1, segunda) ──
  const diasF = Fraccion.de(BigInt(d.dias))
  const prorratas = (d.pagasDelAnio ?? []).map((p) => {
    if (!centimosBuenos(p.anual)) throw new DatoMalo(`El importe del año de «${p.nombre}» se escribe en positivo.`)
    return Fraccion.centimos(p.anual).por(diasF).entre(Fraccion.de(mensual ? 360n : 365n)).aCentimos()
  })

  // ── 3 y 4 · Las bases, con su mínima y su máxima ──
  // Mensual: el tope del mes entre 30 por los días. Diario: el del día. A tiempo parcial, la mínima va por horas (arts. 38 y 39); la máxima no baja.
  const enDias = (clave: 'tope_max' | 'base_min', ambito: Ambito, n: number): Fraccion => {
    const nF = Fraccion.de(BigInt(n))
    return mensual ? importe(`${clave}_mes`, ambito).por(nF).entre(TREINTA) : importe(`${clave}_dia`, ambito).por(nF)
  }
  const grupo = { grupo: d.grupo }
  const maximaDe = (n: number): number => enDias('tope_max', {}, n).aCentimos()
  const topeMinimo = (n: number): Fraccion => importe('tope_min_mes').por(Fraccion.de(BigInt(n))).entre(TREINTA)
  const trozo = (que: Trozo['que'], n: number | null, calculada: number, minima: number, maxima: number | null, cuenta: string): Trozo => {
    const base = Math.min(Math.max(calculada, minima), maxima ?? Infinity)
    return { que, dias: n, calculada, base, limite: base > calculada ? 'minima' : base < calculada ? 'maxima' : null, cuenta }
  }
  const delMes = partes.filter((p) => p.liquidacion === 'mes')
  const deVac = partes.filter((p) => p.liquidacion === 'vacaciones')
  const deOtros = partes.filter((p) => p.liquidacion !== 'mes' && p.liquidacion !== 'vacaciones')
  if (sumar(deOtros.map((p) => p.comunes)) < 0 || sumar(deOtros.map((p) => p.accidentes)) < 0) throw new DatoMalo('Lo de otros meses sale en negativo: esa cotización se devuelve en su mes, no en este.')
  if (partes.some((p) => p.extra && p.centimos < 0)) throw new DatoMalo('Las horas extra se escriben en positivo.')
  const bases = (cual: 'comunes' | 'accidentes'): Trozo[] => {
    const deGrupo = cual === 'comunes'
    const cobrado = [...delMes.map((p) => p[cual]).filter((n) => n !== 0), ...prorratas]
    const minimaMes = horas ? horas.por(deGrupo ? importe('base_min_hora', grupo) : importe('tope_min_hora')) : deGrupo ? enDias('base_min', grupo, d.dias) : topeMinimo(d.dias)
    // Un día de baja o sin sueldo no baja de la mínima del grupo a jornada completa (arts. 6.4 y 7); sin sueldo, a tiempo parcial, en su parte.
    const minimaDia = (n: number): Fraccion => (deGrupo ? enDias('base_min', grupo, n) : topeMinimo(n))
    const lista: Trozo[] = [trozo('mes', d.dias, sumar(cobrado), minimaMes.aCentimos(), maximaDe(d.dias), cobrado.map(escribirCentimos).join(' + ') || '0,00')]
    for (const s of situaciones) {
      const suya = s.motivo === 'baja' ? (s.baseDiaria ?? 0) * s.dias : 0
      const minima = s.motivo === 'sin_sueldo' ? minimaDia(s.dias).por(jornada).aCentimos() : d.parcial ? 0 : minimaDia(s.dias).aCentimos()
      lista.push(trozo(s.motivo, s.dias, suya, minima, maximaDe(s.dias), s.motivo === 'baja' ? `${escribirCentimos(s.baseDiaria ?? 0)} × ${dias(s.dias)}` : `la mínima de ${dias(s.dias)}`))
    }
    if (deVac.length) {
      // Se cotizan aparte, por sus días (art. 30). La norma solo nombra la máxima; Cegid las lleva también a la mínima, y aquí igual.
      const n = d.diasVacaciones ?? 0
      lista.push(trozo('vacaciones', n, sumar(deVac.map((p) => p[cual])), minimaDia(n).por(jornada).aCentimos(), maximaDe(n), deVac.map((p) => escribirCentimos(p[cual])).join(' + ')))
    }
    const otros = sumar(deOtros.map((p) => p[cual]))
    if (otros !== 0) lista.push(trozo('otros_meses', null, otros, 0, null, deOtros.filter((p) => p[cual] !== 0).map((p) => escribirCentimos(p[cual])).join(' + ')))
    return lista
  }
  for (const p of deOtros) {
    if (p.comunes !== 0 || p.accidentes !== 0) avisos.push(`«${p.nombre}» cotiza con los tipos y los topes de los meses a los que corresponde, y aquí va con los de este mes.`)
  }
  const comunes = bases('comunes'), accidentes = bases('accidentes')
  const totalComunes = sumar(comunes.map((t) => t.base)), totalAccidentes = sumar(accidentes.map((t) => t.base))
  /** Lo que en un pago directo no le descuenta la empresa al trabajador. */
  const directo = (lista: Trozo[]): number => sumar(situaciones.map((s, i) => (s.pagoDirecto ? lista[i + 1].base : 0)))

  // ── 5, 6 y 7 · Las cuotas ──
  const cuotas: Cuota[] = []
  const poner = (contingencia: Contingencia, base: number, clave: string, ambito: Ambito, quien: 'trabajador' | 'empresa') => {
    const t = tipo(clave, { ...ambito, paga: quien })
    cuotas.push({ contingencia, paga: quien, base, tipo: t, centimos: cuotaACuatro(base, t), cuenta: `${escribirCentimos(base)} × ${pct(t)}` })
  }
  const deTrabajador = { comunes: totalComunes - directo(comunes), accidentes: totalAccidentes - directo(accidentes) }
  const extras = (['resto', 'fuerza_mayor'] as const).map((t) => ({ t, base: sumar(partes.filter((p) => p.extra === t).map((p) => p.centimos)) })).filter((x) => x.base > 0)
  if (d.parcial && extras.some((x) => x.t === 'resto')) avisos.push('A tiempo parcial no se pueden hacer horas extra, salvo por fuerza mayor: si son horas complementarias, van con su concepto.')
  // Solidaridad: lo cobrado que pasa de la máxima, por tramos, en proporción a los días (art. 17). Existe desde 2025.
  const solidario = reglas.fecha >= '2025-01-01' && comunes[0].calculada > comunes[0].base ? comunes[0] : null
  const tramos: { tramo: number; base: number }[] = []
  if (solidario) {
    let desde = solidario.base
    for (const tramo of [1, 2, 3]) {
      const hasta = tramo === 3 ? Infinity : importe('solidaridad_hasta', { tramo }).por(diasF).entre(TREINTA).aCentimos()
      const base = Math.max(0, Math.min(solidario.calculada, hasta) - desde)
      if (base > 0) tramos.push({ tramo, base })
      desde = Math.max(desde, hasta)
    }
  }
  for (const quien of ['trabajador', 'empresa'] as const) {
    const cc = quien === 'trabajador' ? deTrabajador.comunes : totalComunes, at = quien === 'trabajador' ? deTrabajador.accidentes : totalAccidentes
    poner('comunes', cc, 'comunes', {}, quien)
    poner('equidad', cc, 'equidad', {}, quien)
    poner('desempleo', at, 'desempleo', { contrato: d.contrato }, quien)
    if (quien === 'empresa') poner('garantia_salarial', at, 'garantia_salarial', {}, quien)
    poner('formacion', at, 'formacion', {}, quien)
    for (const x of extras) poner(x.t === 'resto' ? 'horas_extra' : 'horas_extra_mayor', x.base, 'horas_extra', { tipo: x.t }, quien)
    for (const s of tramos) poner('solidaridad', s.base, 'solidaridad', { tramo: s.tramo }, quien)
  }
  const version = reglas.fecha >= '2026-01-01' ? '2025' : '2009'
  const at = reglas.accidentes({ actividad: d.actividades.find((a) => a.version === version) ?? null, ocupacion: d.ocupacion, trabajo: d.trabajo })
  // Lo trabajado, junto; cada baja, por su lado.
  const porTrozos = [sumar(accidentes.filter((t) => t.que !== 'baja' && t.que !== 'sin_sueldo').map((t) => t.base)), ...accidentes.filter((t) => t.que === 'baja' || t.que === 'sin_sueldo').map((t) => t.base)].filter((b) => b > 0)
  for (const [contingencia, t] of [['incapacidad_temporal', at?.incapacidadTemporal ?? 0], ['invalidez_y_muerte', at?.invalidezYMuerte ?? 0]] as const) {
    cuotas.push({
      contingencia, paga: 'empresa', base: totalAccidentes, tipo: t, centimos: sumar(porTrozos.map((b) => cuotaDirecta(b, t))),
      cuenta: porTrozos.map((b) => `${escribirCentimos(b)} × ${pct(t)}`).join(' + ') || '0,00',
    })
  }
  if (d.acabaContratoCorto) {
    const c = importe('contrato_corto', { paga: 'empresa' }).aCentimos()
    cuotas.push({ contingencia: 'contrato_corto', paga: 'empresa', base: 0, tipo: null, centimos: c, cuenta: escribirCentimos(c) })
  }

  // ── 8 · La retención ──
  const irpf = sumar(partes.filter((p) => p.tributa !== 'atrasos').map((p) => p.irpf)), irpfAtrasos = sumar(partes.filter((p) => p.tributa === 'atrasos').map((p) => p.irpf))
  const retencion: Neto['retencion'] = []
  const retener = (base: number, t: number) => {
    if (base < 0) throw new DatoMalo('La base de la retención sale negativa.')
    retencion.push({ base, tipo: t, centimos: cuotaDirecta(base, t), cuenta: `${escribirCentimos(base)} × ${pct(t)}` })
  }
  retener(irpf, tipoIrpf ?? 0)
  if (irpfAtrasos !== 0) retener(irpfAtrasos, tipo('retencion_atrasos'))

  faltan.push(...reglas.faltan.map((f) => decirQueFalta(f, reglas.fecha)))
  if (faltan.length) return { ok: false, faltan: [...new Set(faltan)] }

  // ── 9 y 10 · El líquido y el coste ──
  const devengado = sumar(partes.map((p) => p.centimos))
  const especie = sumar(sinDescuentos.filter((l) => l.concepto.clase === 'especie').map((l) => l.centimos))
  const descuentos = sumar(calculo.lineas.filter((l) => l.concepto.clase === 'deduccion').map((l) => l.centimos))
  const trabajador = sumar(cuotas.filter((c) => c.paga === 'trabajador').map((c) => c.centimos)), empresa = sumar(cuotas.filter((c) => c.paga === 'empresa').map((c) => c.centimos))
  const retenido = sumar(retencion.map((r) => r.centimos))
  const liquido = devengado - especie - trabajador - retenido - descuentos
  if (liquido < 0) avisos.push('El líquido sale negativo: los descuentos pasan de lo cobrado.')
  if (reglas.provisional) avisos.push(`Usa ${reglas.sinPublicar.length === 1 ? 'un valor' : `${reglas.sinPublicar.length} valores`} de la ley sin publicar o sin comprobar.`)
  for (const c of calculo.porRevisar) avisos.push(`Nadie ha revisado cómo cotiza y tributa «${c.nombre}».`)
  return {
    ok: true,
    neto: {
      devengado, bases: { comunes, accidentes, totalComunes, totalAccidentes, irpf, irpfAtrasos, exentoIrpf: devengado - irpf - irpfAtrasos }, cuotas, trabajador, empresa, pagoDelegado: delegado,
      retencion, retenido, especie, descuentos, liquido, coste: devengado + empresa - delegado, provisional: avisos.length > 0, avisos: [...new Set(avisos)], usadas: reglas.usadas,
    },
  }
}

const centimosBuenos = (c: number | undefined): boolean => c !== undefined && Number.isSafeInteger(c) && c >= 0
/** En centésimas de punto. Nulo si no es un porcentaje. */
function porcentaje(v: number | string): number | null {
  try { const t = enCentesimas(v); return t <= 10000 ? t : null } catch { return null }
}
