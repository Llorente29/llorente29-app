// NOM3a · El porcentaje de retención del IRPF de una nómina: el del principio del año (calcularRetencion) y el nuevo cuando algo cambia (regularizarRetencion).
// Puro: recibe lo que se prevé cobrar en el año, la situación de la persona y los valores del día (reglas.ts, claves «irpf_…»), y no lee nada.
//
// Es el algoritmo que publica la Agencia Tributaria, paso a paso y en su orden: docs/conta/fuentes/textos/aeat-retenciones-algoritmo-2026-enero, 2026-septiembre y 2027.
// Entre corchetes, el nombre que da el algoritmo a cada cosa. Los tres son el mismo cálculo; lo que cambia de un año a otro está en las reglas, no aquí:
//   · 2027: la rebaja de la cuota a quien cobra cerca del salario mínimo [REDUSMI]. En 2026 su límite es 0 €: no hay.
//   · La Palma se trata como Ceuta y Melilla solo desde el 10/09/2026: antes, su parte de la cuota es el 100 %.
// Se calcula con fracciones exactas, como manda el algoritmo, y se redondea o se corta solo donde él lo dice: el tipo se corta a dos decimales, no se redondea.
//
// Si falta algo o no cuadra, no calcula y dice qué: nunca un 0 % por defecto. Las edades cuentan por el año de nacimiento, no por el día.
//
// LO QUE NO HACE, y quien llama tiene que saber (NOM3b):
//   · prever lo que se va a cobrar en el año y su Seguridad Social, ni decidir si el contrato dura menos de un año;
//   · subir al porcentaje que pide la persona (modelo 145) ni a los límites de su contrato: aquí sale el de la ley, que es el mínimo legal;
//   · los tipos fijos (administradores, cursos, atrasos: 35, 19 o 15 %), los no residentes, Navarra y el País Vasco;
//   · los jornales sueltos (se multiplica el jornal por 100) y los pensionistas con dos pagadores.

import { DatoMalo, escribirCentimos, Fraccion } from './formulas.ts'
import { decirQueFalta, type Ambito, type FilaRegla, type LectorReglas } from './reglas.ts'

/** Grado reconocido: '33' es del 33 % a menos del 65 %; '65', del 65 % o más. */
export type Grado = '33' | '65'
interface Allegado {
  /** Año de nacimiento. */
  nacimiento: number
  discapacidad?: Grado | null
  /** Con un 33 %, necesita ayuda de otra persona o tiene movilidad reducida. Con un 65 % ya va incluido. */
  ayuda?: boolean
}
export interface Hijo extends Allegado {
  /** Año de adopción o acogida, si lo es. */
  adopcion?: number | null
  /** Solo cuenta para esta persona. Si no, por mitad. */
  entero: boolean
}
export interface Mayor extends Allegado {
  /** Con cuántos hijos o nietos convive, contando a esta persona. */
  conviven: number
}
export type Donde = 'ceuta_melilla' | 'la_palma'

/** Todo lo de dinero, en céntimos y del año entero. */
export interface DatosRetencion {
  /** Lo que va a cobrar en el año natural, en dinero y en especie, sin atrasos de otros años [RETRIB]. */
  retribucion: number
  /** Su parte de la Seguridad Social [COTIZACIONES]. */
  cotizaciones: number
  /** La reducción del 30 % por lo generado en más de dos años [IRREGULAR1] y las de sistemas de previsión y derechos antiguos [IRREGULAR2]. */
  irregulares?: number
  otrasReducciones?: number
  /** Año de nacimiento. */
  nacimiento: number
  /** La del modelo 145: 1, solo con hijos a su cargo; 2, el cónyuge no pasa de 1.500 €; 3, lo demás, y quien no ha dicho nada. */
  situacion: 1 | 2 | 3
  laboral: 'activo' | 'pensionista' | 'desempleo' | 'otra'
  /** especial: relación laboral especial dependiente, salvo artistas (van en menos_de_un_anio), penados y personas con discapacidad (en general). */
  contrato: 'general' | 'menos_de_un_anio' | 'especial'
  discapacidad?: Grado | null
  ayuda?: boolean
  /** Se ha mudado de municipio para aceptar el trabajo: el año del cambio y el siguiente. */
  mudanza?: boolean
  hijos?: readonly Hijo[]
  mayores?: readonly Mayor[]
  /** Lo que paga por orden del juez: pensión al cónyuge [CONYUGE] y alimentos a los hijos [ANUALIDADES]. */
  pensionConyuge?: number
  alimentos?: number
  /** Paga la hipoteca de su vivienda, comprada antes de 2013, y lo ha comunicado [PRESVIV]. */
  vivienda?: boolean
  /** Vive allí [RESICEME]; trabaja allí, además [RENCEME]. */
  territorio?: { donde: Donde; trabaja: boolean } | null
}

/** Por qué cambia: las once causas del algoritmo, en su orden. */
export const MOTIVOS = ['base', 'minimo', 'pension_conyuge', 'alimentos', 'situacion', 'deja_territorio', 'llega_territorio', 'trabaja_fuera', 'vivienda', 'sin_vivienda', 'otras'] as const
export type Motivo = (typeof MOTIVOS)[number]

/** Lo que había antes del cambio. En «otras» (sigue o vuelve tras acabar un contrato), solo lo cobrado y lo retenido. */
export interface Antes {
  motivos: readonly Motivo[]
  /** Lo ya cobrado este año [PERCIBIDO] y lo ya retenido [RETENIDO]. */
  cobrado: number
  retenido: number
  /** Los del último cálculo: retribucion [RETRIBA], importe [IMPORTEA], base [BASEA], minimo [MINPERFAA] y tipo [TIPOA], en centésimas. */
  retribucion?: number
  importe?: number
  base?: number
  minimo?: number
  tipo?: number
  /** Dónde se había ganado lo cobrado, si era en uno de esos territorios [RENCEMEA]. */
  territorio?: Donde | null
  /** La deducción por vivienda del último cálculo [MINOPAGOA]; nulo si no la hubo nunca este año [MINORADO]. */
  vivienda?: number | null
}

export interface Paso { que: string; centimos: number }
export interface Retencion {
  /** En centésimas de punto: 1596 es el 15,96 %. */
  tipo: number
  /** Lo que se retiene en todo el año [IMPORTE]. Todo lo demás, también en céntimos. */
  importe: number
  base: number
  minimo: number
  cuota: number
  /** Lo que baja por la vivienda [MINOPAGO]. */
  vivienda: number
  /** No llega a lo que la ley libra de retención [EXENTOS]. Con un contrato de menos de un año, aun así lleva el tipo mínimo. */
  sinRetencion: boolean
  /** Cada lista suma su cifra: los pasos de la base dan la base; los del mínimo, el mínimo; los de la cuota, la cuota. */
  pasos: { base: Paso[]; minimo: Paso[]; cuota: Paso[] }
  /** Del tipo que saldría al que sale, en palabras: el mínimo del contrato, el máximo, el freno al subir a mitad de año. */
  avisos: string[]
  provisional: boolean
  usadas: FilaRegla[]
}
export type ResultadoRetencion = { ok: true; retencion: Retencion } | { ok: false; faltan: string[] }

const CERO = Fraccion.de(0n), CIEN = Fraccion.de(100n)
const euros = Fraccion.centimos
const maximo = (a: Fraccion, b: Fraccion): Fraccion => (a.comparar(b) < 0 ? b : a)
const minimo = (a: Fraccion, b: Fraccion): Fraccion => (a.comparar(b) > 0 ? b : a)
/** [TRUNCAR]: corta en el segundo decimal. 17,85964523 → 1785. */
const cortar = (f: Fraccion): number => Number(f.por(CIEN).sinDecimales().n)
const tanto = (t: number): Fraccion => Fraccion.de(BigInt(t), 10000n)
const pct = (t: number): string => `${escribirCentimos(t)} %`

export function calcularRetencion(d: DatosRetencion, reglas: LectorReglas): ResultadoRetencion {
  return conCuidado(() => {
    const c = calcularCuota(d, reglas)
    if (!c.ok) return c
    const { retribucion, cuota, territorio, viviendaVale } = c
    // [MINOPAGO]
    const vivienda = viviendaVale ? cortar(retribucion.por(c.tipoVivienda())) : 0
    const debido = maximo(cuota.por(territorio.parte).menos(euros(vivienda)), CERO)
    const suyo = cortar(debido.entre(retribucion).por(CIEN))
    const avisos = [...c.avisos]
    const tipo = conMinimo(suyo, d, territorio.reducido, reglas, avisos)
    return terminar(c, { tipo, importe: retribucion.por(tanto(tipo)).aCentimos(), vivienda, avisos }, reglas)
  })
}

export function regularizarRetencion(d: DatosRetencion, antes: Antes, reglas: LectorReglas): ResultadoRetencion {
  return conCuidado(() => {
    const c = calcularCuota(d, reglas)
    if (!c.ok) return c
    const { retribucion, cuota, territorio, viviendaVale } = c
    const alli = antes.territorio ? parteDe(antes.territorio, reglas) : null
    const faltan = loQueNoCuadra(d, antes, c, alli?.reducido ?? false)
    if (faltan.length) return { ok: false, faltan }
    const por = (m: Motivo): boolean => antes.motivos.includes(m)
    const cobrado = euros(antes.cobrado), retenido = euros(antes.retenido), queda = retribucion.menos(cobrado)

    // ── Lo que tocaría en todo el año [IMPORTEREG]: cada parte de lo cobrado, con lo de su territorio ──
    let anual = cuota
    if (por('llega_territorio')) anual = cobrado.por(cuota).mas(queda.por(cuota).por(territorio.parte)).entre(retribucion)
    else if (alli && (por('trabaja_fuera') || por('deja_territorio'))) anual = cobrado.por(cuota).por(alli.parte).mas(queda.por(cuota)).entre(retribucion)
    else if (territorio.reducido) anual = cuota.por(territorio.parte)

    // ── La vivienda [MINOPAGO] ──
    const previa = antes.vivienda ?? null
    let deVivienda = CERO
    const tipoVivienda = viviendaVale || por('sin_vivienda') ? c.tipoVivienda() : CERO
    if (por('vivienda')) deVivienda = viviendaVale ? euros(previa ?? 0).mas(queda.por(tipoVivienda)) : CERO
    else if (por('sin_vivienda')) deVivienda = euros(previa ?? 0).menos(queda.por(tipoVivienda))
    else if (por('otras')) deVivienda = viviendaVale ? queda.por(tipoVivienda) : CERO
    else if (previa !== null) deVivienda = viviendaVale ? euros(previa).mas(retribucion.menos(euros(antes.retribucion ?? 0)).por(tipoVivienda)) : euros(previa)
    if (viviendaVale) deVivienda = minimo(deVivienda, c.limiteVivienda.por(tipoVivienda))
    const vivienda = cortar(deVivienda)
    if (vivienda < 0) return { ok: false, faltan: ['La deducción por vivienda de antes es menor que la que hay que quitar: no cuadra.'] }

    // ── El tipo de lo que queda [TIPOREG] ──
    const avisos = [...c.avisos]
    const deLoQueQueda = (importe: Fraccion): number => Math.max(0, cortar(importe.menos(retenido).entre(queda).por(CIEN)))
    const enElAnio = (t: number): Fraccion => queda.por(tanto(t)).mas(retenido)
    let tipo = deLoQueQueda(anual.menos(euros(vivienda)))
    const techo = reglas.tipo('irpf_tipo_maximo', { territorio: territorio.reducido && alli?.reducido ? 'reducido' : 'general' }) ?? 0
    if (tipo > techo) { avisos.push(`Saldría el ${pct(tipo)} y no puede pasar del ${pct(techo)}.`); tipo = techo }
    tipo = conMinimo(tipo, d, territorio.reducido, reglas, avisos)

    // ── El freno al subir (art. 87.5): solo si lo único que cambia es la base, el mínimo, la pensión o los alimentos ──
    if (antes.motivos.every((m) => ['base', 'minimo', 'pension_conyuge', 'alimentos'].includes(m))) {
      const antesHabia = maximo(euros(antes.base ?? 0).menos(euros(antes.minimo ?? 0)), CERO)
      const ahoraHay = euros(c.base).menos(euros(c.minimo))
      const sube = ahoraHay.menos(antesHabia)
      if (sube.comparar(CERO) <= 0) {
        if (tipo > (antes.tipo ?? 0)) { avisos.push(`Saldría el ${pct(tipo)} y no puede subir: lo que tributa no ha aumentado.`); tipo = antes.tipo ?? 0 }
      } else {
        const antesSeRetenia = euros(antes.importe ?? 0)
        if (euros(enElAnio(tipo).aCentimos()).menos(antesSeRetenia).comparar(sube) > 0) {
          const frenado = deLoQueQueda(antesSeRetenia.mas(sube))
          if (frenado < tipo) { avisos.push(`Saldría el ${pct(tipo)}: se retendría más de lo que ha aumentado lo que tributa.`); tipo = frenado }
        }
      }
      tipo = conMinimo(tipo, d, territorio.reducido, reglas, avisos)
    }
    return terminar(c, { tipo, importe: enElAnio(tipo).aCentimos(), vivienda, avisos }, reglas)
  })
}

// ── De lo que se cobra a la cuota ──

interface Territorio { reducido: boolean; parte: Fraccion }
interface Cuota {
  ok: true
  retribucion: Fraccion
  /** Exacta, sin redondear [CUOTA]. */
  cuota: Fraccion
  base: number
  minimo: number
  sinRetencion: boolean
  pasos: Retencion['pasos']
  territorio: Territorio
  viviendaVale: boolean
  /** Se pide solo si hace falta: el lector apunta lo que se usa. */
  tipoVivienda: () => Fraccion
  limiteVivienda: Fraccion
  avisos: string[]
}

function calcularCuota(d: DatosRetencion, reglas: LectorReglas): Cuota | { ok: false; faltan: string[] } {
  const anio = Number(reglas.fecha.slice(0, 4))
  const mal = datosMal(d, anio)
  if (mal.length) return { ok: false, faltan: mal }
  const avisos: string[] = []
  const importe = (clave: string, ambito: Ambito = {}): Fraccion => euros(reglas.centimos(clave, ambito) ?? 0)
  const tipo = (clave: string, ambito: Ambito = {}): Fraccion => tanto(reglas.tipo(clave, ambito) ?? 0)
  const retribucion = euros(d.retribucion)

  // Quién cuenta: menores de 25 o con discapacidad; de 65 o más, o con discapacidad.
  const cuentanHijos = (d.hijos ?? []).filter((h) => anio - h.nacimiento < 25 || h.discapacidad)
  const cuentanMayores = (d.mayores ?? []).filter((m) => anio - m.nacimiento >= 65 || m.discapacidad)
  const sobran = (d.hijos ?? []).length - cuentanHijos.length, sobranMayores = (d.mayores ?? []).length - cuentanMayores.length
  if (sobran) avisos.push(sobran === 1 ? 'Un hijo cumple 25 años o más este año, sin discapacidad: no cuenta.' : `${sobran} hijos cumplen 25 años o más este año, sin discapacidad: no cuentan.`)
  if (sobranMayores) avisos.push(sobranMayores === 1 ? 'Un ascendiente no llega a 65 años, sin discapacidad: no cuenta.' : `${sobranMayores} ascendientes no llegan a 65 años, sin discapacidad: no cuentan.`)
  if (d.situacion === 1 && !cuentanHijos.length) return { ok: false, faltan: ['La situación familiar 1 exige al menos un hijo a su cargo que cuente. Si ya no lo tiene, es la 3.'] }
  // Del mayor al menor: el primero es el que más años tiene.
  const hijos = [...cuentanHijos].sort((a, b) => a.nacimiento - b.nacimiento)

  // ── La base [BASE] ── Cada cosa quita como mucho lo que queda: nunca sale negativa, y los pasos suman la base.
  const pasosBase: Paso[] = [{ que: 'Lo que cobra en el año', centimos: d.retribucion }]
  let queda = retribucion
  const quitar = (que: string, cuanto: Fraccion) => {
    const va = minimo(cuanto, queda)
    if (va.n === 0n) return
    queda = queda.menos(va)
    pasosBase.push({ que, centimos: -va.aCentimos() })
  }
  quitar('Seguridad Social', euros(d.cotizaciones))
  quitar('Rentas de más de dos años y otras reducciones', euros(d.irregulares ?? 0).mas(euros(d.otrasReducciones ?? 0)))
  const neto = queda // [RNT]
  quitar('Otros gastos', importe('irpf_gastos', { por: 'todos' }))
  if (d.mudanza) quitar('Mudanza por el trabajo', importe('irpf_gastos', { por: 'mudanza' }))
  if (d.laboral === 'activo' && d.discapacidad) quitar('Trabajar con discapacidad', importe('irpf_gastos', { por: d.discapacidad === '65' || d.ayuda ? 'discapacidad_65' : 'discapacidad_33' }))
  // [RED20], sobre el neto de antes de los otros gastos
  const hastaTramo = (tramo: number): Fraccion => importe('irpf_trabajo_hasta', { tramo })
  if (neto.comparar(hastaTramo(3)) < 0) {
    const tramo = neto.comparar(hastaTramo(1)) <= 0 ? 1 : neto.comparar(hastaTramo(2)) <= 0 ? 2 : 3
    const cuantia = importe('irpf_trabajo_cuantia', { tramo })
    const suya = tramo === 1 ? cuantia : cuantia.menos(neto.menos(hastaTramo(tramo - 1)).por(tipo('irpf_trabajo_baja', { tramo })))
    quitar('Reducción por trabajo', euros(maximo(suya, CERO).aCentimos()))
  }
  const deSuSituacion = d.laboral === 'pensionista' || d.laboral === 'desempleo' ? importe('irpf_reduccion', { por: d.laboral }) : CERO
  quitar(d.laboral === 'desempleo' ? 'Prestación por desempleo' : 'Pensionista', deSuSituacion)
  if (hijos.length > 2) quitar('Más de dos hijos', importe('irpf_reduccion', { por: 'tres_hijos' }))
  quitar('Pensión al cónyuge', euros(d.pensionConyuge ?? 0))
  const base = queda

  // ── El mínimo personal y familiar [MINPERFA] ── Cada suma se redondea a céntimos.
  const min = (de: string): Fraccion => importe('irpf_minimo', { de })
  const pasosMinimo: Paso[] = []
  const poner = (que: string, partes: Fraccion[]) => { if (partes.length) pasosMinimo.push({ que, centimos: partes.reduce((a, b) => a.mas(b), CERO).aCentimos() }) }
  const MITAD = Fraccion.de(1n, 2n)
  const deHijo = (h: Hijo, f: Fraccion): Fraccion => (h.entero ? f : f.por(MITAD))
  const deMayor = (m: Mayor, f: Fraccion): Fraccion => f.entre(Fraccion.de(BigInt(m.conviven)))
  const conAyuda = (x: { discapacidad?: Grado | null; ayuda?: boolean }): boolean => x.discapacidad === '65' || (x.discapacidad === '33' && Boolean(x.ayuda))
  const edad = anio - d.nacimiento
  poner('El suyo', [min('contribuyente')])
  if (edad >= 65) poner('Por tener 65 años o más', [min('desde_65')])
  if (edad >= 75) poner('Por tener 75 años o más', [min('desde_75')])
  poner('Hijos', hijos.map((h, i) => deHijo(h, min(`hijo_${Math.min(i + 1, 4)}`))))
  poner('Hijos menores de 3 años o adoptados hace menos de 3', hijos.filter((h) => h.nacimiento > anio - 3 || (h.adopcion && h.adopcion >= h.nacimiento && h.adopcion > anio - 3)).map((h) => deHijo(h, min('hijo_menor_3'))))
  poner('Padres o abuelos', cuentanMayores.map((m) => deMayor(m, min('mayor'))))
  poner('Padres o abuelos de 75 años o más', cuentanMayores.filter((m) => anio - m.nacimiento >= 75).map((m) => deMayor(m, min('mayor_desde_75'))))
  if (d.discapacidad) poner('Su discapacidad', [min(`discapacidad_${d.discapacidad}`)])
  if (conAyuda(d)) poner('Su ayuda de otra persona', [min('ayuda')])
  poner('Discapacidad de los hijos', hijos.filter((h) => h.discapacidad).map((h) => deHijo(h, min(`discapacidad_${h.discapacidad}`))))
  poner('Discapacidad de padres o abuelos', cuentanMayores.filter((m) => m.discapacidad).map((m) => deMayor(m, min(`discapacidad_${m.discapacidad}`))))
  poner('Ayuda de otra persona a los hijos', hijos.filter(conAyuda).map((h) => deHijo(h, min('ayuda'))))
  poner('Ayuda de otra persona a padres o abuelos', cuentanMayores.filter(conAyuda).map((m) => deMayor(m, min('ayuda'))))
  const deMinimo = pasosMinimo.reduce((a, p) => a + p.centimos, 0)

  // ── La cuota [CUOTA] ──
  const limite = importe('irpf_sin_retencion', { situacion: d.situacion, hijos: Math.min(hijos.length, 2) }).mas(deSuSituacion)
  const sinRetencion = retribucion.comparar(limite) <= 0
  const pasosCuota: Paso[] = []
  let cuota = CERO, vista = 0
  // Los pasos llevan la diferencia entre los totales ya redondeados: así suman la cuota al céntimo.
  const llevar = (que: string, total: Fraccion) => {
    const c = total.aCentimos()
    if (c !== vista || !pasosCuota.length) pasosCuota.push({ que, centimos: c - vista })
    cuota = total; vista = c
  }
  if (!sinRetencion) {
    const escala = (x: Fraccion): Fraccion => {
      let suma = CERO, desde = CERO
      for (let tramo = 1; tramo <= 6 && x.comparar(desde) > 0; tramo++) {
        const hasta = tramo === 6 ? x : minimo(x, importe('irpf_escala_hasta', { tramo }))
        suma = suma.mas(hasta.menos(desde).por(tipo('irpf_escala_tipo', { tramo })))
        desde = hasta
        if (hasta.comparar(x) >= 0) break
      }
      return suma
    }
    const alimentos = euros(d.alimentos ?? 0)
    const aparte = alimentos.n > 0n && base.comparar(alimentos) > 0
    if (alimentos.n > 0n && !aparte) avisos.push('Los alimentos a los hijos no bajan la retención: llegan a toda la base.')
    llevar(aparte ? 'Por la base, con los alimentos aparte' : 'Por la base', aparte ? escala(base.menos(alimentos)).mas(escala(alimentos)) : escala(base))
    llevar('Por el mínimo personal y familiar', maximo(cuota.menos(escala(aparte ? euros(deMinimo).mas(min('alimentos')) : euros(deMinimo))), CERO))
    // [REDUSMI]
    if (retribucion.comparar(importe('irpf_salario_minimo_hasta')) < 0 && d.laboral === 'activo') {
      const pasa = maximo(retribucion.menos(importe('irpf_salario_minimo_entera')), CERO)
      llevar('Por cobrar cerca del salario mínimo', maximo(cuota.menos(importe('irpf_salario_minimo_cuantia').menos(pasa.por(tipo('irpf_salario_minimo_baja')))), CERO))
    }
    // [LIMITE]
    if (retribucion.comparar(importe('irpf_techo_hasta')) <= 0) llevar('Por el techo de la cuota', minimo(cuota, retribucion.menos(limite).por(tipo('irpf_techo_tipo'))))
  }

  const territorio = d.territorio?.trabaja ? parteDe(d.territorio.donde, reglas) : { reducido: false, parte: Fraccion.de(1n) }
  const limiteVivienda = d.vivienda ? importe('irpf_vivienda_hasta') : CERO
  const viviendaVale = Boolean(d.vivienda) && retribucion.comparar(limiteVivienda) < 0
  if (d.vivienda && !viviendaVale) avisos.push(`Cobra ${escribirCentimos(limiteVivienda.aCentimos())} € o más: la vivienda no baja la retención.`)
  return { ok: true, retribucion, cuota, base: base.aCentimos(), minimo: deMinimo, sinRetencion, pasos: { base: pasosBase, minimo: pasosMinimo, cuota: pasosCuota }, territorio, viviendaVale, tipoVivienda: () => tipo('irpf_vivienda_tipo'), limiteVivienda, avisos }
}

/** La parte de la cuota que se retiene allí. Si ese día es toda, no es un territorio reducido. */
function parteDe(donde: Donde, reglas: LectorReglas): Territorio {
  const t = reglas.tipo('irpf_territorio', { donde }) ?? 10000
  return { reducido: t < 10000, parte: tanto(t) }
}

/** El tipo mínimo de los contratos de menos de un año y de las relaciones especiales (art. 86.2). */
function conMinimo(tipo: number, d: DatosRetencion, reducido: boolean, reglas: LectorReglas, avisos: string[]): number {
  if (d.contrato === 'general') return tipo
  const minimoSuyo = reglas.tipo('irpf_tipo_minimo', { contrato: d.contrato, territorio: reducido ? 'reducido' : 'general' }) ?? 0
  if (tipo >= minimoSuyo) return tipo
  avisos.push(`Le saldría el ${pct(tipo)}, pero con ${d.contrato === 'especial' ? 'una relación laboral especial' : 'un contrato de menos de un año'} es al menos el ${pct(minimoSuyo)}.`)
  return minimoSuyo
}

function terminar(c: Cuota, r: { tipo: number; importe: number; vivienda: number; avisos: string[] }, reglas: LectorReglas): ResultadoRetencion {
  if (reglas.faltan.length) return { ok: false, faltan: reglas.faltan.map((f) => decirQueFalta(f, reglas.fecha)) }
  // Quien llama puede usar el mismo lector para lo demás de la nómina: aquí solo cuentan los de la retención.
  const usadas = reglas.usadas.filter((f) => f.clave.startsWith('irpf_'))
  const sinPublicar = usadas.filter((f) => f.estado !== 'publicado').length
  if (sinPublicar) r.avisos.push('Usa un valor de la retención sin publicar o sin comprobar.')
  return { ok: true, retencion: { tipo: r.tipo, importe: r.importe, base: c.base, minimo: c.minimo, cuota: c.cuota.aCentimos(), vivienda: r.vivienda, sinRetencion: c.sinRetencion, pasos: c.pasos, avisos: [...new Set(r.avisos)], provisional: sinPublicar > 0, usadas } }
}

function conCuidado(f: () => ResultadoRetencion): ResultadoRetencion {
  try { return f() } catch (e) {
    if (e instanceof DatoMalo) return { ok: false, faltan: [e.message] }
    throw e
  }
}

// ── Lo que tiene que venir bien (las validaciones del algoritmo) ──

const dinero = (c: number | null | undefined): boolean => c === undefined || c === null || (Number.isSafeInteger(c) && c >= 0)
const grado = (g: unknown): boolean => g === undefined || g === null || g === '33' || g === '65'

function datosMal(d: DatosRetencion, anio: number): string[] {
  const no: string[] = []
  const deAnio = (a: unknown): boolean => typeof a === 'number' && Number.isInteger(a) && a >= 1907 && a <= anio
  if (!Number.isSafeInteger(d.retribucion) || d.retribucion <= 0) no.push('Falta lo que va a cobrar en el año.')
  if (d.cotizaciones === undefined || d.cotizaciones === null || !dinero(d.cotizaciones)) no.push('Falta la Seguridad Social del año.')
  for (const [que, c] of [['La reducción por rentas de más de dos años', d.irregulares], ['Las otras reducciones', d.otrasReducciones], ['La pensión al cónyuge', d.pensionConyuge], ['Los alimentos a los hijos', d.alimentos]] as const) if (!dinero(c)) no.push(`${que}: el importe se escribe en positivo.`)
  if ((d.irregulares ?? 0) > 9000000 || (d.irregulares ?? 0) * 100 > d.retribucion * 30) no.push('La reducción por rentas de más de dos años no puede pasar de 90.000 € ni del 30 % de lo que cobra.')
  if (!deAnio(d.nacimiento)) no.push('Falta el año de nacimiento.')
  if (![1, 2, 3].includes(d.situacion)) no.push('Falta la situación familiar: 1, 2 o 3.')
  if (!['activo', 'pensionista', 'desempleo', 'otra'].includes(d.laboral)) no.push('Falta su situación laboral.')
  if (!['general', 'menos_de_un_anio', 'especial'].includes(d.contrato)) no.push('Falta saber si el contrato es de menos de un año.')
  if (d.mudanza && d.laboral !== 'activo') no.push('La mudanza por el trabajo es solo para quien trabaja.')
  if (d.territorio && !['ceuta_melilla', 'la_palma'].includes(d.territorio.donde)) no.push('El territorio es Ceuta, Melilla o La Palma.')
  if (!grado(d.discapacidad)) no.push('Su discapacidad es del 33 % o del 65 %.')
  if (d.ayuda && !d.discapacidad) no.push('Dice que necesita ayuda y no dice su discapacidad.')
  const hijos = d.hijos ?? [], mayores = d.mayores ?? []
  if (hijos.length > 16) no.push('Son demasiados hijos.')
  if (mayores.length > 6) no.push('Son demasiados ascendientes.')
  hijos.forEach((h, i) => {
    if (!deAnio(h.nacimiento)) no.push(`Falta el año de nacimiento del hijo ${i + 1}.`)
    if (h.adopcion !== undefined && h.adopcion !== null && !deAnio(h.adopcion)) no.push(`El año de adopción del hijo ${i + 1} no es válido.`)
    if (typeof h.entero !== 'boolean') no.push(`Falta saber si el hijo ${i + 1} cuenta entero o por mitad.`)
    if (!grado(h.discapacidad) || (h.ayuda && !h.discapacidad)) no.push(`Falta la discapacidad del hijo ${i + 1}: 33 % o 65 %.`)
  })
  mayores.forEach((m, i) => {
    if (!deAnio(m.nacimiento)) no.push(`Falta el año de nacimiento del ascendiente ${i + 1}.`)
    if (!Number.isInteger(m.conviven) || m.conviven < 1 || m.conviven > 9) no.push(`Falta con cuántos convive el ascendiente ${i + 1}, de 1 a 9.`)
    if (!grado(m.discapacidad) || (m.ayuda && !m.discapacidad)) no.push(`Falta la discapacidad del ascendiente ${i + 1}: 33 % o 65 %.`)
  })
  return no
}

/** `alliReducido`: lo ya cobrado se ganó en un territorio con la retención rebajada. */
function loQueNoCuadra(d: DatosRetencion, a: Antes, c: Cuota, alliReducido: boolean): string[] {
  const no: string[] = []
  const por = (m: Motivo): boolean => a.motivos.includes(m)
  if (!a.motivos.length || a.motivos.some((m) => !MOTIVOS.includes(m))) return ['Falta por qué cambia la retención.']
  const bueno = (n: number | undefined): n is number => n !== undefined && Number.isSafeInteger(n) && n >= 0
  if (!bueno(a.cobrado) || a.cobrado === 0) no.push('Falta lo que ya ha cobrado este año. Si no ha cobrado nada, no es un cambio a mitad de año.')
  if (!bueno(a.retenido)) no.push('Falta lo que ya se le ha retenido este año.')
  if (a.cobrado >= d.retribucion) no.push('Ya ha cobrado todo lo previsto del año: no queda nada a lo que aplicar un tipo nuevo.')

  // Qué se puede juntar con qué
  const aSolas = (['vivienda', 'sin_vivienda', 'otras'] as const).some(por)
  if (aSolas && new Set(a.motivos).size > 1) no.push('Ese cambio no se puede juntar con otro: se hacen uno detrás de otro.')
  if ((['deja_territorio', 'llega_territorio', 'trabaja_fuera'] as const).filter(por).length > 1) no.push('Hay dos cambios de territorio a la vez.')
  if (por('situacion') && d.situacion !== 3) no.push('El cambio de situación familiar es solo de la 2 a la 3.')
  if (por('pension_conyuge') && !d.pensionConyuge) no.push('Falta el importe de la pensión al cónyuge.')
  if (por('alimentos') && !d.alimentos) no.push('Falta el importe de los alimentos a los hijos.')

  // Lo del último cálculo
  if (!por('otras')) {
    if (!bueno(a.retribucion) || a.retribucion === 0 || !bueno(a.importe)) no.push('Falta lo que se preveía cobrar y retener en el año antes del cambio.')
    else if (a.retribucion < a.cobrado) no.push('Ya ha cobrado más de lo que se preveía en todo el año.')
    else if (aSolas && a.retribucion !== d.retribucion) no.push('Cambia también lo que va a cobrar: son dos cambios, uno detrás de otro.')
    if (!aSolas && (!bueno(a.base) || !bueno(a.minimo) || a.minimo === 0 || !bueno(a.tipo))) no.push('Faltan la base, el mínimo y el tipo de antes del cambio.')
  }

  // El territorio
  const ahora = c.territorio.reducido
  const cuadra = por('llega_territorio') ? ahora && !alliReducido
    : por('trabaja_fuera') ? alliReducido && Boolean(d.territorio) && !d.territorio?.trabaja
    : por('deja_territorio') ? alliReducido && !d.territorio
    : ahora === alliReducido
  if (por('otras') && (ahora || alliReducido)) no.push('Sigue o vuelve en Ceuta, Melilla o La Palma: aún no se calcula.')
  else if (!cuadra) no.push('El cambio de territorio no cuadra con dónde vive y trabaja, ahora y antes.')

  // La vivienda
  const previa = a.vivienda ?? null
  if (previa !== null && (!bueno(previa) || previa === 0)) no.push('La deducción por vivienda de antes no es válida.')
  if (por('otras') && previa !== null) no.push('Tras acabar un contrato no se arrastra la deducción por vivienda.')
  if (por('vivienda') && !d.vivienda) no.push('No ha comunicado que pague la vivienda.')
  if (por('sin_vivienda') && (d.vivienda || previa === null)) no.push('Para quitar la deducción por vivienda tiene que haberla tenido este año y haberla quitado.')
  if (!aSolas && d.vivienda && previa === null) no.push('Ahora paga la vivienda y antes no la tenía: ese es el motivo del cambio.')
  if (!aSolas && d.vivienda && previa !== null && !c.viviendaVale) no.push('Pierde la deducción por vivienda al pasar del límite: son dos cambios, uno detrás de otro.')
  return no
}
