// src/modules/conta/analisis/informe.ts
//
// E6i · Lo que dice el «Informe para el cliente» de un mes (maqueta E6, «Lo que recibe el cliente», y su PDF de ejemplo
// Informe_octubre_2026_LLORENTE29_FOOD.pdf, aprobados por Julio el 07/12), sacado de conta_informe_cliente con las mismas
// piezas que la pantalla Análisis (lib/analisis.ts): las cifras de arriba, quién se lleva cada cosa, la cuenta de
// resultados, el resultado de 12 meses y los avisos en frases. Lo usan el PDF (informePdf.ts) y el Excel (informeExcel.ts):
// los dos dicen lo mismo. Puro: no lee ni pinta; se prueba sin base (tests/unit/modules/conta/e6i/informe.test.ts).
//
// Las cifras no se recalculan: salen de la base; aquí solo se ordenan, se dividen para los porcentajes y se dicen en
// frases. Lo que la base no da (la materia prima por local, el canal en los gastos) no sale, y no se inventa.

import { comprobarInforme, resultado, type FilaAnalitica, type InformeCliente } from '@/modules/conta/lib/informeCliente'
import {
  barrasSerie, cifra, cifrasDeArriba, columnasDelEje, comoVaElMes, filasPyg, filasReparto, frasesDeAvisos, mesCorto, mesSolo, nombreMes, porCanal,
  sobreVentas, variacion, ventasDe, type Barra, type CifraArriba, type ColumnaReparto, type FilaPyg, type FilaReparto, type FraseAviso,
} from '@/modules/conta/lib/analisis'
import type { ImagenInforme } from './imagen'

/** Un trozo de frase: en negrita si `b`. */
export interface Trozo { t: string; b?: boolean }

export interface FilaPygInforme {
  texto: string; clase: FilaPyg['clase']
  mes: number; mesAnioAnterior: number; anio: number; anioAnterior: number
  /** % sobre los ingresos del año («35,3 %»), como en la pantalla. */
  pct: string
  variacion: string
  /** ¿La variación mejora el resultado? (ingreso que crece o gasto que baja). null sin variación. */
  mejora: boolean | null
}

export interface FilaLocal { nombre: string; ingresos: number; gastos: number; resultado: number; tipo: FilaAnalitica['tipo'] | 'total' }
export interface FilaMarca { nombre: string; ventas: number; pct: number | null; tipo: FilaAnalitica['tipo'] | 'total' }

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
  portada: { titulo: string; parrafos: Trozo[][]; cifras: CifraArriba[]; barras: Barra[]; notaBarras: string }
  pyg: { subtitulo: string; columnas: string[]; filas: FilaPygInforme[] }
  reparto: { subtitulo: string; columnas: ColumnaReparto[]; filas: FilaReparto[]; nota: string }
  locales: { titulo: string; nombreEje: string; filas: FilaLocal[] } | null
  marcas: { titulo: string; nombreEje: string; filas: FilaMarca[] } | null
  canales: { titulo: string; filas: { nombre: string; queda: number }[] } | null
  avisos: { intro: string; frases: FraseAviso[]; incoherencias: number; cierre: string }
  /** El índice de la portada (el PDF le pone la página). */
  indice: string[]
}

export const SECCIONES = {
  pyg: 'Cuenta de pérdidas y ganancias',
  reparto: 'Quién se lleva cada cosa',
  avisos: 'Lo que conviene revisar',
} as const

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesLargo = (mes: string) => MESES[Number(mes.slice(5, 7)) - 1]
const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const centimos = (n: number) => Math.round(n * 100)
const euros0 = (n: number) => `${cifra(n, 0)} €`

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

function parrafosPortada(inf: InformeCliente, frases: FraseAviso[]): Trozo[][] {
  const ventas = ventasDe(inf)
  const res = resultado(inf, 'mes')
  const mes = mesSolo(inf.mes)
  const aa = inf.periodos.mesAnioAnterior.desde.slice(0, 7)
  const l1 = inf.pyg.lineas.find((l) => l.codigo === '1')
  const v = l1 ? variacion(l1.mes, l1.mesAnioAnterior) : ''
  const como = comoVaElMes(inf)
  const resTxt: Trozo[] = res >= 0 ? [{ t: ' y un beneficio de ' }, { t: euros0(res), b: true }] : [{ t: ' y unas pérdidas de ' }, { t: euros0(-res), b: true }]
  const p1: Trozo[] = centimos(ventas.mes) > 0
    ? [{ t: `${mes} cierra con ` }, { t: euros0(ventas.mes), b: true }, { t: ` de ingresos${v ? ` (${v} frente a ${nombreMes(aa)})` : ''}` }, ...resTxt, { t: como && res > 0 ? `: ${como}.` : '.' }]
    : [{ t: `${mes} cierra sin ingresos apuntados` }, ...resTxt, { t: '.' }]
  const parrafos = [p1]
  const desde = inf.periodos.anio.desde.slice(0, 7)
  if (desde !== inf.mes) {
    const anio = resultado(inf, 'anio')
    const antes = resultado(inf, 'anioAnterior')
    const anioAnt = inf.periodos.anioAnterior.desde.slice(0, 4)
    parrafos.push([
      { t: `De ${mesLargo(desde)} a ${mesLargo(inf.mes)} la empresa ${anio >= 0 ? 'gana' : 'pierde'} ` }, { t: euros0(Math.abs(anio)), b: true },
      { t: centimos(antes) !== 0 ? ` (en ${anioAnt}, a la misma fecha, ${antes >= 0 ? 'ganaba' : 'perdía'} ${euros0(Math.abs(antes))}).` : '.' },
    ])
  }
  const mirar = frases.filter((f) => f.tono === 'mal' || f.tono === 'aviso').length
  parrafos.push(mirar
    ? [{ t: 'Hay ' }, { t: `${mirar} ${mirar === 1 ? 'punto que conviene revisar' : 'puntos que conviene revisar'}`, b: true }, { t: ' antes de dar las cifras por definitivas: están al final del informe.' }]
    : [{ t: 'En lo que Sumied revisa solo (el gasto sin local, las compras, las nóminas y las amortizaciones) no hay nada raro este mes.' }])
  return parrafos
}

function filasPygInforme(inf: InformeCliente): FilaPygInforme[] {
  const ventas = ventasDe(inf)
  return filasPyg(inf, 'oficial')
    .filter((f) => f.clase !== 'linea' || [f.mes, f.mesAnioAnterior, f.anio, f.anioAnterior].some((x) => centimos(x) !== 0))
    .map((f) => {
      const v = variacion(f.anio, f.anioAnterior)
      const crece = Math.abs(f.anio) > Math.abs(f.anioAnterior)
      return {
        texto: f.texto, clase: f.clase, mes: f.mes, mesAnioAnterior: f.mesAnioAnterior, anio: f.anio, anioAnterior: f.anioAnterior,
        pct: sobreVentas(f.anio, ventas.anio, f.clase !== 'linea'), variacion: v, mejora: v ? (f.anio >= 0) === crece : null,
      }
    })
}

function locales(inf: InformeCliente, nombreLocal: string): ContenidoInforme['locales'] {
  const fs = inf.analitica.porLocal
  const asignados = fs.filter((f) => f.tipo === 'asignado').sort((a, b) => b.ingresos - a.ingresos)
  if (!asignados.length) return null
  const local = nombreLocal.toLowerCase()
  const nombre = (f: FilaAnalitica) => (f.tipo === 'comun' ? 'Común (repartido con la regla de la empresa)'
    : f.tipo === 'comun_sin_repartir' ? 'Común (sin repartir)' : f.tipo === 'sin_asignar' ? `Sin ${local}` : f.nombre)
  const filas: FilaLocal[] = [...asignados, ...fs.filter((f) => f.tipo !== 'asignado')]
    .map((f) => ({ nombre: nombre(f), ingresos: f.ingresos, gastos: -f.gastos, resultado: f.resultado, tipo: f.tipo }))
  const suma = (k: 'ingresos' | 'gastos' | 'resultado') => Math.round(filas.reduce((a, f) => a + f[k], 0) * 100) / 100
  filas.push({ nombre: 'Total', ingresos: suma('ingresos'), gastos: suma('gastos'), resultado: suma('resultado'), tipo: 'total' })
  return { titulo: `Por ${local}`, nombreEje: cap(nombreLocal), filas }
}

function marcas(inf: InformeCliente, nombreMarca: string): ContenidoInforme['marcas'] {
  const fs = inf.analitica.porMarca
  const asignadas = fs.filter((f) => f.tipo === 'asignado' && centimos(f.ingresos) !== 0).sort((a, b) => b.ingresos - a.ingresos)
  if (!asignadas.length) return null
  const marca = nombreMarca.toLowerCase()
  const resto = fs.filter((f) => f.tipo !== 'asignado' && centimos(f.ingresos) !== 0)
  const total = Math.round([...asignadas, ...resto].reduce((a, f) => a + f.ingresos, 0) * 100) / 100
  const pct = (n: number) => (total > 0 ? (n / total) * 100 : null)
  const filas: FilaMarca[] = [...asignadas, ...resto].map((f) => ({ nombre: f.tipo === 'asignado' ? f.nombre : f.tipo === 'sin_asignar' ? `Sin ${marca}` : 'Común', ventas: f.ingresos, pct: pct(f.ingresos), tipo: f.tipo }))
  filas.push({ nombre: 'Total', ventas: total, pct: total > 0 ? 100 : null, tipo: 'total' })
  return { titulo: `Ventas de ${mesLargo(inf.mes)} por ${marca}`, nombreEje: cap(nombreMarca), filas }
}

/** Todo lo que dice el informe. `ejes`: cómo llama la empresa a sus locales y marcas («Local», «Tienda», «Marca»…). */
export function contenidoInforme(inf: InformeCliente, imagen: Pick<ImagenInforme, 'deQuien' | 'nombre' | 'contacto' | 'pie'>,
  ejes: { local: string; marca: string } = { local: 'Local', marca: 'Marca' }): ContenidoInforme {
  const local = ejes.local.toLowerCase()
  const frases = frasesDeAvisos(inf, local)
  const { barras } = barrasSerie(inf)
  const hasta = ddmmaaaa(inf.periodos.mes.hasta)
  const aa = inf.periodos.mesAnioAnterior.desde.slice(0, 7)
  const anio = inf.mes.slice(0, 4)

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

  return {
    empresa: inf.empresa.nombre,
    mes: inf.mes,
    subtitulo: `Informe de gestión · ${nombreMes(inf.mes)}`,
    hasta,
    pie: [imagen.pie ?? [imagen.nombre, imagen.contacto].filter(Boolean).join(' · '), `contabilidad a ${hasta}`].filter(Boolean).join(' · '),
    portada: {
      titulo: `${mesSolo(inf.mes)}, en pocas palabras`,
      parrafos: parrafosPortada(inf, frases),
      // La nota del resultado del año, sin céntimos, como su cifra («2025: −5.411 €»).
      cifras: cifrasDeArriba(inf).map((k) => (k.id === 'resultadoAnio' ? { ...k, nota: `${inf.periodos.anioAnterior.desde.slice(0, 4)}: ${euros0(resultado(inf, 'anioAnterior'))}` } : k)),
      barras,
      notaBarras: `${mesSolo(inf.mes)}: ${cifra(delMes?.valor ?? 0)} €${como ? ` · ${como}` : ''} · mismo mes del año pasado: ${cifra(ultimoTotal?.mesAnioAnterior ?? 0)} € (${nombreMes(aa)})`,
    },
    pyg: {
      subtitulo: `${mesSolo(inf.mes)} frente a ${mesLargo(inf.mes)} del año pasado, y lo que va de año frente al año pasado a la misma fecha. «% ingresos»: sobre los ingresos de ${tramo(inf.periodos.anio.desde, inf.periodos.anio.hasta).toLowerCase()}.`,
      columnas: [`${cap(mesCorto(inf.mes))}. ${anio}`, `${cap(mesCorto(aa))}. ${aa.slice(0, 4)}`, tramo(inf.periodos.anio.desde, inf.periodos.anio.hasta), '% ingresos',
        tramo(inf.periodos.anioAnterior.desde, inf.periodos.anioAnterior.hasta), 'Variación'],
      filas: filasPygInforme(inf),
    },
    reparto: {
      subtitulo: `Lo que se lleva cada cosa de lo que se vende en ${mesLargo(inf.mes)}, en % de los ingresos. El punto lo compara con la referencia.`,
      columnas, filas,
      nota: `«—»: Sumied aún no reparte las compras ni el alquiler por ${local}; sale solo el total. Referencias por defecto de Sumied.`,
    },
    locales: locales(inf, ejes.local),
    marcas: marcas(inf, ejes.marca),
    canales: canal.hay ? { titulo: '¿Qué deja cada 100 € vendidos?', filas: canal.filas.map((f) => ({ nombre: f.nombre, queda: f.queda })) } : null,
    avisos: {
      intro: `Este informe sale de la contabilidad tal y como está hoy. Antes de darlo por definitivo, ${imagen.deQuien === 'despacho' ? 'la asesoría revisa' : 'conviene revisar'} estos puntos:`,
      frases,
      incoherencias: comprobarInforme(inf).length,
      cierre: `Cifras de la contabilidad de ${inf.empresa.nombre} en Sumied, a ${hasta}.`,
    },
    indice: [SECCIONES.pyg, SECCIONES.reparto, SECCIONES.avisos],
  }
}
