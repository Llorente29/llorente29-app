// src/modules/conta/nucleo/listado/arbolLibros.ts
//
// E4c (06/12) · Las pantallas de Libros que faltaban en el molde de listado, con TODAS las opciones de su ventana de
// ERP10 (capturas de Julio del 06/12): Listado de acumulados mensuales, Listado de retenciones y Libro registro de
// suplidos. Núcleo puro (sin React ni base): entra lo leído, sale el árbol del molde (arbol.ts).
//
// LAS CIFRAS SON LAS DE SIEMPRE (regla 31): Acumulados suma Debe − Haber de cada mes y lo arrastra desde el primer día
// del ejercicio (lo de Acumulados en SumasSaldos.tsx); Retenciones suma la base y lo retenido de cada apunte con su
// signo (retenciones() de librosService) y agrupa por modelo y trimestre como la pantalla de siempre; Suplidos es el
// extracto de cada cuenta de suplidos (extracto de lib/extractos, como Suplidos en OtrosLibros.tsx). Lo prueba
// tests/unit/modules/conta/e4/libros.test.ts.
//
// Mejoras (Julio, 06/12: «donde tengan sentido»): Acumulados contra el año anterior (al mismo mes, con la diferencia en
// € y %) y el movimiento de cada mes con su total; Retenciones con los totales por modelo y trimestre y por clave del 190.

import { extracto, type ApunteMayor } from '@/modules/conta/lib/extractos'
import { trimestre } from '@/modules/conta/lib/libroRegistro'
import { enRango, type Arbol, type Celda, type Columna, type Fila } from './arbol'
import { MODELOS_RETENCION, diferenciaDe, marcada, texto, type ValoresOpciones } from './opciones'

const c = (n: number) => Math.round(n * 100)
const col = (titulo: string, cifra: boolean): Columna => ({ titulo, cifra })
const ddmmaaaa = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}/${f.slice(0, 4)}`
const MES_CORTO = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const MES_LARGO = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const conTodas = (filas: Map<string, Fila>, raiz: string[], columnas: Columna[], total: Celda[], extra: Partial<Arbol> = {}): Arbol =>
  ({ raiz, filas, columnas, total, cuantas: raiz.length, cuadra: null, avisos: [], ...extra })

// ── Acumulados ────────────────────────────────────────────────────────────

/** Los meses de un ejercicio («2026-01» … «2026-12»). */
export function mesesDe(inicio: string, fin: string): string[] {
  const r: string[] = []
  let y = Number(inicio.slice(0, 4)); let m = Number(inicio.slice(5, 7))
  while (`${y}-${String(m).padStart(2, '0')}` <= fin.slice(0, 7)) { r.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++ } }
  return r
}

/** Los meses hasta el «Mes» de ERP10 (12 · Diciembre: todos). */
export function mesesHasta(meses: readonly string[], mes: number): string[] {
  const i = meses.findIndex((m) => Number(m.slice(5, 7)) === mes)
  return i < 0 ? [...meses] : meses.slice(0, i + 1)
}

type ApAcum = Pick<ApunteMayor, 'cuenta' | 'nombreCuenta' | 'fecha' | 'debe' | 'haber'>

/**
 * Lo de cada cuenta en cada mes (Debe − Haber, en céntimos), con su nombre: lo que suma Acumulados de siempre. `nivel`:
 * subcuenta o las primeras cifras (3 cuenta, 2 subgrupo, 1 grupo). `rango`: Subcuenta inicial y final.
 */
export function movimientoPorMes(ms: readonly ApAcum[], nivel: string, rango: { desde: string; hasta: string }): Map<string, { nombre: string; mov: Map<string, number> }> {
  const m = new Map<string, { nombre: string; mov: Map<string, number> }>()
  const cifras = nivel === 'subcuenta' ? null : Number(nivel)
  for (const x of ms) {
    if ((rango.desde || rango.hasta) && !enRango(x.cuenta, rango.desde, rango.hasta)) continue
    const k = cifras ? x.cuenta.slice(0, cifras) : x.cuenta
    const f = m.get(k) ?? { nombre: cifras ? '' : x.nombreCuenta, mov: new Map<string, number>() }
    const mes = x.fecha.slice(0, 7)
    f.mov.set(mes, (f.mov.get(mes) ?? 0) + c(x.debe) - c(x.haber))
    m.set(k, f)
  }
  return m
}

/**
 * El Listado de acumulados mensuales. Columnas: Cuenta, Nombre y un mes por columna hasta el «Mes»: el saldo al final de
 * cada mes (Saldos acumulados, como siempre) o lo movido en el mes (Movimiento de cada mes, con su total). Con «Con el año
 * anterior», al final lo mismo del ejercicio anterior al mismo mes, y la diferencia en € y %. `anterior` null: no hay
 * ejercicio anterior (la columna lo dice, no se inventan ceros). `nombres`: los de los grupos, subgrupos y cuentas.
 */
export function arbolAcumulados(ms: readonly ApAcum[], meses: readonly string[], v: ValoresOpciones, rango: { desde: string; hasta: string },
  nombres: ReadonlyMap<string, string>, anterior: { ms: readonly ApAcum[]; meses: readonly string[] } | null): Arbol {
  const nivel = texto(v, 'nivel') || 'subcuenta'
  const porMes = texto(v, 'tipoListado') === 'mes'
  const mes = Number(texto(v, 'mes')) || 12
  const ver = mesesHasta(meses, mes)
  const comparar = texto(v, 'comparar') === 'anio'
  const conTotal = porMes && marcada(v, 'conTotal')
  const datos = movimientoPorMes(ms, nivel, rango)
  const antes = comparar && anterior ? movimientoPorMes(anterior.ms, nivel, rango) : null
  const verAntes = comparar && anterior ? mesesHasta(anterior.meses, mes) : []
  /** Lo de una cuenta en sus meses: el acumulado al final de cada uno, o lo de cada uno. */
  const columnasDe = (mov: Map<string, number> | undefined, todos: readonly string[], hasta: readonly string[]): number[] => {
    let acc = 0
    const r: number[] = []
    for (const m of todos) { const x = mov?.get(m) ?? 0; acc += x; if (hasta.includes(m)) r.push(porMes ? x : acc) }
    return r
  }
  const resumen = (xs: number[]) => (porMes ? xs.reduce((a, b) => a + b, 0) : xs[xs.length - 1] ?? 0)
  const codigos = [...new Set([...datos.keys(), ...(antes ? antes.keys() : [])])].sort()
  const año = Number((meses[0] ?? '0000').slice(0, 4))
  const etiquetaMes = MES_LARGO[mes - 1] ?? ''
  const columnas: Columna[] = [col('Cuenta', false), col('Nombre', false), ...ver.map((m) => col(`${MES_CORTO[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`, true))]
  if (conTotal) columnas.push(col('Total', true))
  if (comparar) {
    const quien = anterior ? `${porMes ? 'Total' : 'Saldo'} ${etiquetaMes} ${año - 1}` : '(sin ejercicio)'
    columnas.push(col(porMes ? `Total ${año}` : `Saldo ${etiquetaMes} ${año}`, true), col(quien, true), col('Diferencia €', true), col('%', true))
  }
  const filas = new Map<string, Fila>()
  const raiz: string[] = []
  const sumas = columnas.map(() => 0)
  for (const code of codigos) {
    const actual = columnasDe(datos.get(code)?.mov, meses, ver)
    const celdas: Celda[] = [code, datos.get(code)?.nombre || nombres.get(code) || '', ...actual.map((x) => (x === 0 ? null : x / 100))]
    if (conTotal) celdas.push(resumen(actual) / 100)
    if (comparar) {
      const a = resumen(actual)
      if (antes && anterior) {
        const b = resumen(columnasDe(antes.get(code)?.mov, anterior.meses, verAntes))
        const d = diferenciaDe(a / 100, b / 100)
        celdas.push(a / 100, b / 100, d.euros, d.pct)
      } else celdas.push(a / 100, null, null, null)
    }
    // Sale toda cuenta con movimientos hasta el último mes que se ve (como la pantalla de siempre, aunque acabe a 0), o
    // con algo que comparar.
    const ultimo = ver[ver.length - 1] ?? ''
    if (![...(datos.get(code)?.mov.keys() ?? [])].some((m) => m <= ultimo) && !antes?.has(code)) continue
    // «Ocultar cuentas en blanco»: sin importe en ninguna de las columnas que se ven (por eso los totales no cambian).
    if (marcada(v, 'sinBlancas') && !celdas.some((x) => typeof x === 'number' && x !== 0)) continue
    const id = `a:${code}`
    filas.set(id, { id, padre: null, nivel: 0, clase: 'cuenta', celdas, hijos: [], ...(nivel === 'subcuenta' ? { cuenta: code } : {}) })
    raiz.push(id)
    celdas.forEach((x, i) => { if (i >= 2 && typeof x === 'number' && columnas[i].titulo !== '%') sumas[i] += c(x) })
  }
  const total: Celda[] = columnas.map((k, i) => (i < 2 || k.titulo === '%' ? null : sumas[i] / 100))
  const n = columnas.length - 2
  const ancho = Math.max(4.5, Math.min(12, 70 / Math.max(1, n)))
  return conTodas(filas, raiz, columnas, total, {
    anchos: [9, 100 - 9 - ancho * n, ...Array(n).fill(ancho)],
    hoja: { anchos: [18, 46, ...Array(n).fill((269 - 64) / Math.max(1, n))], apaisada: true, sumar: [], soloHojas: false, letra: n > 12 ? 6 : 7 },
    avisos: comparar && !anterior ? ['No hay ejercicio anterior en Sumied: no hay con qué comparar.'] : [],
  })
}

// ── Retenciones ───────────────────────────────────────────────────────────

export interface ApRetencion {
  entryId: string; fecha: string; modelo: string; base: number; importe: number; cuenta: string; concepto: string
  serie?: number; numero?: number | null; documento?: string | null; tipoId?: string | null
}
export interface TipoRet { nombre: string; clave: string | null; subclave: string | null }
/** La subcuenta del tercero de cada asiento (el proveedor, el trabajador o el cliente) y su nombre. */
export type TerceroDelAsiento = ReadonlyMap<string, { cuenta: string; nombre: string }>

/** El tercero de un asiento con retención: su primera línea de tercero (40, 41, 43, 44, 46 o 55). */
export function terceroDe(lineas: readonly { cuenta: string; nombre: string }[]): { cuenta: string; nombre: string } | null {
  return lineas.find((l) => /^(40|41|43|44|46|55)/.test(l.cuenta) && !/^(407|438)/.test(l.cuenta)) ?? null
}

export const nombreModelo = (m: string): string => (MODELOS_RETENCION[m] ? `${m} · ${MODELOS_RETENCION[m]}` : m)
const asiento = (r: { serie?: number; numero?: number | null }) => (r.numero ? `${r.serie ?? ''}/${r.numero}` : '')

/**
 * El Listado de retenciones. Columnas: Fecha, Asiento, Documento, Subcuenta, Nombre, Modelo, Base, Retenido. Filtros de
 * ERP10: Tipo de movimientos (recibidas: lo que retienes, la 4751; expedidas: lo que te retienen, la 473), Tipo de
 * retención (el modelo), Subcuenta del tercero, Serie; Ordenación; Agrupar por subcuenta. Al final, si se piden, los
 * totales por modelo y trimestre (los de la pantalla de siempre) y por clave del 190.
 */
export function arbolRetenciones(rs: readonly ApRetencion[], terceros: TerceroDelAsiento, tipos: ReadonlyMap<string, TipoRet>, v: ValoresOpciones): Arbol {
  const mov = texto(v, 'tipoMovimientos')
  const modelo = texto(v, 'tipoRetencion')
  const sub = texto(v, 'subcuenta').trim()
  const serie = texto(v, 'serie').trim()
  const vale = (r: ApRetencion) => (mov !== 'recibidas' || !r.cuenta.startsWith('473')) && (mov !== 'expedidas' || r.cuenta.startsWith('473'))
    && (!modelo || r.modelo === modelo) && (!sub || (terceros.get(r.entryId)?.cuenta ?? '').startsWith(sub)) && (!serie || String(r.serie ?? '') === serie)
  const orden = texto(v, 'ordenacion')
  const cuentaDe = (r: ApRetencion) => terceros.get(r.entryId)?.cuenta ?? ''
  const cmp = (a: ApRetencion, b: ApRetencion) => (orden === 'documento' ? (a.serie ?? 0) - (b.serie ?? 0) || (a.documento ?? '').localeCompare(b.documento ?? '', 'es', { numeric: true }) || (a.numero ?? 0) - (b.numero ?? 0)
    : orden === 'subcuenta' ? cuentaDe(a).localeCompare(cuentaDe(b)) : 0) || a.fecha.localeCompare(b.fecha)
  const lista = rs.filter(vale).sort(cmp)
  const columnas = [col('Fecha', false), col('Asiento', false), col('Documento', false), col('Subcuenta', false), col('Nombre', false), col('Modelo', false), col('Base', true), col('Retenido', true)]
  const filas = new Map<string, Fila>()
  const raiz: string[] = []
  const celdasDe = (r: ApRetencion): Celda[] => {
    const t = terceros.get(r.entryId)
    return [ddmmaaaa(r.fecha), asiento(r), r.documento ?? '', t?.cuenta ?? '', t?.nombre || r.concepto, nombreModelo(r.modelo), r.base, r.importe]
  }
  const suma = (xs: readonly ApRetencion[]) => ({ base: xs.reduce((a, r) => a + c(r.base), 0) / 100, ret: xs.reduce((a, r) => a + c(r.importe), 0) / 100 })
  if (marcada(v, 'agrupar')) {
    const grupos = new Map<string, ApRetencion[]>()
    for (const r of lista) { const k = cuentaDe(r); grupos.set(k, [...(grupos.get(k) ?? []), r]) }
    for (const [k, xs] of [...grupos.entries()].sort(([a], [b]) => (a || '~').localeCompare(b || '~'))) {
      const id = `g:${k}`
      const s = suma(xs)
      const nombre = k ? terceros.get(xs[0].entryId)?.nombre ?? '' : 'Sin tercero en el asiento'
      filas.set(id, { id, padre: null, nivel: 0, clase: 'cuenta', junta: 5, celdas: [`${k || '—'} · ${nombre} · ${xs.length} ${xs.length === 1 ? 'apunte' : 'apuntes'}`, '', '', '', '', '', s.base, s.ret], hijos: [], ...(k ? { cuenta: k } : {}) })
      raiz.push(id)
      xs.forEach((r, i) => { const h = `${id}:${i}`; filas.set(h, { id: h, padre: id, nivel: 1, clase: 'movimiento', celdas: celdasDe(r), hijos: [], entryId: r.entryId, ...(cuentaDe(r) ? { cuenta: cuentaDe(r) } : {}) }); filas.get(id)!.hijos.push(h) })
    }
  } else {
    lista.forEach((r, i) => { const id = `r:${i}`; filas.set(id, { id, padre: null, nivel: 0, clase: 'movimiento', celdas: celdasDe(r), hijos: [], entryId: r.entryId, ...(cuentaDe(r) ? { cuenta: cuentaDe(r) } : {}) }); raiz.push(id) })
  }
  const cuantas = lista.length
  // Los totales por modelo y trimestre: los de la pantalla de Retenciones de siempre.
  if (marcada(v, 'porModelo') && lista.length) {
    const m = new Map<string, { modelo: string; t: string; base: number; importe: number; apuntes: number }>()
    for (const r of lista) {
      const k = `${r.modelo}·${trimestre(r.fecha)}`
      const g = m.get(k) ?? { modelo: r.modelo, t: trimestre(r.fecha), base: 0, importe: 0, apuntes: 0 }
      g.base = (c(g.base) + c(r.base)) / 100; g.importe = (c(g.importe) + c(r.importe)) / 100; g.apuntes++
      m.set(k, g)
    }
    const id = 'res:modelo'
    filas.set(id, { id, padre: null, nivel: 0, clase: 'resumen', junta: 6, celdas: ['Totales por modelo y trimestre', '', '', '', '', '', null, null], hijos: [] })
    raiz.push(id)
    for (const g of [...m.values()].sort((a, b) => a.modelo.localeCompare(b.modelo) || a.t.localeCompare(b.t))) {
      const h = `${id}:${g.modelo}:${g.t}`
      filas.set(h, { id: h, padre: id, nivel: 1, clase: 'resumen', junta: 6, celdas: [`${nombreModelo(g.modelo)} · ${g.t} · ${g.apuntes} ${g.apuntes === 1 ? 'apunte' : 'apuntes'}`, '', '', '', '', '', g.base, g.importe], hijos: [] })
      filas.get(id)!.hijos.push(h)
    }
  }
  if (marcada(v, 'porClave') && lista.length) {
    const m = new Map<string, { texto: string; base: number; importe: number; apuntes: number }>()
    for (const r of lista) {
      const t = r.tipoId ? tipos.get(r.tipoId) : undefined
      const clave = t?.clave ? `Clave ${t.clave}${t.subclave ? `.${t.subclave}` : ''}` : 'Sin clave'
      const k = `${r.modelo}|${clave}`
      const g = m.get(k) ?? { texto: `${r.modelo === '115' ? '180' : r.modelo === '111' ? '190' : r.modelo} · ${clave}${t ? ` · ${t.nombre}` : ' (apuntada sin tipo de retención)'}`, base: 0, importe: 0, apuntes: 0 }
      g.base += c(r.base); g.importe += c(r.importe); g.apuntes++
      m.set(k, g)
    }
    const id = 'res:clave'
    filas.set(id, { id, padre: null, nivel: 0, clase: 'resumen', junta: 6, celdas: ['Totales por clave del 190 (y del 180)', '', '', '', '', '', null, null], hijos: [] })
    raiz.push(id)
    for (const [k, g] of [...m.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const h = `${id}:${k}`
      filas.set(h, { id: h, padre: id, nivel: 1, clase: 'resumen', junta: 6, celdas: [`${g.texto} · ${g.apuntes} ${g.apuntes === 1 ? 'apunte' : 'apuntes'}`, '', '', '', '', '', g.base / 100, g.importe / 100], hijos: [] })
      filas.get(id)!.hijos.push(h)
    }
  }
  const s = suma(lista)
  const filtrado = lista.length !== rs.length
  return {
    ...conTodas(filas, raiz, columnas, [null, null, null, null, null, null, s.base, s.ret], {
      anchos: [9, 7, 10, 10, 30, 14, 10, 10],
      hoja: { anchos: [24, 16, 26, 24, 80, 39, 30, 30], apaisada: true, sumar: [6, 7], soloHojas: false },
      avisos: filtrado ? [`Con filtros: ${lista.length} de ${rs.length} ${rs.length === 1 ? 'apunte' : 'apuntes'} con retención.`] : [],
    }),
    cuantas,
  }
}

// ── Suplidos ──────────────────────────────────────────────────────────────

export type ApSuplido = ApunteMayor & { concepto: string; serie?: number; numero?: number | null; documento?: string | null }

/**
 * El Libro registro de suplidos. Columnas: Fecha, Asiento, Documento, Concepto, Debe, Haber, Saldo. Agrupado por
 * subcuenta (como siempre): cada cuenta de suplidos con su saldo inicial, sus movimientos y su saldo (el extracto de
 * siempre). Sin agrupar: los movimientos juntos, con la cuenta en el concepto y sin saldo. Filtros de ERP10: Tipo de
 * movimientos (expedidas, recibidas: por el libro de IVA del asiento), Subcuenta, Serie; Ordenación.
 */
export function arbolSuplidos(cuentas: readonly { code: string; name: string }[], ms: readonly ApSuplido[], libroDe: ReadonlyMap<string, 'expedidas' | 'recibidas'>,
  desde: string, hasta: string, v: ValoresOpciones): Arbol {
  const mov = texto(v, 'tipoMovimientos')
  const sub = texto(v, 'subcuenta').trim()
  const serie = texto(v, 'serie').trim()
  const orden = texto(v, 'ordenacion')
  // Lo de antes de «desde» entra entero (es el saldo inicial); lo del periodo, solo lo que pasa los filtros (como el mayor).
  const vale = (m: ApSuplido) => m.fecha < desde || ((mov !== 'expedidas' && mov !== 'recibidas' || libroDe.get(m.entryId) === mov) && (!serie || String(m.serie ?? '') === serie))
  const cmp = (a: ApSuplido, b: ApSuplido) => (orden === 'documento' ? (a.serie ?? 0) - (b.serie ?? 0) || (a.documento ?? '').localeCompare(b.documento ?? '', 'es', { numeric: true }) || (a.numero ?? 0) - (b.numero ?? 0) : 0) || a.fecha.localeCompare(b.fecha)
  const columnas = [col('Fecha', false), col('Asiento', false), col('Documento', false), col('Concepto', false), col('Debe', true), col('Haber', true), col('Saldo', true)]
  const filas = new Map<string, Fila>()
  const raiz: string[] = []
  let td = 0, th = 0, n = 0
  const celdas = (m: ApSuplido & { saldo?: number }, conCuenta: boolean): Celda[] =>
    [ddmmaaaa(m.fecha), asiento(m), m.documento ?? '', conCuenta ? `${m.cuenta} · ${m.concepto}` : m.concepto, m.debe || null, m.haber || null, m.saldo ?? null]
  const deLasCuentas = cuentas.filter((x) => !sub || x.code.startsWith(sub))
  if (marcada(v, 'agrupar')) {
    for (const cu of deLasCuentas) {
      const x = extracto(ms.filter((m) => m.cuenta === cu.code && vale(m)), { desde, hasta })
      const id = `c:${cu.code}`
      const hijos: string[] = []
      if (c(x.inicial) !== 0) { const h = `${id}:ini`; filas.set(h, { id: h, padre: id, nivel: 1, clase: 'inicial', celdas: [ddmmaaaa(desde), '', '', 'Saldo inicial', null, null, x.inicial], hijos: [] }); hijos.push(h) }
      const ordenadas = orden === 'documento' ? [...x.filas].sort(cmp) : x.filas
      ordenadas.forEach((m, i) => { const h = `${id}:${i}`; filas.set(h, { id: h, padre: id, nivel: 1, clase: 'movimiento', celdas: celdas(m, false), hijos: [], entryId: m.entryId, cuenta: cu.code }); hijos.push(h) })
      filas.set(id, { id, padre: null, nivel: 0, clase: 'cuenta', junta: 4, cuenta: cu.code, hijos,
        celdas: [`${cu.code} · ${cu.name} · ${x.filas.length} ${x.filas.length === 1 ? 'movimiento' : 'movimientos'}`, '', '', '', x.debe, x.haber, x.final] })
      raiz.push(id)
      td += c(x.debe); th += c(x.haber); n += x.filas.length
    }
  } else {
    const todos = deLasCuentas.flatMap((cu) => ms.filter((m) => m.cuenta === cu.code && m.fecha >= desde && m.fecha <= hasta && vale(m))).sort(cmp)
    todos.forEach((m, i) => { const id = `m:${i}`; filas.set(id, { id, padre: null, nivel: 0, clase: 'movimiento', celdas: celdas(m, true), hijos: [], entryId: m.entryId, cuenta: m.cuenta }); raiz.push(id); td += c(m.debe); th += c(m.haber) })
    n = todos.length
  }
  const avisos = !cuentas.length ? ['No hay cuentas de suplidos: se marcan en la ficha del tercero (su cuenta de «suplidos») o en el plan contable.'] : []
  return {
    ...conTodas(filas, raiz, columnas, [null, null, null, null, td / 100, th / 100, marcada(v, 'agrupar') ? raiz.reduce((a, id) => a + c((filas.get(id)!.celdas[6] as number) ?? 0), 0) / 100 : null], {
      anchos: [13, 8, 11, 35, 11, 11, 11],
      hoja: { anchos: [24, 16, 26, 111, 30, 30, 32], apaisada: true, sumar: [4, 5], soloHojas: false },
      avisos,
    }),
    cuantas: n,
  }
}
