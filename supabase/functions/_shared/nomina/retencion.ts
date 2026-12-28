// NOM3b · La retención de IRPF de una nómina: qué se prevé que cobre la persona en el año, qué dice su modelo 145 y qué porcentaje se le aplica.
// Puro: recibe el neto del mes (neto.ts), lo ya cobrado en el año y el 145 (los trae _nom_personas, 20261228T1100) y usa el algoritmo de irpf.ts.
//
// LO QUE SE PREVÉ (Reglamento del IRPF, art. 83.2): lo ya cobrado este año en la empresa, más este mes, más un mes entero como los de ahora por cada uno que le quede de
// contrato hasta diciembre, más las pagas que se cobren aparte. Su Seguridad Social, igual. Lo ya cobrado es lo de Cegid o, desde que las haga Sumied, lo de Sumied.
// Si alguien del despacho escribe en el modelo 145 lo que se prevé cobrar, manda eso.
//
// EL QUE SE APLICA: el mayor entre el calculado, el que ha pedido la persona y el mínimo de su contrato. El que alguien pone a mano (nom_confirmar) manda sobre todos, y se dice.
//
// Si falta un dato no se supone: no hay porcentaje y se dice qué falta. Sin modelo 145 no falta nada: la ley dice que es la situación 3, sin hijos; se avisa igual.
//
// LO QUE ESPERA A NOM3c: regularizar cuando algo cambia a mitad de año. Se nota en que lo ya retenido no va al porcentaje que sale ahora: se avisa y decide una persona.
// LO QUE NO SE PUEDE SABER con los datos de hoy: si es una relación laboral especial (alta dirección, representantes de comercio), que lleva al menos el 15 %; si lo que cobró
// de variable el año pasado no se nota en el total; y las subidas ya acordadas para meses que aún no han llegado.

import { DatoMalo, escribirCentimos, Fraccion } from './formulas.ts'
import { calcularRetencion, type DatosRetencion, type Grado, type Hijo, type Mayor, type Retencion } from './irpf.ts'
import type { Neto } from './neto.ts'
import { LectorReglas, nombrarRegla, type FilaRegla } from './reglas.ts'

/** El último que ha firmado, hasta el final del mes. Los importes, en euros. */
export interface Modelo145 {
  situacion: number | null
  /** '33', '65' o 'AYUDA' (del 33 % con ayuda de otra persona), aquí y en hijos y ascendientes. */
  discapacidad: string | null
  hijos: unknown
  ascendientes: unknown
  pension: string | null
  alimentos: string | null
  vivienda: boolean | null
  /** Desde cuándo dice que se ha mudado por el trabajo. */
  mudanza_desde: string | null
  donde: string | null
  irregulares: string | null
  otros_gastos: string | null
  /** Lo que el despacho prevé que cobre este año. */
  prevision: string | null
}
export interface AnioPersona {
  /** Lo cobrado este año antes de este mes, con todos sus recibos. En euros. */
  meses: { mes: number; de: 'cegid' | 'sumied'; base: string; ss: string; retenido: string }[]
  /** Los meses de este año en que tenía contrato y no hay nómina. */
  faltan: number[]
  /** Los días de este año con contrato, antes de este mes. */
  dias_antes: number
  anterior: { meses: number; base: string } | null
}
export interface EntradaRetencion {
  cegid: string | null; pedida: string | null
  /** Los que pone su contrato. */
  minimo: string | null; maximo: string | null
  /** La que ha puesto una persona a mano. */
  confirmada?: string | null
  /** Desde que se puso a mano ha cambiado la de Cegid o la pedida. */
  ha_cambiado?: boolean
  modelo_145?: Modelo145 | null
  anio?: AnioPersona | null
}

/** Un mes entero con lo que rige al final de este. En céntimos. */
export interface MesTipo { base: number; ss: number; topado: boolean }
export interface DatosDelMes {
  anio: number
  mes: number
  contrato: { fecha_alta: string; fecha_fin_prevista: string | null; fecha_baja: string | null; clave: string | null }
  nacimiento: string | null
  /** La de su ficha, en tanto por ciento. Nulo si no se entiende. */
  discapacidad: number | null
  /** Las dos primeras cifras de su cuenta de cotización: dónde trabaja. */
  provincia: string
  /** Tiene más de un contrato este mes. */
  varios: boolean
  retencion: EntradaRetencion
  /** El neto de este mes. Aquí solo se miran sus bases y su Seguridad Social, que no dependen de la retención. */
  neto: Neto
  /** Lo que valen en un año las pagas que se cobran aparte, en céntimos. */
  pagas: number
  tipo: () => { ok: true; mes: MesTipo } | { ok: false; faltan: string[] }
  /** Las de la retención (claves irpf_…). */
  reglas: readonly FilaRegla[]
}

/** Lo que se guarda en el recibo, en nom_recibo.detalle.irpf. En céntimos, y los porcentajes en centésimas. */
export interface DetalleRetencion {
  aplicado: number
  de: 'calculada' | 'pedida' | 'contrato' | 'a_mano'
  /** Lo que sale de la ley, aunque se aplique otro. Nulo si no se ha podido calcular. */
  calculado: null | (Pick<Retencion, 'tipo' | 'importe' | 'base' | 'minimo' | 'cuota' | 'vivienda' | 'sinRetencion' | 'pasos'> & {
    prevision: Prevision
    /** Lo que explica el porcentaje y no deja nada a medias. */
    notas: string[]
  })
}
/** Lo que se prevé cobrar. Con `partes`, sumadas dan el total; sin ellas, lo ha escrito el despacho en el modelo 145. */
export interface Prevision { total: number; cotizaciones: number; partes: null | { cobrado: number; este_mes: number; lo_que_queda: number; pagas: number } }

export type ResultadoMes = { ok: false; motivos: string[] } | { ok: true; tipo: number; avisos: string[]; detalle: DetalleRetencion; usadas: FilaRegla[] }

const FORALES: Record<string, string> = { '01': 'Álava', '20': 'Gipuzkoa', '31': 'Navarra', '48': 'Bizkaia' }
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const dos = (n: number): string => String(n).padStart(2, '0')
const pct = (t: number): string => `${escribirCentimos(t)} %`
const enCentimos = (t: string): number => Fraccion.leer(t).aCentimos()
/** «12.5» → 1250. */
const enCentesimas = (t: string): number => Fraccion.leer(t).aCentimos()
/** Para el neto: 1235 → «12.35». */
export const escribirTipo = (t: number): string => `${Math.floor(t / 100)}.${dos(t % 100)}`
const diasEntre = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1
const juntar = (x: readonly string[]): string => (x.length < 2 ? x.join('') : `${x.slice(0, -1).join(', ')} y ${x[x.length - 1]}`)

/** Lo que se ve sin calcular nada. `fuera`: la ley no la pone Sumied, se escribe a mano. `faltan`: un dato que alguien puede poner. */
export function loQueImpide(d: Pick<DatosDelMes, 'anio' | 'mes' | 'nacimiento' | 'provincia' | 'varios' | 'retencion' | 'reglas'>): { fuera: string[]; faltan: string[] } {
  const fuera: string[] = [], faltan: string[] = []
  const m = d.retencion.modelo_145, a = d.retencion.anio
  if (d.provincia in FORALES) fuera.push(`Trabaja en ${FORALES[d.provincia]}, que tiene sus propias tablas.`)
  if (!d.reglas.some((r) => r.desde.slice(0, 4) <= String(d.anio) && (r.hasta === null || r.hasta.slice(0, 4) >= String(d.anio)))) fuera.push(`Sumied no tiene las tablas de ${d.anio}.`)
  if (d.varios) fuera.push('Tiene dos contratos este mes y la segunda va regularizada con la primera.')
  if (m?.donde === 'la_palma' && d.anio === 2026 && d.mes >= 9) fuera.push('Vive en La Palma, donde la retención cambió el 10/09/2026.')
  if (!d.nacimiento) faltan.push('Falta su fecha de nacimiento.')
  if (!a) faltan.push('Falta lo que ya ha cobrado este año.')
  else if (a.faltan.length && !hayPrevision(m)) {
    faltan.push(`${a.faltan.length === 1 ? 'Falta su nómina' : 'Faltan sus nóminas'} de ${juntar(a.faltan.map((n) => MESES[n - 1]))}: se traen de Cegid, o se escribe en su modelo 145 lo que se prevé que cobre este año.`)
  }
  return { fuera, faltan }
}
const hayPrevision = (m: Modelo145 | null | undefined): boolean => Boolean(m?.prevision && Number(m.prevision) > 0)

export const NO_SE_PUEDE = 'Su retención de IRPF no se puede calcular.'
export const A_MANO = 'Su retención de IRPF se pone a mano.'
/** En una frase, para el motivo de quien no se calcula. */
export function decirQueImpide(x: { fuera: readonly string[]; faltan: readonly string[] }): string[] {
  if (x.fuera.length) return [`${A_MANO} ${x.fuera.join(' ')}`]
  return x.faltan.length ? [`${NO_SE_PUEDE} ${x.faltan.join(' ')}`] : []
}

export function retencionDelMes(d: DatosDelMes): ResultadoMes {
  try { return decidir(d) } catch (e) {
    if (e instanceof DatoMalo) return { ok: false, motivos: [`${NO_SE_PUEDE} ${e.message}`] }
    throw e
  }
}

function decidir(d: DatosDelMes): ResultadoMes {
  const { confirmada = null, pedida, minimo, maximo } = d.retencion
  const impide = loQueImpide(d)
  const c = impide.fuera.length || impide.faltan.length ? { ok: false as const, faltan: impide.faltan } : calcular(d)
  const avisos: string[] = []
  const suya = pedida === null ? 0 : enCentesimas(pedida), alMenos = minimo === null ? 0 : enCentesimas(minimo)
  let aplicado: number, de: DetalleRetencion['de']

  if (confirmada !== null) {
    aplicado = enCentesimas(confirmada); de = 'a_mano'
    if (d.retencion.ha_cambiado) avisos.push(`Su retención se puso a mano (${pct(aplicado)}) y después ha cambiado la de Cegid o la que ha pedido: hay que mirarla.`)
    if (c.ok && !c.regularizar && aplicado < c.retencion.tipo) avisos.push(`Su retención se ha puesto a mano, el ${pct(aplicado)}, y por la ley le toca al menos el ${pct(c.retencion.tipo)}.`)
    if (!c.ok && !impide.fuera.length) avisos.push(`Su retención se ha puesto a mano, el ${pct(aplicado)}, y no se ha podido comprobar. ${c.faltan.join(' ')}`)
    if (aplicado < suya) avisos.push(`Ha pedido que le retengan el ${pct(suya)} y la que se ha puesto a mano es menor.`)
    if (aplicado < alMenos) avisos.push(`Su contrato pide retener al menos el ${pct(alMenos)}.`)
  } else {
    if (!c.ok) return { ok: false, motivos: decirQueImpide({ fuera: impide.fuera, faltan: c.faltan }) }
    aplicado = c.retencion.tipo; de = 'calculada'
    if (suya > aplicado) { aplicado = suya; de = 'pedida' }
    if (alMenos > aplicado) { aplicado = alMenos; de = 'contrato' }
    avisos.push(...c.avisos)
  }
  if (maximo !== null && aplicado > enCentesimas(maximo)) avisos.push(`Su contrato pide retener como mucho el ${pct(enCentesimas(maximo))} y se le retiene el ${pct(aplicado)}.`)

  if (!c.ok) return { ok: true, tipo: aplicado, avisos, detalle: { aplicado, de, calculado: null }, usadas: [] }
  const { tipo, importe, base, minimo: familiar, cuota, vivienda, sinRetencion, pasos, avisos: notas, usadas } = c.retencion
  return { ok: true, tipo: aplicado, avisos, detalle: { aplicado, de, calculado: { tipo, importe, base, minimo: familiar, cuota, vivienda, sinRetencion, pasos, prevision: c.prevision, notas } }, usadas }
}

type Calculada = { ok: false; faltan: string[] } | { ok: true; retencion: Retencion; prevision: Prevision; avisos: string[]; regularizar: boolean }

function calcular(d: DatosDelMes): Calculada {
  const avisos: string[] = [], m = d.retencion.modelo_145 ?? null
  const p = prever(d, avisos)
  if (!p.ok) return p
  const persona = leer145(m, d, avisos)
  if (!persona.ok) return persona
  const r = calcularRetencion(
    { ...persona.datos, retribucion: p.prevision.total, cotizaciones: p.prevision.cotizaciones, laboral: 'activo', contrato: duracion(d, avisos) },
    new LectorReglas(d.reglas, `${d.anio}-${dos(d.mes)}-${dos(new Date(Date.UTC(d.anio, d.mes, 0)).getUTCDate())}`),
  )
  if (!r.ok) return r
  // Lo que explica el porcentaje no deja nada a medias; un valor sin publicar, sí.
  avisos.push(...r.retencion.usadas.filter((f) => f.estado !== 'publicado').map((f) => `Aún sin confirmar: ${nombrarRegla(f)}.`))

  // ── ¿Va lo ya retenido al mismo porcentaje? Si no, algo ha cambiado en el año ──
  const antes = d.retencion.anio?.meses ?? []
  const cobrado = antes.reduce((s, x) => s + enCentimos(x.base), 0), retenido = antes.reduce((s, x) => s + enCentimos(x.retenido), 0)
  const seAplica = Math.max(r.retencion.tipo, enCentesimas(d.retencion.pedida ?? '0'), enCentesimas(d.retencion.minimo ?? '0'))
  let regularizar = false
  if (cobrado > 0) {
    // Una centésima, y lo que se mueve por redondear cada mes a céntimos.
    const lleva = (retenido * 10000) / cobrado
    regularizar = Math.abs(lleva - seAplica) > 1 + (antes.length * 5000) / cobrado
    if (regularizar) avisos.push(`Este año se le ha retenido el ${pct(Math.round(lleva))} y le sale el ${pct(seAplica)}: lo que queda de año hay que regularizarlo, y Sumied aún no lo hace. Pon a mano la que valga.`)
  }
  return { ok: true, retencion: r.retencion, prevision: p.prevision, avisos, regularizar }
}

/** Lo que va a cobrar en el año y su Seguridad Social. */
function prever(d: DatosDelMes, avisos: string[]): { ok: false; faltan: string[] } | { ok: true; prevision: Prevision } {
  const a = d.retencion.anio as AnioPersona
  const cobrado = a.meses.reduce((s, x) => s + enCentimos(x.base), 0), cotizado = a.meses.reduce((s, x) => s + enCentimos(x.ss), 0)
  const esteMes = d.neto.bases.irpf, fin = d.contrato.fecha_baja ?? d.contrato.fecha_fin_prevista

  // Los meses que le quedan: enteros, y los días del último si acaba a mitad. Un mes son 30 días.
  let enteros = 0, sueltos = 0, dias = a.dias_antes + diasDeContrato(d, d.mes)
  for (let n = d.mes + 1; n <= 12; n++) {
    const ultimo = new Date(Date.UTC(d.anio, n, 0)).getUTCDate(), primero = `${d.anio}-${dos(n)}-01`
    if (fin === null || fin >= `${d.anio}-${dos(n)}-${dos(ultimo)}`) enteros++
    else if (fin >= primero) sueltos = Math.min(30, Number(fin.slice(8)))
    dias += diasDeContrato(d, n)
  }
  let tipo: MesTipo = { base: 0, ss: 0, topado: false }
  if (enteros || sueltos || a.faltan.length || d.pagas) {
    const t = d.tipo()
    if (!t.ok) return t
    tipo = t.mes
  }
  const porMeses = (alMes: number): number => alMes * enteros + Math.round((alMes * sueltos) / 30)

  // Las pagas que se cobran aparte: las del tiempo que está en el año, menos lo que ya se le ha pagado de más sobre su mes normal.
  let pagas = 0
  if (d.pagas) {
    const delAnio = diasEntre(`${d.anio}-01-01`, `${d.anio}-12-31`)
    const suyos = a.dias_antes === diasEntre(`${d.anio}-01-01`, `${d.anio}-${dos(d.mes)}-01`) - 1 ? d.mes - 1 : (12 * a.dias_antes) / delAnio
    const pagado = Math.max(0, cobrado - Math.round(tipo.base * suyos))
    pagas = Math.max(0, Math.round((d.pagas * Math.min(dias, delAnio)) / delAnio) - pagado)
    avisos.push('Cobra las pagas aparte: para la retención, las que le quedan este año son una cuenta aproximada.')
  }
  const partes = { cobrado, este_mes: esteMes, lo_que_queda: porMeses(tipo.base), pagas }
  const total = cobrado + esteMes + partes.lo_que_queda + pagas, cotizaciones = cotizado + d.neto.trabajador + porMeses(tipo.ss)

  if (hayPrevision(d.retencion.modelo_145)) {
    const dicho = enCentimos(d.retencion.modelo_145?.prevision as string)
    if (dicho < cobrado + esteMes) return { ok: false, faltan: [`En su modelo 145 se prevé que cobre ${escribirCentimos(dicho)} € este año y ya lleva ${escribirCentimos(cobrado + esteMes)} €: hay que corregirlo.`] }
    // Lo que falta y lo que cambie cotiza como lo que se conoce, salvo si ya está en el tope.
    const conocido = total + tipo.base * a.faltan.length, suSS = cotizaciones + tipo.ss * a.faltan.length
    return { ok: true, prevision: { total: dicho, cotizaciones: tipo.topado || !conocido ? suSS : Math.round((suSS * dicho) / conocido), partes: null } }
  }
  // Lo variable del año pasado cuenta como mínimo de este (art. 83.2.1.ª). Solo se puede mirar por el total, con los dos años enteros.
  if (a.anterior?.meses === 12 && dias >= 365 && enCentimos(a.anterior.base) > total + 1200) {
    avisos.push(`El año pasado cobró ${escribirCentimos(enCentimos(a.anterior.base))} € y para este se prevén ${escribirCentimos(total)} €. Si es por comisiones, horas u otra cosa variable, la ley la cuenta también este año: se escribe en su modelo 145 lo que se prevé que cobre.`)
  }
  return { ok: true, prevision: { total, cotizaciones, partes } }
}

/** Los días de ese mes en que este contrato sigue en pie. */
function diasDeContrato(d: DatosDelMes, mes: number): number {
  const primero = `${d.anio}-${dos(mes)}-01`, ultimo = `${d.anio}-${dos(mes)}-${dos(new Date(Date.UTC(d.anio, mes, 0)).getUTCDate())}`, fin = d.contrato.fecha_baja ?? d.contrato.fecha_fin_prevista
  const desde = d.contrato.fecha_alta > primero ? d.contrato.fecha_alta : primero, hasta = fin !== null && fin < ultimo ? fin : ultimo
  return hasta < desde ? 0 : diasEntre(desde, hasta)
}

/** Un contrato temporal de menos de un año lleva al menos el 2 % (art. 86.2). Cuenta lo que se firmó, aunque acabe antes. */
function duracion(d: DatosDelMes, avisos: string[]): DatosRetencion['contrato'] {
  if (!/^[45]/.test(d.contrato.clave ?? '')) return 'general'
  const { fecha_alta: alta, fecha_fin_prevista: prevista, fecha_baja: baja } = d.contrato
  const fin = prevista !== null && (baja === null || prevista > baja) ? prevista : baja
  if (fin === null) {
    avisos.push('Su contrato es temporal y no dice cuándo acaba: la retención cuenta hasta diciembre y sin el mínimo del 2 % de los de menos de un año.')
    return 'general'
  }
  // Del 10/01/2026 al 09/01/2027 es un año.
  const unAnio = new Date(Date.UTC(Number(alta.slice(0, 4)) + 1, Number(alta.slice(5, 7)) - 1, Number(alta.slice(8)) - 1)).toISOString().slice(0, 10)
  return fin < unAnio ? 'menos_de_un_anio' : 'general'
}

// ── El modelo 145 ──

type Persona = Omit<DatosRetencion, 'retribucion' | 'cotizaciones' | 'laboral' | 'contrato'>

function leer145(m: Modelo145 | null, d: DatosDelMes, avisos: string[]): { ok: false; faltan: string[] } | { ok: true; datos: Persona } {
  const nacimiento = Number((d.nacimiento ?? '').slice(0, 4))
  if ((d.discapacidad === null || d.discapacidad >= 33) && !m?.discapacidad) avisos.push('Su ficha dice que tiene una discapacidad y su modelo 145 no: la retención solo cuenta la del modelo 145.')
  const enCeutaMelilla = d.provincia === '51' || d.provincia === '52'
  if (enCeutaMelilla && !m?.donde) avisos.push(`Trabaja en ${d.provincia === '51' ? 'Ceuta' : 'Melilla'} y su modelo 145 no dice si vive allí: la retención va sin la rebaja.`)
  if (!m) {
    avisos.push('No está su modelo 145: la retención se calcula como manda la ley en ese caso, situación 3 y sin hijos.')
    return { ok: true, datos: { nacimiento, situacion: 3 } }
  }
  if (m.situacion === null) avisos.push('Su modelo 145 no dice la situación familiar: la retención se calcula con la 3.')
  const faltan: string[] = []
  const grado = (x: unknown, de: string): { discapacidad?: Grado; ayuda?: boolean } => {
    const t = String(x ?? '').trim().toUpperCase()
    if (t === '') return {}
    if (t === '33' || t === '65') return { discapacidad: t }
    if (t === 'AYUDA') return { discapacidad: '33', ayuda: true }
    faltan.push(`En su modelo 145 no se entiende la discapacidad ${de}.`)
    return {}
  }
  const si = (x: unknown): boolean => x === true || x === 'true'
  const anioDe = (x: unknown): number => { const t = String(x ?? '').trim(); return /^\d{4}(-\d{2}-\d{2})?$/.test(t) ? Number(t.slice(0, 4)) : NaN }
  const lista = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((y): y is Record<string, unknown> => typeof y === 'object' && y !== null) : [])
  const hijos = lista(m.hijos).map((h, i): Hijo => {
    const g = grado(h.discapacidad, `del hijo ${i + 1}`)
    return { nacimiento: anioDe(h.nacimiento), ...(String(h.adopcion ?? '').trim() ? { adopcion: anioDe(h.adopcion) } : {}), ...g, ayuda: g.ayuda || si(h.ayuda), entero: si(h.entero) }
  })
  const mayores = lista(m.ascendientes).map((y, i): Mayor => {
    const g = grado(y.discapacidad, `del ascendiente ${i + 1}`)
    return { nacimiento: anioDe(y.nacimiento), ...g, ayuda: g.ayuda || si(y.ayuda), conviven: Number(y.conviven ?? NaN) }
  })
  const suya = grado(m.discapacidad, 'de la persona')
  if (faltan.length) return { ok: false, faltan }
  const dinero = (x: string | null): number => (x === null ? 0 : enCentimos(x))
  if (dinero(m.irregulares) || dinero(m.otros_gastos)) avisos.push('Su modelo 145 lleva rentas irregulares u otros gastos deducibles, y la retención aún no los cuenta.')
  const alli = m.donde === 'ceuta' ? '51' : m.donde === 'melilla' ? '52' : null
  return {
    ok: true,
    datos: {
      nacimiento, situacion: (m.situacion ?? 3) as 1 | 2 | 3, ...suya, hijos, mayores,
      pensionConyuge: dinero(m.pension), alimentos: dinero(m.alimentos), vivienda: Boolean(m.vivienda),
      // El año en que se muda y el siguiente.
      mudanza: m.mudanza_desde !== null && d.anio - Number(m.mudanza_desde.slice(0, 4)) <= 1,
      territorio: alli !== null ? { donde: 'ceuta_melilla', trabaja: enCeutaMelilla } : m.donde === 'la_palma' ? { donde: 'la_palma', trabaja: d.provincia === '38' } : null,
    },
  }
}
