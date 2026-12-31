// src/modules/conta/nucleo/listado/ListadoNucleo.tsx
//
// Q06 · La ventana de listado del núcleo, una sola para todos (maquetas
// nucleo_7 y nucleo_8, aprobadas por Julio el 17/11; ERP10, «Listado: Libro
// mayor de cuenta»). De arriba abajo:
//
//   1. «Cuadra. 212 cuentas», «3 cosas que mirar» y «Ver como se imprime». Sin
//      «Entregar» ni «Comparar con 2025»: no hay nada detrás (decisión de Julio,
//      19/11). E4: sin el segmento de los listados del grupo (cada botón de la
//      cinta abre el suyo, en su ventana).
//   2. Los datos del informe: el periodo, del … al …, y de la cuenta … a la …
//      (con la lupa: F4 o escribir, cuentasQueEncajan de la K04).
//   3. El listado, que se abre hacia abajo (arbol.ts), con lo que Sumied ha
//      mirado en su fila («Mira esto.»), el total y «Abrir: todo · a 3 cifras ·
//      a 1 cifra».
//   4. A la derecha, el panel de la K04: el documento del movimiento marcado,
//      «Qué mirar» y «Abrir el asiento».
//
// «Ver como se imprime» cambia el listado por la hoja (maqueta 8), página a
// página, con Imprimir, PDF y Excel; la misma paginación que el PDF.
//
// El teclado: ↑ ↓ por las filas; → abre, ← cierra (o sube); Intro sobre un
// movimiento abre su asiento en otra pestaña (sobre un grupo, lo abre o lo
// cierra); F5, el mayor de la cuenta de la fila (el teclado común del K03: cada
// fila lleva data-cuenta); Esc en la hoja vuelve al listado y, si no, cierra la
// pestaña, como la ficha de la K04.
//
// E4 (06/12, Julio: «En listados se admiten sugerencias de mejoras… más opciones de configuración») · Cada listado
// trae TODAS las opciones de su ventana de ERP10 (opciones.ts), en el panel plegable «Datos del informe», con sus grupos
// y sus nombres; el informe se rehace al cambiar. Los botones de ERP10 arriba: pantalla («Ver como se imprime»),
// imprimir, PDF, XLS, correo y las configuraciones guardadas. Y las comparativas en Sumas y saldos, Balance y P. y G.
//
// LAS CIFRAS, LAS DE HOY (regla 31): se leen con las mismas funciones que los
// listados de hoy (librosService) y se calculan con las mismas (sumasYSaldos,
// extracto, resumir, cifrasLibro). En el móvil no se pinta nunca (ListadoSegun).

import { useEffect, useMemo, useRef, useState, type KeyboardEvent as TeclaReact } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { rutaAsiento, rutaLibros } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useConPropias } from '@/modules/conta/marco/nuevo/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { resumir } from '@/modules/conta/lib/extractos'
import { OPCIONES_POR_DEFECTO, sumasYSaldos, type SaldoPartido } from '@/modules/conta/lib/sumasSaldos'
import { cuadreConDiario, type AnotacionLibro, type Libro } from '@/modules/conta/lib/libroRegistro'
import { calcularEstado, mapeoEfectivo, type Modelo } from '@/modules/conta/lib/cuentasAnuales'
import {
  aSaldoCuenta, cuentasConSaldo, cuentasDeSuplidos, datosFiscales, leerEjerciciosLibros, leerLibroRegistro, leerLineas, leerMapeo, movimientoIva, movimientos, nombresPgc, planDeEmpresa,
  retenciones, saldosCuentas,
  type Movimiento,
} from '@/modules/conta/services/librosService'
import { EstadoFicha, CasillaFecha } from '../ficha/piezas'
import { PanelDocumento } from '../ficha/PanelDocumento'
import { cuentaDeListado, cuentasQueEncajan } from '../ficha/teclas'
import {
  abrirHasta, camino, colgar, filasDeMovimientos, periodosDe, queMirar, subtituloHoja, visibles,
  type ApunteIva, type Arbol, type Celda, type Columna, type Hasta, type QueListado,
} from './arbol'
import { arbolDetallado, arbolDiarioCon, arbolEstado, arbolIvaCon, arbolMayorCon, arbolSumasComparado, arbolSumasCon, filtrarIva, ocultar } from './arbolOpciones'
import { excelDeLaHoja, hojaDe, nombreDeFichero, pdfDeLaHoja, textoCelda, textoPagina, textoSigue, type Hoja } from './hoja'
import {
  AUN, OPCIONES, TITULO_POR_DEFECTO, borrarConfiguracion, columnasDeComparar, guardarConfiguracion, leerConfiguraciones, marcada, texto, valoresPorDefecto,
  type ColumnaPeriodo, type ConfiguracionGuardada, type Opcion, type ValoresOpciones,
} from './opciones'
import { apuntesIva, documentoDelAsiento, documentosGuardados, lineasDeLosAsientos, tiposDeRetencion, type DocumentoGuardado } from './servicio'
import { arbolAcumulados, arbolRetenciones, arbolSuplidos, mesesDe, terceroDe, type ApRetencion, type ApSuplido, type TipoRet } from './arbolLibros'
import { bajarDocumentos } from './documentos'
import { BarraSalidas } from './salidas'
import { mandarPorCorreo, useSalidasPropias, type Salidas } from './salidasNucleo'
import './listado.css'

/**
 * E4 · El nombre de cada listado (el de su botón de la cinta). Sin el segmento de antes («Sumas y saldos · Mayor ·
 * Diario» arriba): cada botón de Listados abre su listado en su ventana, como ERP10, y el Mayor ya no parece una pestaña
 * de Sumas y saldos.
 */
const NOMBRE: Record<QueListado, string> = {
  sumas: 'Sumas y saldos', mayor: 'Mayor', diario: 'Diario resumido', emitidas: 'E-Facturas expedidas', recibidas: 'R-Facturas recibidas',
  detallado: 'Diario detallado', iva: 'Libro de I.V.A.', balance: 'Balance', pyg: 'P. y G.',
  acumulados: 'Acumulados', retenciones: 'Retenciones', suplidos: 'Suplidos',
}

/** El ancho de cada columna en pantalla (%), el mismo en el listado y en su total (si el árbol no trae los suyos). */
const ANCHOS: Record<QueListado, number[]> = {
  sumas: [19, 21, 15, 15, 15, 15],
  mayor: [17, 8, 15, 15, 15, 15, 15],
  diario: [18, 46, 18, 18],
  emitidas: [13, 14, 12, 17, 13, 6, 12, 13],
  recibidas: [13, 14, 12, 17, 13, 6, 12, 13],
  iva: [13, 14, 12, 17, 13, 6, 12, 13],
  detallado: [12, 8, 19, 20, 11, 15, 15],
  balance: [60, 4, 36],
  pyg: [60, 4, 36],
  // E4c · Las de Libros traen sus anchos en el árbol.
  acumulados: [10, 90],
  retenciones: [9, 7, 10, 10, 30, 14, 10, 10],
  suplidos: [13, 8, 11, 35, 11, 11, 11],
}

const LIBROS: Record<'emitidas' | 'recibidas', Libro[]> = { emitidas: ['issued'], recibidas: ['received', 'investment'] }
const conCuentas = (q: QueListado) => q === 'sumas' || q === 'mayor' || q === 'acumulados'
/** E4c · Acumulados no lleva fechas (ERP10: Periodo contable y Mes): el ejercicio entero. */
const sinFechas = (q: QueListado) => q === 'acumulados'
/** ¿El panel tiene alguna cuenta que escribir (con la lupa)? */
const conLupa = (q: QueListado) => conCuentas(q) || OPCIONES[q].some((g) => g.opciones.some((o) => o.tipo === 'cuenta' && !o.aun))
const esIva = (q: QueListado): q is 'emitidas' | 'recibidas' | 'iva' => q === 'emitidas' || q === 'recibidas' || q === 'iva'
const cuantasTexto = (q: QueListado, n: number) =>
  q === 'diario' || q === 'detallado' ? `${n} ${n === 1 ? 'asiento' : 'asientos'}` : esIva(q) ? `${n} ${n === 1 ? 'factura' : 'facturas'}`
    : q === 'balance' || q === 'pyg' ? `${n} ${n === 1 ? 'partida' : 'partidas'}` : q === 'retenciones' ? `${n} ${n === 1 ? 'apunte' : 'apuntes'}`
      : q === 'suplidos' ? `${n} ${n === 1 ? 'movimiento' : 'movimientos'}` : `${n} ${n === 1 ? 'cuenta' : 'cuentas'}`

/** Las opciones que solo cambian la hoja impresa: no rehacen el árbol ni cierran lo abierto. */
const DE_IMPRESION = new Set(Object.values(OPCIONES).flat().flatMap((g) => g.opciones).filter((o) => o.impresion).map((o) => o.id))

type Mov = Movimiento & { concepto: string }

/** Lo leído de la base para un listado (lo que no cambia con las opciones de pintar). */
type Crudo =
  | { que: 'sumas'; saldos: SaldoPartido[]; nombres: Map<string, string>; columnas: { col: ColumnaPeriodo; saldos: SaldoPartido[] | null }[] | null }
  | { que: 'mayor'; ms: Mov[]; contrapartida: Set<string> | null }
  | { que: 'diario' | 'detallado'; ms: Mov[] }
  | { que: 'iva'; libro: 'issued' | 'received'; anot: AnotacionLibro[]; diario: number | null; apuntes: ApunteIva[] | undefined; conSubcuenta: Set<string> | null; documentos: Map<string, DocumentoGuardado> | null }
  | { que: 'acumulados'; ms: Mov[]; meses: string[]; nombres: Map<string, string>; anterior: { ms: Mov[]; meses: string[] } | null }
  | { que: 'retenciones'; rs: ApRetencion[]; terceros: Map<string, { cuenta: string; nombre: string }>; tipos: Map<string, TipoRet> }
  | { que: 'suplidos'; cuentas: { code: string; name: string }[]; ms: ApSuplido[]; libroDe: Map<string, 'expedidas' | 'recibidas'> }
  | { que: 'balance' | 'pyg'; columnas: { col: ColumnaPeriodo; saldos: SaldoPartido[] | null }[]; lineas: Awaited<ReturnType<typeof leerLineas>>; mapeo: Awaited<ReturnType<typeof leerMapeo>> }

export function ListadoNucleo({ que, cuentaDada }: { que: QueListado; cuentaDada?: string | null }) {
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const navegar = useNavigate()
  const [params] = useSearchParams()
  const hoy = hoyEnMadrid()
  // Su encabezado es el suyo (el segmento de la maqueta): sin el «Ver: …» que la pestaña pone a las pantallas de hoy.
  useConPropias()

  // ── Las opciones del informe (opciones.ts): las de su ventana de ERP10.
  const [vals, setVals] = useState<ValoresOpciones>(() => valoresPorDefecto(que, hoy))
  const [panel, setPanel] = useState(false)
  const poner = (id: string, v: string | boolean) => setVals((x) => {
    const n = { ...x, [id]: v }
    // El libro de I.V.A.: al cambiar el tipo de facturas, su título (si no se ha escrito otro).
    if (id === 'tipoFacturas' && (x.titulo === TITULO_POR_DEFECTO.emitidas || x.titulo === TITULO_POR_DEFECTO.recibidas)) n.titulo = v === 'recibidas' ? TITULO_POR_DEFECTO.recibidas : TITULO_POR_DEFECTO.emitidas
    return n
  })
  // E4 · El libro de I.V.A. es el de expedidas o el de recibidas según «Tipo de facturas».
  const ef: QueListado = que === 'iva' ? (texto(vals, 'tipoFacturas') === 'recibidas' ? 'recibidas' : 'emitidas') : que
  const comparar = texto(vals, 'comparar') || 'no'

  // ── El ejercicio: el de arriba (?ejercicio=), o el de hoy.
  const ejs = useLeer(accountId && activa ? () => leerEjerciciosLibros(accountId, activa.id) : null, `${accountId}:${activa?.id}`)
  const pedido = params.get('ejercicio')
  const ejercicio = ejs.datos ? (ejs.datos.find((e) => e.code === pedido) ?? ejs.datos.find((e) => hoy >= e.inicio && hoy <= e.fin) ?? ejs.datos[0] ?? null) : null
  const periodos = useMemo(() => (ejercicio ? periodosDe(ejercicio.inicio, ejercicio.fin, hoy) : []), [ejercicio, hoy])
  /** ¿Hay ejercicio para esas fechas? (si no, la columna de comparar no inventa ceros). */
  const conEjercicio = (d: string) => !!ejs.datos?.some((e) => d >= e.inicio && d <= e.fin)

  // ── Los datos del informe.
  const porDefecto = () => {
    if (!ejercicio) return null
    if (sinFechas(que)) return periodos.find((p) => p.id === 'ejercicio') ?? null
    if (que === 'suplidos') return periodos.find((p) => p.id === 'ejercicio') ?? null
    if (esIva(que) || que === 'retenciones') {
      const t = periodos.find((p) => p.id.endsWith('T') && p.desde <= hoy && hoy <= p.hasta)
      if (t) return t
    }
    return periodos.find((p) => p.id === 'hoy') ?? periodos.find((p) => p.id === 'ejercicio') ?? null
  }
  const [fechas, setFechas] = useState<{ ejercicio: string; desde: string; hasta: string } | null>(null)
  const p0 = porDefecto()
  const vigentes = fechas && ejercicio && fechas.ejercicio === ejercicio.id ? fechas : p0 && ejercicio ? { ejercicio: ejercicio.id, desde: p0.desde, hasta: p0.hasta } : null
  const desde = vigentes?.desde ?? ''
  const hasta = vigentes?.hasta ?? ''
  const elegido = periodos.find((p) => p.desde === desde && p.hasta === hasta)?.id ?? 'otras'
  const deLaDireccion = cuentaDada ?? params.get('cuenta') ?? ''
  const [rangoPuesto, setRango] = useState({ desde: deLaDireccion, hasta: deLaDireccion })
  // Con una sola cuenta escrita en el mayor (la «a la» vacía), sale solo su mayor, no «hasta el final».
  const rango = que === 'mayor' && rangoPuesto.desde && !rangoPuesto.hasta ? { desde: rangoPuesto.desde, hasta: rangoPuesto.desde } : rangoPuesto
  // E4 · El mayor, como ERP10, se pide para una cuenta o un rango: sin ninguno no lista las 842 cuentas de golpe (parecía
  // sumas y saldos). «Todas las cuentas» lo pide entero, como antes.
  const [todas, setTodas] = useState(false)
  const faltaCuenta = que === 'mayor' && !rango.desde && !rango.hasta && !todas
  const contrapartida = que === 'mayor' ? texto(vals, 'contrapartida').trim() : ''
  // E4c · E-/R-Facturas y el libro de I.V.A.: la Subcuenta (los asientos que la tocan) y la Gestión documental se leen.
  const ivaSubcuenta = esIva(que) ? texto(vals, 'subcuenta').trim() : ''
  const gestion = (que === 'emitidas' || que === 'recibidas') && marcada(vals, 'gestionDocumental')

  // ── Leer: con las funciones de los listados de hoy. Lo que cambia la lectura va en la clave; lo demás se pinta al momento.
  const clave = `${que}:${ef}:${accountId}:${activa?.id}:${ejercicio?.id}:${desde}:${hasta}:${conCuentas(que) ? `${rango.desde}-${rango.hasta}${todas ? ':todas' : ''}` : ''}:${comparar}:${contrapartida}:${ivaSubcuenta}:${gestion ? 'docs' : ''}`
  const listo = !!(accountId && activa && ejercicio && desde && hasta) && !faltaCuenta
  const crudo = useLeer<Crudo>(listo ? async () => {
    const empresa = activa!.id
    const porColumnas = async (cs: ColumnaPeriodo[]) => Promise.all(cs.map(async (col) => ({ col, saldos: conEjercicio(col.desde) ? await saldosCuentas(empresa, col.desde, col.hasta) : null })))
    if (que === 'sumas') {
      const [saldos, plan] = await Promise.all([saldosCuentas(empresa, desde, hasta), planDeEmpresa(accountId!, empresa)])
      const columnas = comparar === 'no' ? null : await porColumnas(columnasDeComparar(comparar, desde, hasta))
      // Los nombres de los grupos, subgrupos y cuentas de 3 cifras (de todas las columnas).
      const todos = [...saldos, ...(columnas ?? []).flatMap((x) => x.saldos ?? [])]
      const codigos = sumasYSaldos(todos, ['grupo', 'subgrupo', 'cuenta'], { ...OPCIONES_POR_DEFECTO, saldosACero: true }).map((f) => f.code)
      const nombres = await nombresPgc(plan, [...new Set(codigos)])
      return { que: 'sumas', saldos, nombres, columnas }
    }
    if (que === 'mayor') {
      // Una sola cuenta: solo la suya (como el mayor de hoy, por su prefijo). Si no, todas las del rango.
      const una = rango.desde && rango.desde === rango.hasta ? rango.desde : undefined
      const ms = await movimientos(accountId!, empresa, ejercicio!.inicio, hasta, una)
      const cp = contrapartida ? new Set((await movimientos(accountId!, empresa, desde, hasta, contrapartida)).map((m) => m.entryId)) : null
      return { que: 'mayor', ms, contrapartida: cp }
    }
    if (que === 'diario' || que === 'detallado') return { que, ms: await movimientos(accountId!, empresa, desde, hasta) }
    if (que === 'acumulados') {
      // E4c · Los movimientos del ejercicio entero (por páginas: la pantalla de antes cortaba en 1.000 filas) y, para
      // comparar, los del ejercicio anterior si está en Sumied.
      const ant = comparar === 'anio' ? (ejs.datos ?? []).filter((e) => e.fin < ejercicio!.inicio).sort((x, y) => y.fin.localeCompare(x.fin))[0] ?? null : null
      const [ms, plan, msAnt] = await Promise.all([movimientos(accountId!, empresa, ejercicio!.inicio, ejercicio!.fin), planDeEmpresa(accountId!, empresa),
        ant ? movimientos(accountId!, empresa, ant.inicio, ant.fin) : Promise.resolve(null)])
      // Los nombres de los grupos, subgrupos y cuentas (Nivel del listado), de una vez: cambiar el nivel no vuelve a leer.
      const prefijos = [...new Set([...ms, ...(msAnt ?? [])].flatMap((m) => [1, 2, 3].map((n) => m.cuenta.slice(0, n))))]
      const nombres = await nombresPgc(plan, prefijos)
      return { que: 'acumulados', ms, meses: mesesDe(ejercicio!.inicio, ejercicio!.fin), nombres, anterior: ant && msAnt ? { ms: msAnt, meses: mesesDe(ant.inicio, ant.fin) } : null }
    }
    if (que === 'retenciones') {
      const rs = await retenciones(accountId!, empresa, desde, hasta)
      const [lineas, tipos] = await Promise.all([lineasDeLosAsientos(accountId!, rs.map((r) => r.entryId)), tiposDeRetencion(rs.map((r) => r.tipoId).filter((x): x is string => !!x))])
      const terceros = new Map<string, { cuenta: string; nombre: string }>()
      for (const [e, ls] of lineas) { const t = terceroDe(ls); if (t) terceros.set(e, t) }
      return { que: 'retenciones', rs, terceros, tipos }
    }
    if (que === 'suplidos') {
      // Como la pantalla de siempre: el mayor de cada cuenta de suplidos, desde el primer día del ejercicio (el saldo inicial).
      const cuentasSup = await cuentasDeSuplidos(accountId!, empresa)
      const ms = (await Promise.all(cuentasSup.map((x) => movimientos(accountId!, empresa, ejercicio!.inicio, hasta, x.code)))).flat()
      const lineas = await lineasDeLosAsientos(accountId!, ms.filter((m) => m.fecha >= desde).map((m) => m.entryId))
      const libroDe = new Map<string, 'expedidas' | 'recibidas'>()
      for (const [e, ls] of lineas) {
        const l = ls.find((x) => x.libro)?.libro
        if (l === 'issued') libroDe.set(e, 'expedidas')
        else if (l === 'received' || l === 'investment') libroDe.set(e, 'recibidas')
      }
      return { que: 'suplidos', cuentas: cuentasSup, ms, libroDe }
    }
    if (que === 'balance' || que === 'pyg') {
      const plan = await planDeEmpresa(accountId!, empresa)
      const modelo: Modelo = ejercicio!.modelo?.elegido ?? (plan === 'pymes' ? 'pymes' : 'abreviado')
      const cs = comparar === 'no' ? [{ titulo: 'Importe', desde, hasta }] : columnasDeComparar(comparar, desde, hasta)
      const [lineas, mapeo, columnas] = await Promise.all([leerLineas(modelo, que), leerMapeo(empresa, modelo, que), porColumnas(cs)])
      return { que, lineas, mapeo, columnas }
    }
    const libro = ef === 'emitidas' ? 'issued' : 'received'
    const anot = await leerLibroRegistro(accountId!, empresa, LIBROS[ef as 'emitidas' | 'recibidas'], desde, hasta)
    const diario = await movimientoIva(accountId!, empresa, libro, desde, hasta)
    // E4 · Los apuntes uno a uno solo para decir por qué no cuadra (el cuadre es el de hoy).
    const apuntes = cuadreConDiario(anot, libro, diario).cuadra ? undefined : await apuntesIva(accountId!, empresa, libro, desde, hasta)
    // E4c · Subcuenta: los asientos que tocan esa cuenta (o las que empiezan así), como la Contrapartida del mayor.
    const conSubcuenta = ivaSubcuenta ? new Set((await movimientos(accountId!, empresa, desde, hasta, ivaSubcuenta)).map((m) => m.entryId)) : null
    const documentos = gestion ? await documentosGuardados(accountId!, anot) : null
    return { que: 'iva', libro, anot, diario, apuntes, conSubcuenta, documentos }
  } : null, clave)

  // ── El árbol, con las opciones: se rehace al cambiar una (sin volver a leer).
  const valsArbol = useMemo(() => Object.fromEntries(Object.entries(vals).filter(([k]) => !DE_IMPRESION.has(k))), [vals])
  const claveArbol = `${clave}|${JSON.stringify(valsArbol)}`
  const construido = useMemo<Arbol | null>(() => {
    const x = crudo.datos
    if (!x) return null
    if (x.que === 'sumas') return x.columnas ? arbolSumasComparado(x.columnas, x.nombres, valsArbol, rango) : arbolSumasCon(x.saldos, x.nombres, valsArbol, rango)
    if (x.que === 'mayor') return arbolMayorCon(x.ms, desde, hasta, rango, valsArbol, x.contrapartida)
    if (x.que === 'diario') return arbolDiarioCon(x.ms, valsArbol, resumir)
    if (x.que === 'detallado') return arbolDetallado(x.ms, valsArbol)
    if (x.que === 'balance' || x.que === 'pyg') {
      const mapeo = mapeoEfectivo(x.mapeo.serie, x.mapeo.propio)
      // El balance, el saldo a la fecha (con la apertura); la PyG, lo del periodo (como Estados desde el primer día).
      const conv = (s: SaldoPartido[]) => (x.que === 'balance' ? s.map((y) => aSaldoCuenta(y, 'balance'))
        : s.map((y) => ({ code: y.code, name: y.name, templateCode: y.templateCode, debe: y.periodoDebe, haber: y.periodoHaber })))
      return arbolEstado(x.que, x.columnas.map(({ col, saldos }) => ({ col, r: saldos ? calcularEstado(x.que, x.lineas, mapeo, conv(saldos)) : null })), valsArbol)
    }
    if (x.que === 'acumulados') return arbolAcumulados(x.ms, x.meses, valsArbol, rango, x.nombres, x.anterior)
    if (x.que === 'retenciones') return arbolRetenciones(x.rs, x.terceros, x.tipos, valsArbol)
    if (x.que === 'suplidos') return arbolSuplidos(x.cuentas, x.ms, x.libroDe, desde, hasta, valsArbol)
    if (x.que !== 'iva') return null
    return arbolIvaCon(x.anot, x.libro, x.diario, x.apuntes, valsArbol, x.conSubcuenta, x.documentos ? new Set(x.documentos.keys()) : null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crudo.datos, valsArbol])

  // El árbol de esta lectura, con lo que se va colgando (los movimientos de cada subcuenta, al abrirla).
  const [arbol, setArbol] = useState<{ clave: string; a: Arbol } | null>(null)
  const a = arbol?.clave === claveArbol ? arbol.a : construido
  const av = useMemo(() => (a ? ocultar(a) : null), [a])
  const [abiertas, setAbiertas] = useState<{ clave: string; ids: Set<string> } | null>(null)
  // Al abrir: sumas y saldos, el libro de IVA y el diario detallado, a 3 cifras (como la maqueta); el mayor de una cuenta,
  // entero; el balance y la PyG, sus partidas (sin las cuentas); lo demás, cerrado.
  const ab = useMemo(() => {
    if (abiertas?.clave === claveArbol) return abiertas.ids
    if (!a) return new Set<string>()
    if (que === 'retenciones' || que === 'suplidos') return abrirHasta(a, 'todo')
    if (que === 'balance' || que === 'pyg') return new Set([...a.filas.values()].filter((f) => f.hijos.some((h) => a.filas.get(h)?.clase !== 'movimiento')).map((f) => f.id))
    return abrirHasta(a, que === 'sumas' || esIva(que) || que === 'detallado' ? 3 : que === 'mayor' && a.raiz.length === 1 ? 'todo' : 1)
  }, [abiertas, claveArbol, a, que])
  const [leyendo, setLeyendo] = useState<Set<string>>(new Set())
  const [sel, setSel] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)

  const cuentas = useLeer(conLupa(que) && activa && ejercicio ? () => cuentasConSaldo(activa.id, ejercicio.inicio, ejercicio.fin) : null, `${activa?.id}:${ejercicio?.id}`)

  /** Lee y cuelga los movimientos de unas subcuentas de sumas y saldos (de una en una, o todas de una vez). */
  const leerMovimientos = async (base: Arbol, ids: string[]): Promise<Arbol> => {
    if (!ids.length || !accountId || !activa || !ejercicio) return base
    setLeyendo((s) => new Set([...s, ...ids]))
    try {
      const codigos = ids.map((id) => base.filas.get(id)?.cuenta).filter((x): x is string => !!x)
      const porCuenta = new Map<string, Mov[]>()
      if (codigos.length > 3) {
        for (const m of await movimientos(accountId, activa.id, ejercicio.inicio, hasta)) {
          if (!porCuenta.has(m.cuenta)) porCuenta.set(m.cuenta, [])
          porCuenta.get(m.cuenta)!.push(m)
        }
      } else {
        for (const c of codigos) porCuenta.set(c, (await movimientos(accountId, activa.id, ejercicio.inicio, hasta, c)).filter((m) => m.cuenta === c))
      }
      let x = base
      // Sumas y saldos acumula desde el primer día del ejercicio (como hoy): sus movimientos, también.
      for (const id of ids) { const f = x.filas.get(id); if (f?.cuenta) x = colgar(x, id, filasDeMovimientos(f, porCuenta.get(f.cuenta) ?? [], ejercicio.inicio, hasta, 'sumas')) }
      return x
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e))
      return base
    } finally {
      setLeyendo((s) => { const n = new Set(s); ids.forEach((i) => n.delete(i)); return n })
    }
  }

  const abrir = async (ids: Set<string>) => {
    if (!a) return
    setAbiertas({ clave: claveArbol, ids })
    const porLeer = [...ids].filter((id) => a.filas.get(id)?.porLeer && !leyendo.has(id))
    if (porLeer.length) { const x = await leerMovimientos(a, porLeer); setArbol({ clave: claveArbol, a: x }) }
  }
  const alternar = (id: string) => { const n = new Set(ab); if (n.has(id)) n.delete(id); else n.add(id); void abrir(n) }

  const filas = useMemo(() => (av ? visibles(av, ab) : []), [av, ab])
  const mirar = useMemo(() => (a ? queMirar(a) : []), [a])
  const cosas = mirar.length + (a?.avisos.length ?? 0)

  // ── El documento del movimiento marcado.
  const marcada0 = sel && a ? a.filas.get(sel) ?? null : null
  const entryId = marcada0?.entryId ?? null
  // Envuelto: «sin documento» (null) no es lo mismo que «aún leyendo» (useLeer da null mientras lee). E2e 44473399528.
  const doc = useLeer(entryId && accountId ? async () => ({ doc: await documentoDelAsiento(accountId, entryId) }) : null, `doc:${entryId}`)

  // ── Moverse con el teclado.
  const tabla = useRef<HTMLTableSectionElement | null>(null)
  const enfocar = (id: string) => { setSel(id); requestAnimationFrame(() => tabla.current?.querySelector<HTMLElement>(`tr[data-fila="${CSS.escape(id)}"]`)?.focus()) }
  const abrirAsiento = (id: string | undefined) => { if (id) navegar(rutaAsiento(id)) }
  const tecla = (e: TeclaReact<HTMLTableSectionElement>) => {
    const i = filas.findIndex((v) => v.fila.id === sel)
    const v = filas[i]
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const j = Math.max(0, Math.min(filas.length - 1, (i < 0 ? -1 : i) + (e.key === 'ArrowDown' ? 1 : -1)))
      if (filas[j]) enfocar(filas[j].fila.id)
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault()
      const f = e.key === 'Home' ? filas[0] : filas[filas.length - 1]
      if (f) enfocar(f.fila.id)
    } else if (e.key === 'ArrowRight' && v) {
      e.preventDefault()
      if (v.conHijos && !v.abierta) alternar(v.fila.id)
      else if (v.abierta && filas[i + 1]) enfocar(filas[i + 1].fila.id)
    } else if (e.key === 'ArrowLeft' && v) {
      e.preventDefault()
      if (v.abierta) alternar(v.fila.id)
      else if (v.fila.padre) enfocar(v.fila.padre)
    } else if (e.key === 'Enter' && v) {
      e.preventDefault()
      if (v.fila.entryId && v.fila.clase !== 'mes') abrirAsiento(v.fila.entryId)
      else if (v.conHijos) alternar(v.fila.id)
    }
  }

  // ── La hoja (maqueta 8), con la configuración del informe de ERP10.
  const [imprimiendo, setImprimiendo] = useState(false)
  const [pagina, setPagina] = useState(0)
  const [hecho, setHecho] = useState<string | null>(null)
  const fiscal = useLeer(activa ? () => datosFiscales(activa.id) : null, `fiscal:${activa?.id}`)
  const fechaListado = texto(vals, 'fechaListado') || hoy
  const hacerHoja = (): Hoja | null => (a ? hojaDe(a, ef, {
    empresa: fiscal.datos?.razon || activa?.razonSocial || activa?.nombre || '', nif: fiscal.datos?.nif ?? activa?.nif ?? null,
    subtitulo: subtituloHoja(desde, hasta, rango, ef), hoy: fechaListado,
  }, {
    titulo: texto(vals, 'titulo'), primeraPagina: Number(texto(vals, 'primeraPagina')) || 1, letra: Number(texto(vals, 'tamano')) || undefined,
    repetirCabecera: vals.repetirCabecera !== false, porCuenta: marcada(vals, 'paginaPorSubcuenta'), porMes: marcada(vals, 'paginaPorMes') || marcada(vals, 'paginaPorPeriodo'),
  }) : null)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const hoja = useMemo(() => (imprimiendo ? hacerHoja() : null), [a, imprimiendo, ef, fiscal.datos, activa, desde, hasta, rango, vals, hoy])
  const pag = hoja ? hoja.paginas[Math.min(pagina, hoja.paginas.length - 1)] : null
  useEffect(() => { if (!hecho) return; const t = window.setTimeout(() => setHecho(null), 8000); return () => window.clearTimeout(t) }, [hecho])
  const paginas = (n: number) => `${n} ${n === 1 ? 'página' : 'páginas'}`
  const nombreDe = (h: Hoja) => nombreDeFichero(h.titulo, desde, hasta)
  const bajarPdf = () => {
    const h = hoja ?? hacerHoja()
    if (!h) return
    pdfDeLaHoja(h).save(`${nombreDe(h)}.pdf`)
    setHecho(`Bajado: ${nombreDe(h)}.pdf, ${paginas(h.paginas.length)}.`)
  }
  const bajarExcel = () => {
    const h = hoja ?? hacerHoja()
    if (!h) return
    const ok = excelDeLaHoja(h, nombreDe(h))
    setHecho(ok ? `Bajado: ${nombreDe(h)}.xlsx, ${h.paginas.reduce((x, p) => x + p.lineas.length, 0)} filas.` : 'No había nada que bajar con estas fechas.')
  }
  const imprimir = () => {
    const h = hoja ?? hacerHoja()
    if (!h) return
    const d = pdfDeLaHoja(h)
    d.autoPrint()
    const v = window.open(String(d.output('bloburl')), '_blank')
    setHecho(v ? `Abierta para imprimir: ${paginas(h.paginas.length)}.` : 'El navegador no ha dejado abrir la impresión: baja el PDF e imprímelo desde ahí.')
  }
  /** Correo (ERP10): el PDF, para mandarlo (salidas.tsx: «Compartir» del equipo, o se baja y se abre el correo). */
  const correo = async () => {
    const h = hoja ?? hacerHoja()
    if (!h) return
    setHecho(await mandarPorCorreo(pdfDeLaHoja(h).output('blob'), `${nombreDe(h)}.pdf`, h.titulo, h.cabecera.empresa, h.cabecera.subtitulo))
  }
  // E4 · Las cinco salidas de ERP10 (Pantalla, Imprimir, PDF, XLS, Correo), arriba a la izquierda de la ventana: las pone
  // la ventana de Listados (SalidasDeLaVentana); sin ella (fuera del marco), el listado las pinta él.
  /**
   * E4c · «Descarga de documentos» (E-/R-Facturas, como el libro de requerimientos de ERP10): un ZIP con los documentos
   * guardados de las facturas que salen en el listado (el periodo y los filtros puestos).
   */
  const [bajando, setBajando] = useState(false)
  const documentos = async () => {
    const x = crudo.datos
    if (!x || x.que !== 'iva' || !accountId || bajando) return
    setBajando(true)
    try {
      const facturas = filtrarIva(x.anot, vals, x.conSubcuenta)
      setHecho('Buscando los documentos guardados…')
      const docs = x.documentos ?? await documentosGuardados(accountId, facturas)
      setHecho(await bajarDocumentos({ titulo: NOMBRE[que], desde, hasta, facturas, docs, avance: setHecho }))
    } catch (e) {
      setHecho(`No se ha podido hacer el ZIP: ${e instanceof Error ? e.message : String(e)}`)
    } finally { setBajando(false) }
  }
  const salidas: Salidas = { listo: !!a, enPantalla: imprimiendo, pantalla: () => { setPagina(0); setImprimiendo((x) => !x) }, imprimir, pdf: bajarPdf, xls: bajarExcel, correo,
    ...(que === 'emitidas' || que === 'recibidas' ? { documentos } : {}) }
  const enVentana = useSalidasPropias(salidas)

  // ── Las configuraciones guardadas (ERP10: la lista de al lado del correo).
  const [guardadas, setGuardadas] = useState<ConfiguracionGuardada[]>(() => leerConfiguraciones(que))
  const [nombrando, setNombrando] = useState<string | null>(null)
  const usarGuardada = (nombre: string) => {
    const g = guardadas.find((x) => x.nombre === nombre)
    if (!g) return
    setVals({ ...valoresPorDefecto(que, hoy), ...g.valores, fechaListado: hoy })
    setHecho(`Configuración «${nombre}» puesta.`)
  }

  // Esc: en la hoja, vuelve al listado.
  const raiz = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return
      const foco = document.activeElement
      if (!foco || !raiz.current?.contains(foco)) return
      if (imprimiendo) { e.preventDefault(); setImprimiendo(false) }
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [imprimiendo])

  const ponerFechas = (d: string, h: string) => { if (ejercicio) setFechas({ ejercicio: ejercicio.id, desde: d, hasta: h }) }
  const columnas = av?.columnas ?? []
  const anchos = av?.anchos ?? ANCHOS[ef]
  const cargando = !faltaCuenta && !crudo.datos && !crudo.error
  const pc = primeraCifra(columnas)
  // E4 · Con muchas columnas (comparativas) y en el balance y la PyG (sus filas no tienen documento), el listado a todo el
  // ancho, sin el panel del documento.
  // E4c · Acumulados (un mes por columna) y Retenciones (8 columnas con el tercero y el modelo), también a todo el ancho.
  const anchoEntero = que === 'balance' || que === 'pyg' || que === 'acumulados' || que === 'retenciones' || columnas.length > 8

  return (
    <div className="kl-listado" ref={raiz} data-prueba="listado-nucleo" data-listado={que} aria-busy={cargando || undefined}
      data-ancho={anchoEntero || undefined} data-compacta={columnas.length > 8 || undefined}>
      {!enVentana && <BarraSalidas s={salidas} />}
      <header className="kl-cabecera">
        <h1 className="kl-titulo">{NOMBRE[ef]}</h1>
        {a && (a.cuadra === null
          ? <EstadoFicha tono="gris" fuerte={cuantasTexto(ef, a.cuantas)} resto="" />
          : a.cuadra
            ? <EstadoFicha tono="verde" fuerte="Cuadra." resto={cuantasTexto(ef, a.cuantas)} />
            : <EstadoFicha tono="ambar" fuerte="No cuadra." resto={cuantasTexto(ef, a.cuantas)} />)}
        {a && cosas > 0 && <EstadoFicha tono="ambar" fuerte={`${cosas} ${cosas === 1 ? 'cosa' : 'cosas'} que mirar`} resto="" />}
        {/* E4 · «Ver como se imprime» (la Pantalla de ERP10) y las configuraciones guardadas (la lista de ERP10). */}
        <div className="kl-cabecera-botones">
          {/* MAY1 · Al mayor nuevo, con la misma cuenta. */}
          {que === 'mayor' && (
            <Link className="kf-enlace" to={`${rutaLibros('mayor', 'mayor-nuevo')}?${new URLSearchParams({
              ...(rango.desde ? { cuenta: rango.hasta && rango.hasta !== rango.desde ? `${rango.desde}-${rango.hasta}` : rango.desde } : {}),
              ...(ejercicio ? { ejercicio: ejercicio.code } : {}),
            })}`}>Abrir en el mayor nuevo</Link>
          )}
          <button type="button" className="kf-boton-hueco" title="Pantalla" disabled={!a} onClick={() => { setPagina(0); setImprimiendo(!imprimiendo) }}>
            {imprimiendo ? 'Volver al listado' : 'Ver como se imprime'}
          </button>
          <select className="kl-guardadas" aria-label="Configuración guardada" value="" onChange={(e) => {
            const v = e.target.value
            if (v === '+') setNombrando('')
            else if (v.startsWith('-')) setGuardadas(borrarConfiguracion(que, v.slice(1)))
            else if (v) usarGuardada(v)
          }}>
            <option value="">Configuración…</option>
            {guardadas.length > 0 && <optgroup label="Poner">{guardadas.map((g) => <option key={g.nombre} value={g.nombre}>{g.nombre}</option>)}</optgroup>}
            <option value="+">Guardar esta configuración…</option>
            {guardadas.length > 0 && <optgroup label="Borrar">{guardadas.map((g) => <option key={g.nombre} value={`-${g.nombre}`}>Borrar «{g.nombre}»</option>)}</optgroup>}
          </select>
          {nombrando !== null && (
            <span className="kl-nombrar">
              <input aria-label="Nombre de la configuración" placeholder="Nombre" value={nombrando} autoFocus onChange={(e) => setNombrando(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && nombrando.trim()) { setGuardadas(guardarConfiguracion(que, nombrando, vals)); setHecho(`Guardada: «${nombrando.trim()}».`); setNombrando(null) } if (e.key === 'Escape') { e.preventDefault(); setNombrando(null) } }} />
              <button type="button" className="kf-boton-hueco" disabled={!nombrando.trim()} onClick={() => { setGuardadas(guardarConfiguracion(que, nombrando, vals)); setHecho(`Guardada: «${nombrando.trim()}».`); setNombrando(null) }}>Guardar</button>
            </span>
          )}
        </div>
      </header>
      {hecho && !imprimiendo && <p className="kl-hecho" role="status">{hecho}</p>}
      <div className="kl-cuerpo">
        <div className="kl-izquierda">
          {imprimiendo && hoja && pag ? (
            <>
              <div className="kl-datos kl-barra-hoja">
                <span className="kl-apoyo" role="status">{hecho ?? 'Así sale en papel y en PDF'}</span>
                <button type="button" className="kf-flecha" aria-label="Página anterior" disabled={pag.numero <= 1} onClick={() => setPagina(pag.numero - 2)}>‹</button>
                <span data-prueba="pagina">Página {pag.numero + hoja.primera - 1} de {hoja.paginas.length + hoja.primera - 1}</span>
                <button type="button" className="kf-flecha" aria-label="Página siguiente" disabled={pag.numero >= hoja.paginas.length} onClick={() => setPagina(pag.numero)}>›</button>
                <span className="kl-hueco" />
              </div>
              <div className="kl-mesa">
                <article className="kl-hoja" data-apaisada={hoja.apaisada || undefined} data-compacta={hoja.columnas.length > 8 || undefined} style={{ fontSize: `${(12 * hoja.letra) / 8}px` }} aria-label={`${hoja.titulo}, página ${pag.numero}`}>
                  <header className="kl-hoja-cabecera">
                    <div><strong>{hoja.cabecera.empresa}</strong>{hoja.cabecera.nif && <span>N.I.F. {hoja.cabecera.nif}</span>}</div>
                    <div className="kl-der"><strong>{hoja.titulo}</strong><span>{hoja.cabecera.subtitulo}</span></div>
                  </header>
                  <table className="kl-hoja-tabla">
                    <colgroup>{hoja.anchos.map((w, i, t) => <col key={i} style={{ width: `${(100 * w) / t.reduce((x, y) => x + y, 0)}%` }} />)}</colgroup>
                    {(hoja.repetirCabecera || pag.numero === 1) && <thead><tr>{hoja.columnas.map((c, i) => <th key={`${c.titulo}${i}`} className={c.cifra ? 'kl-der' : undefined}>{c.titulo}</th>)}</tr></thead>}
                    <tbody>
                      {pag.lineas.map((l, i) => (
                        <tr key={i} data-clase={l.clase}>{l.celdas.map((v, k) => <td key={k} className={hoja.columnas[k]?.cifra ? 'kl-der' : undefined}>{hoja.columnas[k] ? textoCelda(v, hoja.columnas[k]) : ''}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                  <footer className="kl-hoja-pie"><span>{textoSigue(pag)}</span><span>{textoPagina(hoja, pag)}</span></footer>
                </article>
              </div>
            </>
          ) : (
            <>
              <div className="kl-datos" role="group" aria-label="Datos del informe">
                <button type="button" className="kl-plegar" aria-expanded={panel} aria-controls="kl-panel-opciones" onClick={() => setPanel(!panel)}>
                  <span aria-hidden="true">{panel ? '⌄' : '›'}</span> Datos del informe
                </button>
                {sinFechas(que) ? (
                  // E4c · Acumulados, como ERP10: el Periodo contable (el ejercicio de arriba) y el «Mes» del panel; sin fechas.
                  <span className="kl-apoyo" data-prueba="periodo-contable">Periodo contable <strong>{ejercicio ? `Ejercicio ${ejercicio.code}` : ''}</strong></span>
                ) : (
                  <>
                    <select aria-label="Periodo" value={elegido} onChange={(e) => { const p = periodos.find((x) => x.id === e.target.value); if (p) ponerFechas(p.desde, p.hasta) }}>
                      {periodos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                      {elegido === 'otras' && <option value="otras">Otras fechas</option>}
                    </select>
                    <span className="kl-apoyo">del</span>
                    <CasillaFecha id="kl-desde" etiqueta="Desde" iso={desde} hoy={hoy} casilla={false} poner={(f) => f && ponerFechas(f, f > hasta ? f : hasta)} />
                    <span className="kl-apoyo">al</span>
                    <CasillaFecha id="kl-hasta" etiqueta="Hasta" iso={hasta} hoy={hoy} casilla={false} poner={(f) => f && ponerFechas(f < desde ? f : desde, f)} />
                  </>
                )}
                {conCuentas(que) && (
                  <span className="kl-rango">
                    <span className="kl-apoyo">{que === 'acumulados' ? 'Subcuenta inicial' : 'De la cuenta'}</span>
                    <CasillaCuenta id="kl-cuenta-desde" etiqueta="De la cuenta" valor={rangoPuesto.desde} marca="primera" cuentas={cuentas.datos ?? []} poner={(v) => setRango((r) => ({ ...r, desde: v }))} />
                    <span className="kl-apoyo">{que === 'acumulados' ? 'final' : 'a la'}</span>
                    <CasillaCuenta id="kl-cuenta-hasta" etiqueta="A la cuenta" valor={rangoPuesto.hasta} marca="última" cuentas={cuentas.datos ?? []} poner={(v) => setRango((r) => ({ ...r, hasta: v }))} />
                  </span>
                )}
              </div>
              {panel && <PanelOpciones que={que} vals={vals} poner={poner} cuentas={cuentas.datos ?? []} empresa={activa?.razonSocial || activa?.nombre || ''} />}
              <div className="kl-caja">
                <div className="kl-rueda">
                  <table className="kl-tabla" role="treegrid" aria-label={NOMBRE[que]}>
                    <colgroup>{anchos.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
                    <thead><tr>{columnas.map((c, i) => <th key={`${c.titulo}${i}`} className={c.cifra ? 'kl-der' : undefined}>{c.titulo}</th>)}</tr></thead>
                    <tbody ref={tabla} onKeyDown={tecla}>
                      {filas.map((v, idx) => {
                        const f = v.fila
                        const elegida = f.id === sel || (!sel && idx === 0)
                        return [
                          <tr key={f.id} data-fila={f.id} data-clase={f.clase} data-nivel={f.nivel} data-cuenta={f.cuenta} data-mirar={f.mirar ? 'si' : undefined}
                            aria-level={f.nivel + 1} aria-expanded={v.conHijos ? v.abierta : undefined} aria-selected={f.id === sel} tabIndex={elegida ? 0 : -1}
                            onClick={() => { setSel(f.id); if (v.conHijos) alternar(f.id) }} onDoubleClick={() => abrirAsiento(f.entryId)} onFocus={() => setSel(f.id)}>
                            {celdasDe(f.celdas, columnas, f.junta, f.nivel, v.conHijos, v.abierta, leyendo.has(f.id))}
                          </tr>,
                          f.mirar && (
                            <tr key={`${f.id}:mirar`} className="kl-mira" aria-hidden="false">
                              <td colSpan={columnas.length}><strong>Mira esto.</strong> {f.mirar}</td>
                            </tr>
                          ),
                        ]
                      })}
                    </tbody>
                  </table>
                  {faltaCuenta && (
                    <p className="kl-nota" data-prueba="mayor-sin-cuenta">
                      Escribe la cuenta en «De la cuenta» (o un rango: de la … a la …) y sale su mayor. <button type="button" className="kf-enlace" onClick={() => setTodas(true)}>Todas las cuentas</button>
                    </p>
                  )}
                  {cargando && <p className="kl-nota" aria-busy="true">Leyendo el listado…</p>}
                  {crudo.error && <p className="kl-nota" data-tono="mal" role="alert">No se ha podido leer el listado: {crudo.error} <button type="button" className="kf-enlace" onClick={crudo.recargar}>Volver a intentarlo</button></p>}
                  {a && !faltaCuenta && !filas.length && <p className="kl-nota">Sin movimientos entre el {desde.split('-').reverse().join('/')} y el {hasta.split('-').reverse().join('/')}.</p>}
                  {fallo && <p className="kl-nota" data-tono="mal" role="alert">{fallo}</p>}
                </div>
                <table className="kl-tabla kl-total" aria-label="Total">
                  <colgroup>{anchos.map((w, i) => <col key={i} style={{ width: `${w}%` }} />)}</colgroup>
                  <tbody>
                    <tr>
                      <td colSpan={pc}>
                        <strong>{av?.totalNombre ?? 'Total'}</strong>
                        {que !== 'acumulados' && <span className="kl-abrir">Abrir: {(['todo', 3, 1] as Hasta[]).map((h, i) => (
                          <span key={String(h)}>{i > 0 && ' · '}<button type="button" className="kf-enlace" onClick={() => a && void abrir(abrirHasta(a, h))}>{h === 'todo' ? 'todo' : h === 3 ? 'a 3 cifras' : 'a 1 cifra'}</button></span>
                        ))}</span>}
                      </td>
                      {av?.total.slice(pc).map((v, k) => <td key={k} className="kl-der" data-prueba={`total-${columnas[pc + k]?.titulo}`}>{columnas[pc + k] ? textoCelda(v, columnas[pc + k]) : ''}</td>)}
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}
          <footer className="kl-ayuda">
            <span>Pulsa un grupo o una cuenta y se abre ahí mismo</span>
            <span>Pulsa un movimiento y a la derecha sale su documento</span>
            <span>Dos veces sobre un movimiento abre su asiento en otra pestaña</span>
          </footer>
        </div>
        {!anchoEntero && <PanelDocumento unaFila
          documento={entryId ? (doc.error ? null : doc.datos === null ? undefined : doc.datos.doc) : null}
          sinDocumentoTexto={entryId ? 'Este movimiento no tiene documento.' : 'Marca un movimiento y aquí sale su documento.'}
          accion={<button type="button" className="kf-enlace" disabled={!entryId} onClick={() => abrirAsiento(entryId ?? undefined)}>Abrir el asiento</button>}
          otra={{
            nombre: `Qué mirar · ${cosas}`, corto: `Mirar · ${cosas}`,
            contenido: (
              <div className="kl-que-mirar">
                {!cosas && a && <p className="kf-panel-nota">Nada que mirar en este listado.</p>}
                {a?.avisos.map((t) => <p key={t} className="kl-aviso">{t}</p>)}
                {mirar.length > 0 && (
                  <ul>
                    {mirar.map((m) => (
                      <li key={m.id}>
                        <button type="button" onClick={() => { setAbiertas({ clave: claveArbol, ids: new Set([...ab, ...camino(a!, m.id)]) }); enfocar(m.id) }}>
                          <strong>{m.cuenta}</strong> {m.texto}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ),
          }} />}
      </div>
    </div>
  )
}

/**
 * E4 · El panel «Datos del informe» (plegable): los grupos de la ventana de ERP10 con sus nombres. Lo que Sumied aún no
 * hace, apagado con «Aún no está en Sumied»; lo que Sumied añade, con «Más de Sumied»; lo que solo cambia el papel, con
 * «al imprimir».
 */
function PanelOpciones({ que, vals, poner, cuentas, empresa }: { que: QueListado; vals: ValoresOpciones; poner: (id: string, v: string | boolean) => void; cuentas: readonly { code: string; name: string }[]; empresa: string }) {
  const grupos = OPCIONES[que]
  return (
    <div className="kl-panel" id="kl-panel-opciones" role="region" aria-label="Datos del informe">
      {(que === 'iva' || que === 'emitidas' || que === 'recibidas') && (
        <fieldset className="kl-grupo">
          <legend>Seleccione la empresa</legend>
          <label className="kl-op"><span>Empresa</span><input value={empresa} readOnly aria-readonly="true" /></label>
        </fieldset>
      )}
      {grupos.map((g) => (
        <fieldset key={g.titulo} className="kl-grupo" data-casillas={g.opciones.every((o) => o.tipo === 'casilla') || undefined}>
          <legend>{g.titulo}</legend>
          {g.opciones.map((o) => <ControlOpcion key={o.id} o={o} valor={vals[o.id]} poner={(v) => poner(o.id, v)} cuentas={cuentas} />)}
        </fieldset>
      ))}
    </div>
  )
}

function ControlOpcion({ o, valor, poner, cuentas }: { o: Opcion; valor: string | boolean | undefined; poner: (v: string | boolean) => void; cuentas: readonly { code: string; name: string }[] }) {
  const id = `kl-op-${o.id}`
  const marca = o.aun ? <em className="kl-aun">{AUN}</em> : o.mejora ? <em className="kl-mejora">Más de Sumied</em> : o.impresion ? <em className="kl-impresion">al imprimir</em> : null
  if (o.tipo === 'casilla') {
    return (
      <label className="kl-op kl-op-casilla" htmlFor={id} title={o.aun ? AUN : o.ayuda} data-aun={o.aun || undefined}>
        <input id={id} type="checkbox" checked={valor === true} disabled={o.aun} onChange={(e) => poner(e.target.checked)} />
        <span>{o.etiqueta}</span>{marca}
      </label>
    )
  }
  return (
    <label className="kl-op" htmlFor={id} title={o.aun ? AUN : o.ayuda} data-aun={o.aun || undefined} data-tipo={o.tipo}>
      <span>{o.etiqueta}{marca}</span>
      {o.tipo === 'lista' ? (
        <select id={id} value={typeof valor === 'string' ? valor : ''} disabled={o.aun || o.fijo} data-fijo={o.fijo || undefined} onChange={(e) => poner(e.target.value)}>
          {o.elecciones!.map((x) => <option key={x.valor} value={x.valor} disabled={x.aun}>{x.texto}{x.aun ? ` (${AUN.toLowerCase()})` : ''}</option>)}
        </select>
      ) : o.tipo === 'cuenta' && !o.aun ? (
        <CasillaCuenta id={id} etiqueta={o.etiqueta} valor={typeof valor === 'string' ? valor : ''} marca="" cuentas={cuentas} poner={(v) => poner(v)} />
      ) : (
        <input id={id} type={o.tipo === 'fecha' ? 'date' : 'text'} inputMode={o.tipo === 'numero' ? 'numeric' : undefined} value={typeof valor === 'string' ? valor : ''} disabled={o.aun}
          onChange={(e) => poner(o.tipo === 'numero' ? e.target.value.replace(/\D/g, '') : e.target.value)} />
      )}
    </label>
  )
}

/** La primera columna de cifras (donde acaba el «Total» de la izquierda). */
const primeraCifra = (cs: readonly Columna[]): number => Math.max(1, cs.findIndex((c) => c.cifra))

/** Las celdas de una fila: la primera con su sangría y su flecha; las dos primeras juntas si la fila lo pide. */
function celdasDe(celdas: readonly Celda[], cs: readonly Columna[], junta: number | undefined, nivel: number, conHijos: boolean, abierta: boolean, leyendo: boolean) {
  const flecha = conHijos ? <span className="kl-flecha" aria-hidden="true">{leyendo ? '…' : abierta ? '⌄' : '›'}</span> : <span className="kl-flecha" aria-hidden="true" />
  const juntas = junta ?? 1
  const primera = <td key={0} colSpan={juntas > 1 ? juntas : undefined} style={{ paddingLeft: 6 + nivel * 12 }}>{flecha}{textoCelda(celdas[0], cs[0])}</td>
  const resto = celdas.slice(juntas).map((v, k) => {
    const col = cs[k + juntas]
    return <td key={k + 1} className={col?.cifra ? 'kl-der' : undefined}>{col ? textoCelda(v, col) : ''}</td>
  })
  return [primera, ...resto]
}

/** De la cuenta … a la …: se escribe como en ERP10 («4300», «430.12») y F4 o escribir enseña la lupa (cuentasQueEncajan). */
function CasillaCuenta({ id, etiqueta, valor, marca, cuentas, poner }: { id: string; etiqueta: string; valor: string; marca: string; cuentas: readonly { code: string; name: string }[]; poner: (v: string) => void }) {
  const [texto, setTexto] = useState<string | null>(null)
  const [lupa, setLupa] = useState(false)
  const [i, setI] = useState(0)
  const digitos = cuentas[0]?.code.length ?? 8
  const plan = useMemo(() => cuentas.map((c) => ({ codigo: c.code, nombre: c.name })), [cuentas])
  const t = texto ?? valor
  const encajan = lupa && t ? cuentasQueEncajan(t, plan, digitos).slice(0, 8) : lupa ? plan.slice(0, 8) : []
  const fijar = (v: string) => { poner(cuentaDeListado(v, digitos) ?? v); setTexto(null); setLupa(false) }
  return (
    <span className="kf-con-sugerencias">
      <input id={id} aria-label={etiqueta} className="kl-cuenta" placeholder={marca} value={t} inputMode="numeric" autoComplete="off"
        role="combobox" aria-expanded={encajan.length > 0} aria-controls={`${id}-lista`}
        onChange={(e) => { setTexto(e.target.value); setLupa(true); setI(0) }}
        onBlur={() => { if (texto !== null) fijar(texto.trim() === '' ? '' : /^\d+$/.test(texto.trim()) ? texto.trim() : valor); setLupa(false) }}
        onKeyDown={(e) => {
          if (e.key === 'F4') { e.preventDefault(); setLupa(true); setI(0); return }
          if (e.key === 'ArrowDown' && encajan.length) { e.preventDefault(); setI((x) => Math.min(encajan.length - 1, x + 1)) }
          if (e.key === 'ArrowUp' && encajan.length) { e.preventDefault(); setI((x) => Math.max(0, x - 1)) }
          if (e.key === 'Enter') { e.preventDefault(); const e0 = (texto ?? valor).trim(); fijar(i === 0 && cuentaDeListado(e0, digitos) ? e0 : encajan[i]?.codigo ?? e0) }
          if (e.key === 'Escape' && lupa) { e.preventDefault(); setLupa(false) }
        }} />
      {encajan.length > 0 && (
        <ul className="kf-sugerencias" id={`${id}-lista`} role="listbox">
          {encajan.map((c, k) => (
            <li key={c.codigo} role="option" aria-selected={k === i} onMouseDown={(e) => { e.preventDefault(); fijar(c.codigo) }}>{c.codigo} · {c.nombre}</li>
          ))}
        </ul>
      )}
    </span>
  )
}

