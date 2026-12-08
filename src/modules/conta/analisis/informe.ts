// src/modules/conta/analisis/informe.ts
//
// E6i · Lo que dice el «Informe para el cliente» de un mes (maqueta E6, «Lo que recibe el cliente», y su PDF de ejemplo
// Informe_octubre_2026_LLORENTE29_FOOD.pdf, aprobados por Julio el 07/12), sacado de conta_informe_cliente con las mismas
// piezas que la pantalla Análisis (lib/analisis.ts). Lo usan el PDF (informePdf.ts) y el Excel (informeExcel.ts): los dos
// dicen lo mismo. Puro: no lee ni pinta; se prueba sin base (tests/unit/modules/conta/e6i y e6pdf).
//
// E6pdf (08/12) · Todo lo de la maqueta y, además, la lectura del asesor (lectura.ts). Julio: «es un análisis, es orientar
// al cliente»; «para el que entiende las cifras pero también para el que no». Cada página empieza con una o dos frases
// llanas (qué pasa y qué significa) y debajo van las cifras completas:
//   1. «<Mes>, en pocas palabras»: el diagnóstico, los tres párrafos de la maqueta, las cuatro cifras, los 12 meses.
//   2. Cuenta de pérdidas y ganancias, con «Lo bueno» y «Lo que pesa».
//   3. Balance y salud financiera: lo que tiene, cómo se financia, los indicadores con su punto y «En resumen».
//   4. Marcas, locales y plataformas: ventas por marca, lo que cuestan las plataformas, por local y quién se lleva cada cosa.
//   5. Lo que conviene revisar: las recomendaciones (para el negocio) y los avisos de la contabilidad; el glosario.
// Las cifras no se recalculan: salen de la base; aquí se ordenan, se dividen para los porcentajes y se dicen en frases.

import { comprobarInforme, resultado, type FilaAnalitica, type InformeCliente } from '@/modules/conta/lib/informeCliente'
import {
  barrasSerie, cifra, cifrasDeArriba, columnasDelEje, comoVaElMes, filasPyg, filasReparto, frasesDeAvisos, mesCorto, mesSolo, nombreMes, porCanal,
  punto, REFERENCIAS_POR_DEFECTO, sobreVentas, textoReferencia, variacion, ventasDe, type Barra, type Punto, type Referencia, type CifraArriba, type ColumnaReparto, type FilaPyg, type FilaReparto, type FraseAviso,
} from '@/modules/conta/lib/analisis'
import { balanceYRatios } from '@/modules/conta/lib/balanceRatios'
import type { InformePlataformas } from '@/modules/conta/lib/informePlataformas'
import type { Tesoreria } from '@/modules/conta/lib/tesoreria'
import {
  balanceEnLlano, caja, claves, diagnostico, glosario, indicadores, loBueno, loQuePesa, marcasEnLlano, parrafosPortada, pygEnLlano, recomendaciones,
  resumenBalance, type CajaInforme, type Indicador, type Recomendacion, type Tono, type Trozo,
} from './lectura'
import type { ImagenInforme } from './imagen'

export type { Trozo } from './lectura'

export interface FilaPygInforme {
  texto: string; clase: FilaPyg['clase']
  mes: number; mesAnioAnterior: number; anio: number; anioAnterior: number
  /** % sobre los ingresos del año («35,3 %»), como en la pantalla. */
  pct: string
  variacion: string
  /** ¿La variación mejora el resultado? (ingreso que crece o gasto que baja). null sin variación. */
  mejora: boolean | null
  /** E6pdf · El punto del «% ingresos» frente a la referencia (materia prima, personal y resultado), y la referencia. */
  punto: Punto | null; referencia: string | null
}

export interface FilaLocal { nombre: string; ingresos: number; gastos: number; resultado: number; tipo: FilaAnalitica['tipo'] | 'total' }
export interface FilaMarca { nombre: string; ventas: number; pct: number | null; tipo: FilaAnalitica['tipo'] | 'total' }
export interface FilaPlataforma { nombre: string; comision: number; promociones: number; total: number; tipo: 'plataforma' | 'total' }
export interface FilaBalanceInforme { texto: string; clase: 'masa' | 'parte' | 'total'; actual: number; anterior: number }

export interface ContenidoInforme {
  empresa: string
  /** «2026-10». */
  mes: string
  /** «Informe de gestión · octubre 2026». */
  subtitulo: string
  /** «31/10/2026»: hasta dónde llega la contabilidad del informe. */
  hasta: string
  /** El pie de cada página, a la izquierda. */
  pie: string
  portada: { titulo: string; diagnostico: { tono: Tono; trozos: Trozo[] }; parrafos: Trozo[][]; cifras: CifraArriba[]; barras: Barra[]; notaBarras: string }
  pyg: { subtitulo: string; llano: Trozo[]; columnas: string[]; filas: FilaPygInforme[]; bueno: Trozo[] | null; pesa: Trozo[] | null }
  balance: {
    llano: Trozo[]; fechas: [string, string]; tiene: FilaBalanceInforme[]; financia: FilaBalanceInforme[]
    indicadores: Indicador[]; anios: [string, string]; resumen: Trozo[]
    /** La previsión de caja desde hoy (pestaña «Tesorería»), si la base la da. */
    caja: CajaInforme | null
  }
  marcasLocales: {
    llano: Trozo[]
    marcas: { titulo: string; nombreEje: string; columnaPct: string; filas: FilaMarca[] } | null
    plataformas: { titulo: string; filas: FilaPlataforma[]; frase: Trozo[]; fuera: Trozo[] | null } | null
    /** Sin conta_informe_plataformas (la tanda aún no está): lo dice en lugar de la tabla. */
    sinPlataformas: string | null
    locales: { titulo: string; nombreEje: string; filas: FilaLocal[] } | null
    reparto: { titulo: string; subtitulo: string; columnas: ColumnaReparto[]; filas: FilaReparto[]; nota: string }
    canales: { titulo: string; filas: { nombre: string; queda: number }[] } | null
  }
  revisar: {
    intro: string
    recomendaciones: Recomendacion[]
    /** Los avisos de la contabilidad (huecos del dato), en frases. */
    frases: FraseAviso[]; incoherencias: number
    sumied: Trozo[]
    cierre: string
  }
  glosario: { termino: string; definicion: string }[]
  /** El índice de la portada (el PDF le pone la página). */
  indice: string[]
}

export const SECCIONES = {
  pyg: 'Cuenta de pérdidas y ganancias',
  balance: 'Balance y salud financiera',
  caja: 'Caja: lo que entra y lo que sale',
  marcas: 'Marcas, locales y plataformas',
  avisos: 'Lo que conviene revisar',
} as const

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesLargo = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1]
const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const ddmmaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(2, 4)}`
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const centimos = (n: number) => Math.round(n * 100)
const euros0 = (n: number) => `${cifra(n, 0)} €`
const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * «Informe_octubre_2026_LLORENTE29_FOOD.pdf»: el mes en letra, el año y la empresa en mayúsculas, sin tildes, sin la forma
 * jurídica del final (S.L., S.A., S.L.U., S.COOP., C.B.…) y con «_» entre palabras.
 */
export function ficheroInforme(mes: string, empresa: string, extension: 'pdf' | 'xlsx'): string {
  const sinForma = empresa.trim().replace(/[\s,]+(S\.?\s?L\.?\s?U\.?|S\.?\s?L\.?\s?L\.?|S\.?\s?L\.?|S\.?\s?A\.?\s?U\.?|S\.?\s?A\.?|S\.?\s?COOP\.?|C\.?\s?B\.?|S\.?\s?C\.?)\s*$/i, '')
  const limpio = sinForma.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  return `Informe_${mesLargo(mes)}_${mes.slice(0, 4)}_${limpio || 'EMPRESA'}.${extension}`
}

/** «Ene–oct 2026» (o «Oct. 2026» si el año empieza en el mes del informe). */
function tramo(desde: string, hasta: string): string {
  return desde.slice(0, 7) === hasta.slice(0, 7) ? `${cap(mesCorto(hasta))}. ${hasta.slice(0, 4)}` : `${cap(mesCorto(desde))}–${mesCorto(hasta)} ${hasta.slice(0, 4)}`
}

/** Las líneas del modelo oficial que tienen referencia (las de la pantalla Análisis); el resultado, la última. */
const REF_PYG: Record<string, Referencia> = { '4': REFERENCIAS_POR_DEFECTO.materiaPrima, '6': REFERENCIAS_POR_DEFECTO.personal }

function filasPygInforme(inf: InformeCliente): FilaPygInforme[] {
  const ventas = ventasDe(inf)
  const ultimo = inf.pyg.lineas.filter((l) => l.total).at(-1)?.codigo
  return filasPyg(inf, 'oficial')
    .filter((f) => f.clase !== 'linea' || [f.mes, f.mesAnioAnterior, f.anio, f.anioAnterior].some((x) => centimos(x) !== 0))
    .map((f) => {
      const v = variacion(f.anio, f.anioAnterior)
      const crece = Math.abs(f.anio) > Math.abs(f.anioAnterior)
      return {
        texto: f.texto, clase: f.clase, mes: f.mes, mesAnioAnterior: f.mesAnioAnterior, anio: f.anio, anioAnterior: f.anioAnterior,
        pct: sobreVentas(f.anio, ventas.anio, f.clase !== 'linea'), variacion: v, mejora: v ? (f.anio >= 0) === crece : null,
        ...refPyg(f.clave === ultimo ? REFERENCIAS_POR_DEFECTO.resultado : REF_PYG[f.clave] ?? null, f.clave === ultimo ? f.anio : Math.abs(f.anio), ventas.anio),
      }
    })
}

function refPyg(r: Referencia | null, valor: number, ventas: number): { punto: Punto | null; referencia: string | null } {
  if (!r || ventas <= 0) return { punto: null, referencia: null }
  return { punto: punto((valor / ventas) * 100, r), referencia: textoReferencia(r) }
}

// ── Balance: lo que tiene y cómo se financia, con palabras de la calle ───────────────────────────────────────────────

/** El nombre llano de cada línea del balance (las que no están aquí, con el de la pestaña «Balance y ratios»). */
const LLANO: Record<string, string> = {
  'ACT.A': 'Lo que tiene para años', 'ACT.B': 'Lo que tiene a corto', '=ACT.TOTAL': 'Total',
  'ACT.A.I': 'Aplicaciones, marcas y otros intangibles', 'ACT.A.II': 'Maquinaria, instalaciones y obras (neto)', 'ACT.A.V': 'Fianzas y depósitos',
  'ACT.A.VI': 'Impuestos a recuperar más adelante', 'ACT.B.II': 'Existencias', 'ACT.B.III': 'Le deben (clientes, plataformas y otros)',
  'ACT.B.IV': 'Le deben empresas del grupo', 'ACT.B.V': 'Préstamos y depósitos a corto (socios y otras empresas)', 'ACT.B.VII': 'Bancos y caja',
  'PNP.A': 'Fondos propios (incluye el resultado del año)', 'PNP.B': 'Deudas a largo plazo', 'PNP.C': 'Deudas a corto plazo', '=PNP.TOTAL': 'Total',
  'PNP.B.II.1': 'Préstamos de bancos', 'PNP.B.II.3': 'Otras deudas', 'PNP.C.III.1': 'Préstamos de bancos', 'PNP.C.III.3': 'Otras deudas',
  'PNP.C.V.1': 'Proveedores', 'PNP.C.V.2': 'Hacienda, Seguridad Social, personal y otros',
}

function balance(b: ReturnType<typeof balanceYRatios>): Pick<ContenidoInforme['balance'], 'tiene' | 'financia'> {
  const filas = b.balance.map((f) => ({ ...f, texto: LLANO[f.codigo] ?? f.texto }))
  const i = filas.findIndex((f) => f.codigo === '=ACT.TOTAL')
  const quita = (f: (typeof filas)[number]): FilaBalanceInforme => ({ texto: f.texto, clase: f.clase, actual: f.actual, anterior: f.anterior })
  return { tiene: filas.slice(0, i + 1).map(quita), financia: filas.slice(i + 1).map(quita) }
}

// ── Marcas, locales y plataformas ─────────────────────────────────────────────────────────────────────────────────────

function locales(inf: InformeCliente, nombreLocal: string): ContenidoInforme['marcasLocales']['locales'] {
  const fs = inf.analitica.porLocal
  const asignados = fs.filter((f) => f.tipo === 'asignado').sort((a, b) => b.ingresos - a.ingresos)
  if (!asignados.length) return null
  const local = nombreLocal.toLowerCase()
  const plural = local.endsWith('l') || local.endsWith('r') || local.endsWith('n') ? `${local}es` : `${local}s`
  const nombre = (f: FilaAnalitica) => (f.tipo === 'comun' ? 'Común (repartido con la regla de la empresa)'
    : f.tipo === 'comun_sin_repartir' ? `Común (sin repartir entre ${plural})` : f.tipo === 'sin_asignar' ? `Sin ${local}` : f.nombre)
  const filas: FilaLocal[] = [...asignados, ...fs.filter((f) => f.tipo !== 'asignado')]
    .map((f) => ({ nombre: nombre(f), ingresos: f.ingresos, gastos: -f.gastos, resultado: f.resultado, tipo: f.tipo }))
  const suma = (k: 'ingresos' | 'gastos' | 'resultado') => r2(filas.reduce((a, f) => a + f[k], 0))
  filas.push({ nombre: 'Total', ingresos: suma('ingresos'), gastos: suma('gastos'), resultado: suma('resultado'), tipo: 'total' })
  return { titulo: `Por ${local}`, nombreEje: cap(nombreLocal), filas }
}

/** Las marcas pequeñas (menos del 2 % cada una) van juntas en una fila, como la maqueta; las demás, una por fila. */
const MARCA_PEQUENA = 2

function marcas(inf: InformeCliente, plat: InformePlataformas | null, nombreMarca: string): ContenidoInforme['marcasLocales']['marcas'] {
  const marca = nombreMarca.toLowerCase()
  const titulo = `Ventas de ${mesLargo(inf.mes)} por ${marca}`
  if (plat && plat.marcas.length) {
    // Lo vendido antes de promociones (conta_informe_plataformas), como la maqueta.
    const total = r2(plat.marcas.reduce((a, m) => a + m.ventas, 0))
    const pct = (n: number) => (total > 0 ? (n / total) * 100 : null)
    const con = plat.marcas.filter((m) => m.id !== null).sort((a, b) => b.ventas - a.ventas)
    const grandes = con.filter((m) => (pct(m.ventas) ?? 100) >= MARCA_PEQUENA)
    const pequenas = con.filter((m) => (pct(m.ventas) ?? 100) < MARCA_PEQUENA)
    const filas: FilaMarca[] = grandes.map((m) => ({ nombre: m.nombre ?? '', ventas: m.ventas, pct: pct(m.ventas), tipo: 'asignado' }))
    if (pequenas.length === 1) filas.push({ nombre: pequenas[0].nombre ?? '', ventas: pequenas[0].ventas, pct: pct(pequenas[0].ventas), tipo: 'asignado' })
    else if (pequenas.length > 1) {
      const v = r2(pequenas.reduce((a, m) => a + m.ventas, 0))
      filas.push({ nombre: pequenas.map((m) => m.nombre).join(', '), ventas: v, pct: pct(v), tipo: 'asignado' })
    }
    const sin = plat.marcas.find((m) => m.id === null)
    if (sin) filas.push({ nombre: `Sin ${marca} (cuenta general de ventas)`, ventas: sin.ventas, pct: pct(sin.ventas), tipo: 'sin_asignar' })
    filas.push({ nombre: `Ventas de ${marca}s (antes de promociones)`, ventas: total, pct: total > 0 ? 100 : null, tipo: 'total' })
    return { titulo, nombreEje: cap(nombreMarca), columnaPct: `% de las ventas de ${marca}s`, filas }
  }
  // Sin la función de plataformas: los ingresos por marca de conta_informe_cliente (netos).
  const fs = inf.analitica.porMarca
  const asignadas = fs.filter((f) => f.tipo === 'asignado' && centimos(f.ingresos) !== 0).sort((a, b) => b.ingresos - a.ingresos)
  if (!asignadas.length) return null
  const resto = fs.filter((f) => f.tipo !== 'asignado' && centimos(f.ingresos) !== 0)
  const total = r2([...asignadas, ...resto].reduce((a, f) => a + f.ingresos, 0))
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : null)
  const filas: FilaMarca[] = [...asignadas, ...resto].map((f) => ({ nombre: f.tipo === 'asignado' ? f.nombre : f.tipo === 'sin_asignar' ? `Sin ${marca}` : 'Común', ventas: f.ingresos, pct: pct(f.ingresos), tipo: f.tipo }))
  filas.push({ nombre: 'Total', ventas: total, pct: total > 0 ? 100 : null, tipo: 'total' })
  return { titulo, nombreEje: cap(nombreMarca), columnaPct: '% de las ventas', filas }
}

function plataformas(inf: InformeCliente, plat: InformePlataformas | null, nombreMarca: string): ContenidoInforme['marcasLocales']['plataformas'] {
  if (!plat || !plat.plataformas.length) return null
  const filas: FilaPlataforma[] = plat.plataformas.map((p) => ({ nombre: p.nombre, comision: p.comision, promociones: p.promociones, total: r2(p.comision + p.promociones), tipo: 'plataforma' }))
  const suma = (k: 'comision' | 'promociones' | 'total') => r2(filas.reduce((a, f) => a + f[k], 0))
  const total = suma('total')
  filas.push({ nombre: 'Total', comision: suma('comision'), promociones: suma('promociones'), total, tipo: 'total' })
  const ventas = r2(plat.marcas.reduce((a, m) => a + m.ventas, 0))
  const frase: Trozo[] = [{ t: 'Comisiones y promociones juntas son ' }, { t: euros0(total), b: true }]
  if (ventas > 0) frase.push({ t: `: el ${cifra((total / ventas) * 100, 0)} % de lo que venden las ${nombreMarca.toLowerCase()}s.` })
  else frase.push({ t: '.' })
  // La 623 que no es de una plataforma (reparto, otros servicios): no cuenta aquí, pero se dice cuánto es.
  const otros = plat.otros623
  const fuera: Trozo[] | null = otros.length
    ? [{ t: `No cuenta aquí lo que no es de una plataforma: ${otros.map((o) => `${o.nombre} (${cifra(o.importe)} €)`).join(', ')}, apuntado también en servicios profesionales (623).` }]
    : null
  return { titulo: `Lo que cuestan las plataformas en ${mesLargo(inf.mes)}`, filas, frase, fuera }
}

/** Todo lo que dice el informe. `ejes`: cómo llama la empresa a sus locales y marcas («Local», «Tienda», «Marca»…). */
export function contenidoInforme(inf: InformeCliente, imagen: Pick<ImagenInforme, 'deQuien' | 'nombre' | 'contacto' | 'pie'>,
  ejes: { local: string; marca: string } = { local: 'Local', marca: 'Marca' }, plat: InformePlataformas | null = null,
  tesoreria: Tesoreria | null = null): ContenidoInforme {
  const local = ejes.local.toLowerCase()
  const frases = frasesDeAvisos(inf, local)
  const { barras } = barrasSerie(inf)
  const hasta = ddmmaaaa(inf.periodos.mes.hasta)
  const aa = inf.periodos.mesAnioAnterior.desde.slice(0, 7)
  const anio = inf.mes.slice(0, 4)
  const k = claves(inf, plat)
  // El balance y los ratios, los de la pestaña «Balance y ratios» (#1053): mismas filas, mismos valores, mismo punto.
  const byr = balanceYRatios(inf)
  const cj = tesoreria ? caja(tesoreria) : null
  const recs = recomendaciones(k, plat, cj)
  // Los gastos excepcionales del mes (678), como la maqueta: «ver qué son y si corresponden al mes».
  const excep = -(inf.pyg.subgrupos.find((g) => g.codigo === '678')?.mes ?? 0)
  if (centimos(excep) > 0) frases.splice(frases.findIndex((f) => f.tono === 'info' || f.tono === 'bien') < 0 ? frases.length : frases.findIndex((f) => f.tono === 'info' || f.tono === 'bien'), 0,
    { tono: 'aviso', fuerte: `Gastos excepcionales de ${mesLargo(inf.mes)} (${euros0(excep)}).`, resto: 'Ver qué son y si corresponden al mes: no son del día a día y pesan en el resultado.' })

  let columnas = columnasDelEje(inf, 'local')
  let filas = filasReparto(inf, columnas)
  if (!columnas.some((c) => c.tipo === 'asignado')) {
    // Sin locales, «Sin asignar» es todo: sale solo el total.
    const i = columnas.findIndex((c) => c.tipo === 'total')
    filas = filas.map((f) => ({ ...f, valores: [f.valores[i]] }))
    columnas = [columnas[i]]
  }

  const canal = porCanal(inf)
  const delMes = barras.find((b) => b.actual)
  const como = comoVaElMes(inf)
  const ultimoTotal = inf.pyg.lineas.filter((l) => l.total).at(-1)
  const locs = locales(inf, ejes.local)
  const sinPersonal = new Set(inf.avisos.flatMap((a) => (a.tipo === 'local_sin_personal' ? a.locales.map((l) => l.nombre) : [])))
  const fechaAa = inf.periodos.anioAnterior.hasta

  const c: ContenidoInforme = {
    empresa: inf.empresa.nombre,
    mes: inf.mes,
    subtitulo: `Informe de gestión · ${nombreMes(inf.mes)}`,
    hasta,
    pie: [imagen.pie ?? [imagen.nombre, imagen.contacto].filter(Boolean).join(' · '), `contabilidad a ${hasta}`].filter(Boolean).join(' · '),
    portada: {
      titulo: `${mesSolo(inf.mes)}, en pocas palabras`,
      diagnostico: diagnostico(k),
      parrafos: parrafosPortada(k, recs.length),
      // La nota del resultado del año, sin céntimos, como su cifra («2025: −5.411 €»).
      cifras: cifrasDeArriba(inf).map((x) => (x.id === 'resultadoAnio' ? { ...x, nota: `${inf.periodos.anioAnterior.desde.slice(0, 4)}: ${euros0(resultado(inf, 'anioAnterior'))}` } : x)),
      barras,
      notaBarras: `${mesSolo(inf.mes)}: ${cifra(delMes?.valor ?? 0)} €${como ? ` · ${como}` : ''} · mismo mes del año pasado: ${cifra(ultimoTotal?.mesAnioAnterior ?? 0)} € (${nombreMes(aa)})`,
    },
    pyg: {
      subtitulo: `${mesSolo(inf.mes)} frente a ${mesLargo(inf.mes)} del año pasado, y lo que va de año frente al año pasado a la misma fecha. «% ingresos»: sobre los ingresos de ${tramo(inf.periodos.anio.desde, inf.periodos.anio.hasta).toLowerCase()}.`,
      llano: pygEnLlano(k),
      columnas: [`${cap(mesCorto(inf.mes))}. ${anio}`, `${cap(mesCorto(aa))}. ${aa.slice(0, 4)}`, tramo(inf.periodos.anio.desde, inf.periodos.anio.hasta), '% ingresos',
        tramo(inf.periodos.anioAnterior.desde, inf.periodos.anioAnterior.hasta), 'Variación'],
      filas: filasPygInforme(inf),
      bueno: loBueno(k),
      pesa: loQuePesa(k),
    },
    balance: {
      llano: balanceEnLlano(k),
      fechas: [ddmmaa(inf.periodos.mes.hasta), ddmmaa(fechaAa)],
      ...balance(byr),
      indicadores: indicadores(k, byr.ratios),
      anios: [anio, inf.periodos.anioAnterior.desde.slice(0, 4)],
      resumen: resumenBalance(k),
      caja: cj,
    },
    marcasLocales: {
      llano: marcasEnLlano(k, (locs?.filas ?? []).filter((f) => f.tipo === 'asignado').map((f) => ({ nombre: f.nombre, resultado: f.resultado, sinPersonal: sinPersonal.has(f.nombre) })), local),
      marcas: marcas(inf, plat, ejes.marca),
      plataformas: plataformas(inf, plat, ejes.marca),
      sinPlataformas: plat ? null : 'Lo que cuestan las plataformas (comisión y promociones) saldrá aquí cuando la base lo dé (tanda «conta-e6-informe-pdf»).',
      locales: locs,
      reparto: {
        titulo: `Quién se lleva cada cosa, por ${local}`,
        subtitulo: `Lo que se lleva cada cosa de lo que se vende en ${mesLargo(inf.mes)}, en % de los ingresos. El punto lo compara con la referencia.`,
        columnas, filas,
        nota: `«—»: Sumied aún no reparte las compras ni el alquiler por ${local}; sale solo el total. Referencias por defecto de Sumied.`,
      },
      canales: canal.hay ? { titulo: '¿Qué deja cada 100 € vendidos?', filas: canal.filas.map((f) => ({ nombre: f.nombre, queda: f.queda })) } : null,
    },
    revisar: {
      intro: `Este informe sale de la contabilidad tal y como está hoy. ${recs.length ? `Para el negocio, ${imagen.deQuien === 'despacho' ? 'la asesoría recomienda' : 'conviene'} mirar esto primero:` : 'Para el negocio no hay ninguna alerta este mes.'}`,
      recomendaciones: recs,
      frases,
      incoherencias: comprobarInforme(inf).length,
      sumied: [{ t: 'Cómo se lee esto con Sumied: ', b: true }, { t: `cada cifra de este informe se abre en la contabilidad hasta el apunte y la factura. Con las reglas de reparto (cada proveedor y cada tarjeta con su ${local}, cada plataforma con su ${ejes.marca.toLowerCase()}), los huecos de esta página se rellenan solos cada mes.` }],
      cierre: `Cifras de la contabilidad de ${inf.empresa.nombre} en Sumied, a ${hasta}. Los umbrales de las recomendaciones son, por ahora, los de Sumied por defecto.`,
    },
    glosario: [],
    indice: [SECCIONES.pyg, SECCIONES.balance, ...(cj ? [SECCIONES.caja] : []), SECCIONES.marcas, SECCIONES.avisos],
  }
  c.glosario = glosario(textosDe(c))
  return c
}

/** Todo el texto que se lee en el informe (para el glosario y las pruebas). */
export function textosDe(c: ContenidoInforme): string[] {
  const tr = (ts: Trozo[] | null | undefined) => (ts ?? []).map((x) => x.t).join('')
  return [
    tr(c.portada.diagnostico.trozos), ...c.portada.parrafos.map(tr), tr(c.pyg.llano), tr(c.pyg.bueno), tr(c.pyg.pesa),
    tr(c.balance.llano), tr(c.balance.caja?.llano), ...c.balance.tiene.map((f) => f.texto), ...c.balance.financia.map((f) => f.texto),
    ...c.balance.indicadores.flatMap((i) => [i.texto, i.significa]), tr(c.balance.resumen),
    tr(c.marcasLocales.llano), ...(c.marcasLocales.locales?.filas.map((f) => f.nombre) ?? []), tr(c.marcasLocales.plataformas?.frase),
    ...c.revisar.recomendaciones.flatMap((r) => [r.fuerte, tr(r.resto)]), ...c.revisar.frases.map((f) => `${f.fuerte} ${f.resto}`),
  ]
}

