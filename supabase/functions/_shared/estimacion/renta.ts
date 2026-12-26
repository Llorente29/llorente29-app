// supabase/functions/_shared/estimacion/renta.ts
//
// REN1 (19/12) · LA RENTA DESDE LOS LIBROS: el rendimiento de cada actividad de un autónomo en estimación directa, en las
// casillas del apartado de actividades en estimación directa del modelo 100 (0171–0227), sacado de los MISMOS apuntes que el
// 130 del 4T (libro de ingresos y libro de gastos del año, con la fecha del 130) más la amortización (fichas de Inmovilizado o la
// tecleada en la ficha de la actividad). Lo que sale aquí es la ENTRADA del motor de Renta (src/modules/conta/renta/motor):
// las casillas 0171–0217, 0219 y 0227 de cada actividad; el motor calcula 0180, 0218 y siguientes igual que aquí.
//
// Cada grupo de ERP10 (conta_grupo_estimacion: su «tipo oficial» es la línea del modelo 100) va a su casilla:
//   ingresos 01→0171 · 02→0172 · 03→0173 · 04→0174 · 05→0175 · 07→0178 · 08→0179 · 09→0177 · 06→0176 (VEN1, 26/12: el
//            IVA devengado que cuenta como ingreso de quien no deduce, como en ERP10);
//   gastos   01→0181 · 02→0182 · 03→0183 · 04→0184 · 05→0187 · 06→0188 · 07→0189 · 08→0185/0186 · 09→0186 · 10→0190 ·
//            11→0191 · 12→0192 · 13→0193 · 14→0199 · 15→0194 · 16→0198 · 17→0200 · 18→0202 · 19→0205 · 20→0206 · 21→0203 · 22→0208 ·
//            23→0227 · 24→0214 · 25→0215 · 26→0216 · 27→0217 · 28→0219 (solo normal) · 29 (bien de
//            inversión) no computa, como en el 130. COM1 (24/12): el 19 (IVA soportado que no se deduce) sí, como en ERP10.
// Los suplidos de las emitidas cuentan como «Otros ingresos» (0178), como en la casilla 01 del 130 y en ERP10 (CUA1, Julio 18/12).
// Grupo 08 («Seguridad social a cargo de la empresa»): en los despachos ahí va la cuota de autónomos del titular (medido 19/12:
// 195 apuntes «CUOTA AUTÓNOMO…», «SEGURIDAD SOCIAL…»). Va a (0186) salvo que sea del personal del mes (nóminas, BIE1) o la
// actividad tenga sueldos (grupo 04): entonces (0185), con aviso para revisarlo.
//
// REGLA 1 (espejo de ERP10): la suma de los ingresos (0180) de todas las actividades es la casilla 01 del 130 del 4T, y la de
// los gastos antes de la difícil justificación es su casilla 02 sin el 5 %. Se comprueba (`cuadre130`) y la pantalla lo dice.
// La difícil justificación va por actividad (art. 30.2.4.ª RIRPF: un % del rendimiento positivo de cada una, con un tope por
// contribuyente repartido en proporción, como el motor de Renta); el 130 la calcula sobre el total: con una sola actividad, o
// todas en positivo, es la misma. DJ1: el porcentaje y el tope del ejercicio salen de la misma tabla que el 130
// (dificilJustificacion.ts), y la Renta usa los del año entero (los del 4T del 130).
//
// Importes en céntimos. Puro: sin red ni base.

import { computaDe, conSuIvaAparte, eur, type ActividadLibro, type Anotacion, type Grupo } from './libro.ts'
import { dificilJustificacionDe, type DificilJustificacion } from './dificilJustificacion.ts'
import type { Regimen } from './regimen.ts'

/** Grupo de ingresos de ERP10 → casilla del modelo 100. */
export const CASILLA_INGRESOS: Readonly<Record<string, string>> = {
  '01': '0171', '02': '0172', '03': '0173', '04': '0174', '05': '0175', '06': '0176', '07': '0178', '08': '0179', '09': '0177',
}
/** Grupo de gastos de ERP10 → casilla del modelo 100 (el 08 y el 28 dependen del caso: ver arriba). */
export const CASILLA_GASTOS: Readonly<Record<string, string>> = {
  '01': '0181', '02': '0182', '03': '0183', '04': '0184', '05': '0187', '06': '0188', '07': '0189', '08': '0185', '09': '0186',
  '10': '0190', '11': '0191', '12': '0192', '13': '0193', '14': '0199', '15': '0194', '16': '0198', '17': '0200', '18': '0202',
  '19': '0205', '20': '0206', '21': '0203', '22': '0208', '23': '0227', '24': '0214', '25': '0215', '26': '0216', '27': '0217', '28': '0219',
}

/** Lo que dice cada casilla (modelo 100, apartado de actividades en estimación directa). */
export const TEXTO_CASILLA: Readonly<Record<string, string>> = {
  '0171': 'Ingresos de explotación',
  '0172': 'Ingresos financieros por aplazamiento o fraccionamiento de operaciones de la actividad',
  '0173': 'Ingresos por subvenciones corrientes',
  '0174': 'Imputación de ingresos por subvenciones de capital',
  '0175': 'Autoconsumo de bienes y servicios',
  '0176': 'I.V.A. devengado',
  '0177': 'Variación de existencias (incremento de existencias finales)',
  '0178': 'Otros ingresos',
  '0179': 'Transmisión de elementos con libertad de amortización: exceso de amortización',
  '0180': 'Total ingresos computables',
  '0181': 'Compra de existencias',
  '0182': 'Variación de existencias (disminución de existencias finales)',
  '0183': 'Otros consumos de explotación',
  '0184': 'Sueldos y salarios',
  '0185': 'Seguridad Social a cargo de la empresa',
  '0186': 'Seguridad Social o mutualidades alternativas del titular de la actividad',
  '0187': 'Indemnizaciones',
  '0188': 'Dietas y asignaciones de viaje del personal empleado',
  '0189': 'Aportaciones a sistemas de previsión social imputadas al personal empleado',
  '0190': 'Otros gastos de personal',
  '0191': 'Gastos de manutención del contribuyente',
  '0192': 'Arrendamientos y cánones',
  '0193': 'Reparaciones y conservación',
  '0194': 'Suministros (luz, agua, gas, telefonía e internet)',
  '0198': 'Otros suministros',
  '0199': 'Servicios de profesionales independientes',
  '0200': 'Primas de seguros',
  '0202': 'Otros servicios exteriores',
  '0203': 'Gastos financieros',
  '0205': 'IVA soportado',
  '0206': 'Otros tributos fiscalmente deducibles',
  '0208': 'Dotaciones del ejercicio para amortización del inmovilizado material',
  '0214': 'Pérdidas por insolvencias de deudores',
  '0215': 'Incentivos al mecenazgo: convenios de colaboración en actividades de interés general',
  '0216': 'Incentivos al mecenazgo: gastos en actividades de interés general',
  '0217': 'Otros conceptos fiscalmente deducibles (excepto provisiones)',
  '0218': 'Suma de gastos deducibles',
  '0219': 'Provisiones fiscalmente deducibles',
  '0220': 'Total gastos deducibles (normal)',
  '0221': 'Diferencia (simplificada)',
  '0222': 'Provisiones deducibles y gastos de difícil justificación',
  '0223': 'Total gastos deducibles (simplificada)',
  '0224': 'Rendimiento neto',
  '0227': 'Dotaciones del ejercicio para amortización del inmovilizado inmaterial',
}

/** Las casillas de gastos que suma (0218), como el modelo: [0181]–[0194] + [0198]–[0200] + [0202] + [0203] + [0205] + [0206] + [0208] + [0227] + [0214]–[0217]. */
const GASTOS_0218 = ['0181', '0182', '0183', '0184', '0185', '0186', '0187', '0188', '0189', '0190', '0191', '0192', '0193', '0194',
  '0198', '0199', '0200', '0202', '0203', '0205', '0206', '0208', '0227', '0214', '0215', '0216', '0217']
const INGRESOS_0180 = ['0171', '0172', '0173', '0174', '0175', '0176', '0177', '0178', '0179']

export type Tono = 'mal' | 'rev'
export interface AvisoRenta { tono: Tono; texto: string }

/** Una línea del desglose: lo que un grupo de una actividad pone en una casilla. */
export interface LineaRenta { casilla: string; tipo: 'ingresos' | 'gastos'; grupo: string | null; descripcion: string; n: number; importe: number; como: string }

export interface ActividadRenta {
  actividadId: string | null
  nombre: string
  modalidad: 'normal' | 'simplificada'
  /** Las casillas de entrada del motor de Renta (0171–0217, 0219, 0227) y las calculadas (0180, 0218, 0220–0224). */
  casillas: Record<string, number>
  lineas: LineaRenta[]
}

export interface ResultadoRenta {
  actividades: ActividadRenta[]
  /** Lo que el libro lleva y no computa (IVA, bienes de inversión, sin grupo, provisiones en simplificada). */
  noComputan: LineaRenta[]
  avisos: AvisoRenta[]
  totales: { ingresos: number; gastos: number; dificil: number; rendimiento: number }
  /** DJ1 · El porcentaje, el tope y la norma de la difícil justificación del año. */
  dificilRegla: DificilJustificacion
  /** REGLA 1 · Lo mismo que el 130 del 4T: ingresos = su 01; gastos antes del 5 % = su 02 sin el 5 %. */
  cuadre130: { ingresos: number; gastos: number; ingresosRenta: number; gastosRenta: number; cuadra: boolean }
}

export interface EntradaRenta {
  regimen: Regimen
  /** DJ1 · El año de la Renta: decide el porcentaje y el tope de la difícil justificación. */
  ejercicio: number
  actividades: readonly ActividadLibro[]
  /** Las anotaciones del libro de ingresos del año (todo el año: el 130 del 4T acumulado). */
  ingresos: readonly Anotacion[]
  /** Las del libro de gastos del año con la fecha del 130 (con el personal del mes) y la amortización de las fichas (grupos 22/23). */
  gastos: readonly Anotacion[]
  gruposIngresos: readonly Grupo[]
  gruposGastos: readonly Grupo[]
  /** La amortización del año tecleada en la ficha de las actividades SIN fichas de bienes (va a 0208). */
  amortizacionTecleada: ReadonlyMap<string, number>
  /** Lo que da el 130 del 4T de esos libros, para el cuadre: su 01 y su 02 sin el 5 %. */
  del130: { ingresos: number; gastosSinDificil: number }
}

const POR_ASIGNAR = 'Actividad por asignar'

export function rendimientoRenta(e: EntradaRenta): ResultadoRenta {
  if (e.regimen !== 'directa_normal' && e.regimen !== 'directa_simplificada') {
    throw new Error(e.regimen === 'objetiva'
      ? 'En módulos (estimación objetiva) el rendimiento no sale de los libros: va por signos e índices (modelo 131).'
      : 'La empresa no está en estimación directa: la Renta desde los libros es solo para autónomos en estimación directa.')
  }
  const modalidad = e.regimen === 'directa_normal' ? 'normal' : 'simplificada'
  const avisos: AvisoRenta[] = []
  const noComputan: LineaRenta[] = []
  const catI = new Map(e.gruposIngresos.map((g) => [g.codigo, g]))
  const catG = new Map(e.gruposGastos.map((g) => [g.codigo, g]))
  const ids = new Set(e.actividades.map((a) => a.id))
  const una = e.actividades.length === 1 ? e.actividades[0].id : null
  // Un apunte sin actividad va a la única que haya; con varias, a «Actividad por asignar» (aviso rojo): la Renta va por
  // actividad y no se reparte en silencio (el libro ya decidió lo que podía con los criterios de ACT1).
  const actDe = (a: Anotacion): string | null => (a.actividadId && ids.has(a.actividadId) ? a.actividadId : una)

  const bloques = new Map<string, ActividadRenta>()
  const bloque = (id: string | null): ActividadRenta => {
    const k = id ?? '—'
    let b = bloques.get(k)
    if (!b) {
      const a = e.actividades.find((x) => x.id === id)
      b = { actividadId: id, nombre: a ? `${a.numero ? `${a.numero} · ` : ''}${a.descripcion}` : POR_ASIGNAR, modalidad, casillas: {}, lineas: [] }
      bloques.set(k, b)
    }
    return b
  }
  const lineaEn = (xs: LineaRenta[], l: Omit<LineaRenta, 'n' | 'importe'>, importe: number) => {
    const y = xs.find((x) => x.casilla === l.casilla && x.tipo === l.tipo && x.grupo === l.grupo && x.como === l.como)
    if (y) { y.n++; y.importe += importe } else xs.push({ ...l, n: 1, importe })
  }
  const poner = (b: ActividadRenta, l: Omit<LineaRenta, 'n' | 'importe'>, importe: number) => {
    b.casillas[l.casilla] = (b.casillas[l.casilla] ?? 0) + importe
    lineaEn(b.lineas, l, importe)
  }
  const fuera = (l: Omit<LineaRenta, 'n' | 'importe'>, importe: number) => lineaEn(noComputan, l, importe)

  // Ingresos. VEN1 · El I.V.A. que cuenta como ingreso, como un apunte más en su grupo (el 06), igual que ERP10.
  for (const a of e.ingresos.flatMap(conSuIvaAparte)) {
    const g = a.grupo ? catI.get(a.grupo) : undefined
    const b = bloque(actDe(a))
    if (!a.grupo || !g || !g.casilla130) {
      fuera({ casilla: '—', tipo: 'ingresos', grupo: a.grupo, descripcion: g?.descripcion ?? (a.grupo ? `Grupo ${a.grupo} (no está en el catálogo)` : 'Sin grupo'), como: g?.noComputa ? 'No computa (como en el 130)' : 'Sin grupo que compute: no entra en el 130 ni en la Renta' }, computaDe(a))
      continue
    }
    const casilla = CASILLA_INGRESOS[a.grupo]
    if (!casilla) { fuera({ casilla: '—', tipo: 'ingresos', grupo: a.grupo, descripcion: g.descripcion, como: 'Grupo sin casilla en la Renta' }, computaDe(a)); continue }
    poner(b, { casilla, tipo: 'ingresos', grupo: a.grupo, descripcion: g.descripcion, como: `Grupo ${a.grupo} · ${g.tipoOficial}` }, computaDe(a))
    if (a.suplido) poner(b, { casilla: '0178', tipo: 'ingresos', grupo: a.grupo, descripcion: 'Suplidos de las emitidas', como: 'Suplidos: cuentan en la 01 del 130, como en ERP10' }, a.suplido)
  }

  // Gastos. Primero, qué actividades tienen sueldos (grupo 04): decide el 08.
  const conSueldos = new Set(e.gastos.filter((a) => a.grupo === '04' && a.base !== 0).map((a) => actDe(a) ?? '—'))
  // COM1 · El I.V.A. que va al gasto, como un apunte más en su grupo (el 19), igual que ERP10.
  const gastos: Anotacion[] = e.gastos.flatMap(conSuIvaAparte)
  for (const a of gastos) {
    const g = a.grupo ? catG.get(a.grupo) : undefined
    const id = actDe(a)
    const b = bloque(id)
    if (!a.grupo || !g || !g.casilla130) {
      fuera({ casilla: '—', tipo: 'gastos', grupo: a.grupo, descripcion: g?.descripcion ?? (a.grupo ? `Grupo ${a.grupo} (no está en el catálogo)` : 'Sin grupo'), como: g?.noComputa ? 'No deducible (como en el 130)' : a.grupo === '30' ? 'Bien de inversión: se amortiza (grupos 22 y 23)' : a.grupo === '29' ? 'Suplido, o bien de inversión que se amortiza (grupos 22 y 23)' : 'Sin grupo que compute: no entra en el 130 ni en la Renta' }, computaDe(a))
      continue
    }
    if (a.grupo === '28' && modalidad === 'simplificada') {
      fuera({ casilla: '—', tipo: 'gastos', grupo: a.grupo, descripcion: g.descripcion, como: 'Provisiones: en simplificada no se deducen aparte; van dentro de la difícil justificación (art. 30.2.4.ª RIRPF)' }, computaDe(a))
      continue
    }
    let casilla = CASILLA_GASTOS[a.grupo]
    let como = `Grupo ${a.grupo} · ${g.tipoOficial}`
    // La mutua del personal del mes (grupo 09, BIE1) es de los trabajadores, no del titular.
    if (a.grupo === '09' && a.origen === 'personal') { casilla = '0185'; como = 'Grupo 09 · mutua del personal (nóminas del mes)' }
    if (a.grupo === '08') {
      if (a.origen === 'personal') como = 'Grupo 08 · Seguridad Social del personal (nóminas del mes)'
      else if (conSueldos.has(id ?? '—')) como = 'Grupo 08 · con sueldos en la actividad: Seguridad Social a cargo de la empresa'
      else { casilla = '0186'; como = 'Grupo 08 · sin sueldos en la actividad: es la cuota del titular (RETA o mutualidad)' }
    }
    if (a.origen === 'amortizacion') como = `Grupo ${a.grupo} · amortización de las fichas de Inmovilizado`
    if (!casilla) { fuera({ casilla: '—', tipo: 'gastos', grupo: a.grupo, descripcion: g.descripcion, como: 'Grupo sin casilla en la Renta' }, computaDe(a)); continue }
    poner(b, { casilla, tipo: 'gastos', grupo: a.grupo, descripcion: g.descripcion, como }, computaDe(a))
  }
  for (const [id, importe] of e.amortizacionTecleada) {
    if (!importe) continue
    poner(bloque(ids.has(id) ? id : null), { casilla: '0208', tipo: 'gastos', grupo: '22', descripcion: 'Amortización tecleada en la ficha de la actividad', como: 'Amortización del año tecleada en la ficha (sin fichas de bienes)' }, importe)
  }

  // Avisos.
  const sin = bloques.get('—')
  if (sin) avisos.push({ tono: 'mal', texto: `Hay apuntes con la actividad por asignar (${sin.lineas.reduce((s, l) => s + l.n, 0)}): la Renta va por actividad. Asígnales la actividad en los libros.` })
  for (const b of bloques.values()) {
    if (b.lineas.some((l) => l.grupo === '08' && l.casilla === '0185' && !l.como.includes('nóminas'))) {
      avisos.push({ tono: 'rev', texto: `${b.nombre}: tiene sueldos y gastos en el grupo 08 que no son de las nóminas del mes; van a (0185). Si alguno es la cuota de autónomos del titular, va en (0186) (el resultado no cambia).` })
    }
    if ((b.casillas['0179'] ?? 0) !== 0) avisos.push({ tono: 'rev', texto: `${b.nombre}: hay ingresos por transmisión de elementos (grupo 08). En la Renta solo es rendimiento el exceso de amortización de un bien con libertad de amortización (0179); el resto es ganancia patrimonial.` })
  }
  const nProv = noComputan.filter((l) => l.grupo === '28' && l.tipo === 'gastos')
  if (nProv.length) avisos.push({ tono: 'rev', texto: `Provisiones (grupo 28) por ${eur(nProv.reduce((s, l) => s + l.importe, 0))} €: en simplificada no se deducen aparte, y el 130 sí las cuenta en la 02.` })
  const sinGrupo = noComputan.filter((l) => !l.grupo || l.descripcion.includes('no está en el catálogo'))
  if (sinGrupo.length) avisos.push({ tono: 'mal', texto: `Hay ${sinGrupo.reduce((s, l) => s + l.n, 0)} apuntes sin grupo (o con un grupo que no existe): no entran ni en el 130 ni en la Renta.` })

  // Las calculadas de cada actividad, como el motor de Renta.
  const lista = [...bloques.values()].sort((a, b) => (a.actividadId === null ? 1 : b.actividadId === null ? -1 : a.nombre.localeCompare(b.nombre, 'es', { numeric: true })))
  const suma = (c: Record<string, number>, ks: readonly string[]) => ks.reduce((s, k) => s + (c[k] ?? 0), 0)
  for (const b of lista) {
    const c = b.casillas
    c['0180'] = suma(c, INGRESOS_0180)
    c['0218'] = suma(c, GASTOS_0218)
    if (modalidad === 'normal') { c['0220'] = c['0218'] + (c['0219'] ?? 0); c['0224'] = c['0180'] - c['0220'] }
    else c['0221'] = c['0180'] - c['0218']
  }
  // Difícil justificación (simplificada): el % del año de cada (0221) positiva, tope por contribuyente repartido en proporción.
  const dj = dificilJustificacionDe(e.ejercicio)
  if (modalidad === 'simplificada') {
    const brutos = lista.map((b) => (b.casillas['0221'] > 0 ? Math.round((b.casillas['0221'] * dj.porcentaje) / 100) : 0))
    const total = brutos.reduce((s, x) => s + x, 0)
    let resto = Math.min(total, dj.tope)
    const ultima = brutos.reduce((u, x, k) => (x > 0 ? k : u), -1)
    lista.forEach((b, k) => {
      const parte = total <= dj.tope || brutos[k] === 0 ? brutos[k] : k === ultima ? resto : Math.round((dj.tope * brutos[k]) / total)
      resto -= parte
      b.casillas['0222'] = parte
      b.casillas['0223'] = b.casillas['0218'] + parte
      b.casillas['0224'] = b.casillas['0180'] - b.casillas['0223']
    })
  }
  const tot = (k: string) => lista.reduce((s, b) => s + (b.casillas[k] ?? 0), 0)
  const ingresosRenta = tot('0180')
  // El 130 cuenta las provisiones (grupo 28) en la 02 también en simplificada: el cuadre las suma para comparar igual.
  const gastosRenta = tot('0218') + tot('0219') + nProv.reduce((s, l) => s + l.importe, 0)
  const cuadra = ingresosRenta === e.del130.ingresos && gastosRenta === e.del130.gastosSinDificil
  if (!cuadra) avisos.unshift({ tono: 'mal', texto: `No cuadra con el 130 del 4T: ingresos ${eur(ingresosRenta)} € frente a ${eur(e.del130.ingresos)} € de su 01; gastos ${eur(gastosRenta)} € frente a ${eur(e.del130.gastosSinDificil)} € de su 02 sin la difícil justificación.` })
  return {
    actividades: lista,
    noComputan,
    avisos,
    totales: { ingresos: ingresosRenta, gastos: tot('0218') + tot('0219'), dificil: tot('0222'), rendimiento: tot('0224') },
    dificilRegla: dj,
    cuadre130: { ingresos: e.del130.ingresos, gastos: e.del130.gastosSinDificil, ingresosRenta, gastosRenta, cuadra },
  }
}

/** Las casillas de entrada del motor de Renta de una actividad (sin las calculadas). */
export function entradaMotor(a: ActividadRenta): Record<string, number> {
  const fuera = new Set(['0180', '0218', '0220', '0221', '0222', '0223', '0224'])
  return Object.fromEntries(Object.entries(a.casillas).filter(([k, v]) => !fuera.has(k) && v !== 0))
}
