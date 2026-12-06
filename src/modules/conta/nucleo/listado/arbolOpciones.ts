// src/modules/conta/nucleo/listado/arbolOpciones.ts
//
// E4 (06/12) · Los listados con las opciones de su ventana de ERP10 (opciones.ts) y las comparativas que pidió Julio,
// como árbol del molde (arbol.ts). LAS CIFRAS SON LAS DE HOY (regla 31): se calculan con las mismas funciones
// (sumasYSaldos, calcularEstado, extracto, resumir); aquí solo se escoge qué filas y columnas salen y se ponen al lado
// las de otros periodos. Con las opciones de siempre, cada árbol es EXACTAMENTE el de antes (lo prueba
// tests/unit/modules/conta/e4/opciones.test.ts): Sumas y saldos llama a arbolSumas tal cual.

import type { ApunteMayor, MesResumido } from '@/modules/conta/lib/extractos'
import { sumasYSaldos, type Nivel, type OpcionesSumas, type SaldoPartido, type FilaSumas } from '@/modules/conta/lib/sumasSaldos'
import type { LineaCalculada, ResultadoEstado } from '@/modules/conta/lib/cuentasAnuales'
import type { AnotacionLibro } from '@/modules/conta/lib/libroRegistro'
import {
  arbolDiario, arbolIva, arbolMayor, arbolSumas, deudorAcreedor, mirarSaldo, nombreMes,
  type ApunteIva, type Arbol, type Celda, type Columna, type Fila,
} from './arbol'
import { diferenciaDe, marcada, texto, type ColumnaPeriodo, type ValoresOpciones } from './opciones'

const c = (n: number) => Math.round(n * 100)
const ddmm = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const col = (titulo: string, cifra: boolean): Columna => ({ titulo, cifra })

// ── Sumas y saldos ────────────────────────────────────────────────────────

/** Los niveles pedidos: los de agrupación marcados por encima del nivel del listado, y el del listado. */
export function nivelesDe(v: ValoresOpciones): Nivel[] {
  const orden: Nivel[] = ['grupo', 'subgrupo', 'cuenta', 'subcuenta']
  const hasta = orden.indexOf((texto(v, 'nivel') || 'subcuenta') as Nivel)
  const r = orden.slice(0, hasta).filter((n) => marcada(v, n))
  return [...r, orden[hasta]]
}

/** Las opciones de sumasYSaldos con lo marcado (sin «Datos periodo» ni «Acumulado»: eso decide quien llama). */
export function opcionesSumas(v: ValoresOpciones, rango: { desde: string; hasta: string }, soloPeriodo: boolean): OpcionesSumas {
  return {
    saldosACero: marcada(v, 'saldosACero'), soloPeriodo, saldoInicial: true, apertura: marcada(v, 'apertura'), pyg: marcada(v, 'pyg'), cierre: marcada(v, 'cierre'),
    desdeCuenta: rango.desde || undefined, hastaCuenta: rango.hasta || undefined,
  }
}

/** ¿Son las opciones de siempre (las del listado de antes)? Entonces sale el árbol de antes, tal cual. */
export const sumasDeSiempre = (v: ValoresOpciones): boolean =>
  marcada(v, 'acumulado') && !marcada(v, 'datosPeriodo') && !marcada(v, 'saldoInicial') && nivelesDe(v).join() === 'grupo,subgrupo,subcuenta'
  && marcada(v, 'apertura') && !marcada(v, 'pyg') && !marcada(v, 'cierre') && !marcada(v, 'saldosACero')

const idSumas = (f: { nivel: Nivel; code: string }) => (f.nivel === 'subcuenta' ? `c:${f.code}` : f.nivel === 'grupo' ? `g:${f.code}` : f.nivel === 'subgrupo' ? `s:${f.code}` : `t:${f.code}`)

/**
 * Sumas y saldos con sus opciones (ERP10: Nivel del listado, Niveles de agrupación, Opciones del listado). Columnas:
 * Cuenta, Nombre, [Saldo inicial], [Debe y Haber del periodo], [Debe y Haber acumulados], Saldo deudor, Saldo acreedor.
 * El saldo es el acumulado si «Acumulado ejercicio» está marcado; si no, el del periodo (con el inicial si se ve).
 */
export function arbolSumasCon(saldos: readonly SaldoPartido[], nombres: ReadonlyMap<string, string>, v: ValoresOpciones, rango: { desde: string; hasta: string }): Arbol {
  const conRango = !!(rango.desde || rango.hasta)
  const niveles = nivelesDe(v)
  const acum = marcada(v, 'acumulado') || !marcada(v, 'datosPeriodo')
  const periodo = marcada(v, 'datosPeriodo')
  const inicial = marcada(v, 'saldoInicial')
  if (sumasDeSiempre(v) && niveles.join() === 'grupo,subgrupo,subcuenta') {
    return arbolSumas(sumasYSaldos([...saldos], niveles, opcionesSumas(v, rango, false)), nombres, conRango)
  }
  const filasA = acum ? sumasYSaldos([...saldos], niveles, opcionesSumas(v, rango, false)) : null
  const filasP = periodo || inicial ? sumasYSaldos([...saldos], niveles, { ...opcionesSumas(v, rango, true), saldoInicial: inicial }) : null
  const base = (filasA ?? filasP)!
  const porId = (fs: FilaSumas[] | null) => new Map((fs ?? []).map((f) => [idSumas(f), f]))
  const mA = porId(filasA), mP = porId(filasP)
  // Las filas: las de uno u otro juego (una cuenta puede tener periodo y no acumulado, o al revés).
  const ids = new Map<string, FilaSumas>()
  for (const f of [...base, ...(filasA && filasP ? (filasA === base ? filasP : filasA) : [])]) if (!ids.has(idSumas(f))) ids.set(idSumas(f), f)
  const columnas: Columna[] = [col('Cuenta', false), col('Nombre', false)]
  if (inicial) columnas.push(col('Saldo inicial', true))
  if (periodo) columnas.push(col(acum ? 'Debe periodo' : 'Debe', true), col(acum ? 'Haber periodo' : 'Haber', true))
  if (acum) columnas.push(col('Debe', true), col('Haber', true))
  columnas.push(col('Saldo deudor', true), col('Saldo acreedor', true))
  const hoja = niveles[niveles.length - 1]
  const cifrasDe = (id: string): { ini: number; dp: number; hp: number; da: number; ha: number; saldo: number } => {
    const a = mA.get(id), p = mP.get(id)
    const saldo = acum ? (a?.saldo ?? 0) : (p?.saldo ?? 0)
    return { ini: p?.inicial ?? 0, dp: p?.debe ?? 0, hp: p?.haber ?? 0, da: a?.debe ?? 0, ha: a?.haber ?? 0, saldo }
  }
  const celdas = (x: ReturnType<typeof cifrasDe>, primera: Celda, nombre: Celda, deudor: number | null, acreedor: number | null): Celda[] => {
    const r: Celda[] = [primera, nombre]
    if (inicial) r.push(x.ini)
    if (periodo) r.push(x.dp, x.hp)
    if (acum) r.push(x.da, x.ha)
    r.push(deudor, acreedor)
    return r
  }
  const filas = new Map<string, Fila>()
  const hojasDe = (f: FilaSumas): FilaSumas[] => (f.nivel === hoja ? [f] : f.hijos.map((h) => ids.get(idSumas({ nivel: h.split(':')[0] as Nivel, code: h.split(':')[1] }))).filter((x): x is FilaSumas => !!x).flatMap(hojasDe))
  const construir = (f: FilaSumas, padre: string | null, nivel: number): string => {
    const id = idSumas(f)
    const x = cifrasDe(id)
    if (f.nivel === hoja) {
      const [d, a] = deudorAcreedor(x.saldo)
      const esSub = f.nivel === 'subcuenta'
      filas.set(id, { id, padre, nivel, clase: 'cuenta', celdas: celdas(x, f.code, esSub ? f.name : (nombres.get(f.code) ?? ''), d, a), hijos: [], cuenta: esSub ? f.code : undefined, porLeer: (esSub && columnas.length === 6) || undefined, mirar: esSub ? mirarSaldo(f.code, x.saldo) ?? undefined : undefined })
      return id
    }
    const hs = hojasDe(f)
    const d = hs.reduce((s, h) => s + c(deudorAcreedor(cifrasDe(idSumas(h)).saldo)[0] ?? 0), 0) / 100
    const a = hs.reduce((s, h) => s + c(deudorAcreedor(cifrasDe(idSumas(h)).saldo)[1] ?? 0), 0) / 100
    const nombre = nombres.get(f.code)
    const fila: Fila = { id, padre, nivel, clase: 'grupo', celdas: celdas(x, nombre ? `${f.code} · ${nombre}` : f.code, '', d || null, a || null), junta: 2, hijos: [] }
    filas.set(id, fila)
    fila.hijos = f.hijos.map((h) => ids.get(idSumas({ nivel: h.split(':')[0] as Nivel, code: h.split(':')[1] }))).filter((y): y is FilaSumas => !!y).map((h) => construir(h, id, nivel + 1))
    return id
  }
  const arriba = [...ids.values()].filter((f) => f.nivel === niveles[0]).sort((a, b) => a.code.localeCompare(b.code))
  const raiz = arriba.map((f) => construir(f, null, 0))
  const hojas = [...ids.values()].filter((f) => f.nivel === hoja)
  const suma = (k: keyof ReturnType<typeof cifrasDe>) => hojas.reduce((s, h) => s + c(cifrasDe(idSumas(h))[k]), 0) / 100
  const td = hojas.reduce((s, h) => s + c(deudorAcreedor(cifrasDe(idSumas(h)).saldo)[0] ?? 0), 0) / 100
  const ta = hojas.reduce((s, h) => s + c(deudorAcreedor(cifrasDe(idSumas(h)).saldo)[1] ?? 0), 0) / 100
  const total: Celda[] = [null, null]
  if (inicial) total.push(suma('ini'))
  if (periodo) total.push(suma('dp'), suma('hp'))
  if (acum) total.push(suma('da'), suma('ha'))
  total.push(td, ta)
  const [dd, hh] = acum ? [suma('da'), suma('ha')] : [suma('dp'), suma('hp')]
  const cuadra = c(dd) === c(hh)
  const n = columnas.length
  return {
    raiz, filas, columnas, total, cuantas: hojas.length, cuadra,
    avisos: cuadra || conRango ? [] : [`Debe y haber no cuadran: ${Math.abs(dd - hh).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} de diferencia.`],
    anchos: [14, n > 6 ? 22 : 30, ...Array(n - 2).fill((100 - 14 - (n > 6 ? 22 : 30)) / (n - 2))],
    hoja: { anchos: [20, n > 6 ? 46 : 61, ...Array(n - 2).fill(n > 6 ? 18 : 24)], apaisada: n > 6, sumar: columnas.map((x, i) => (x.titulo.startsWith('Debe') || x.titulo.startsWith('Haber') ? i : -1)).filter((i) => i >= 0), soloHojas: true },
  }
}

// ── Las comparativas (Sumas y saldos, Balance y P. y G.) ─────────────────

/** Una columna de comparar con sus importes por fila (id → importe), o sin ejercicio (no se inventan ceros). */
export interface ColumnaComparada extends ColumnaPeriodo { importes: ReadonlyMap<string, number> | null }

/** Las columnas de cifras de una comparativa: cada periodo; con total (meses, trimestres) o con la diferencia (año, periodo). */
export function columnasComparadas(modo: string, cs: readonly ColumnaComparada[], v: ValoresOpciones, flujo: boolean): Columna[] {
  const r = cs.map((x) => col(x.importes ? x.titulo : `${x.titulo} (sin ejercicio)`, true))
  if ((modo === 'meses' || modo === 'trimestres') && flujo && marcada(v, 'conTotal')) r.push(col('Total', true))
  if ((modo === 'anio' || modo === 'periodo') && marcada(v, 'diferencia')) r.push(col('Diferencia €', true), col('%', true))
  return r
}

/** Las cifras de una fila en las columnas de la comparativa. */
export function cifrasComparadas(id: string, modo: string, cs: readonly ColumnaComparada[], v: ValoresOpciones, flujo: boolean): Celda[] {
  const r: Celda[] = cs.map((x) => (x.importes ? x.importes.get(id) ?? 0 : null))
  if ((modo === 'meses' || modo === 'trimestres') && flujo && marcada(v, 'conTotal')) r.push(cs.reduce((s, x) => s + c(x.importes?.get(id) ?? 0), 0) / 100)
  if ((modo === 'anio' || modo === 'periodo') && marcada(v, 'diferencia')) {
    if (cs[1]?.importes) { const d = diferenciaDe(cs[0].importes?.get(id) ?? 0, cs[1].importes.get(id) ?? 0); r.push(d.euros, d.pct) } else r.push(null, null)
  }
  return r
}

/** Los saldos de sumas y saldos de un periodo, por fila (Debe − Haber), con las opciones marcadas. */
export function saldosPorFila(saldos: readonly SaldoPartido[], v: ValoresOpciones, rango: { desde: string; hasta: string }): { filas: FilaSumas[]; importes: Map<string, number> } {
  const soloPeriodo = marcada(v, 'datosPeriodo') && !marcada(v, 'acumulado')
  const filas = sumasYSaldos([...saldos], nivelesDe(v), { ...opcionesSumas(v, rango, soloPeriodo), saldoInicial: soloPeriodo ? marcada(v, 'saldoInicial') : true, saldosACero: true })
  return { filas, importes: new Map(filas.map((f) => [idSumas(f), f.saldo])) }
}

/**
 * Sumas y saldos comparado: el saldo de cada fila en cada columna (por meses, trimestres, contra el año o el periodo
 * anterior). Cada columna es el sumas y saldos de su periodo con las mismas opciones; las filas, las de todas.
 */
export function arbolSumasComparado(porColumna: readonly { col: ColumnaPeriodo; saldos: readonly SaldoPartido[] | null }[], nombres: ReadonlyMap<string, string>, v: ValoresOpciones, rango: { desde: string; hasta: string }): Arbol {
  const modo = texto(v, 'comparar')
  const niveles = nivelesDe(v)
  const hoja = niveles[niveles.length - 1]
  const flujo = marcada(v, 'datosPeriodo') && !marcada(v, 'acumulado')
  const todas = new Map<string, FilaSumas>()
  const cs: ColumnaComparada[] = porColumna.map(({ col: k, saldos }) => {
    if (!saldos) return { ...k, importes: null }
    const x = saldosPorFila(saldos, v, rango)
    for (const f of x.filas) if (!todas.has(idSumas(f))) todas.set(idSumas(f), f)
    return { ...k, importes: x.importes }
  })
  // Los hijos, de todas las columnas juntas.
  for (const f of todas.values()) {
    const i = niveles.indexOf(f.nivel)
    const sig = niveles[i + 1]
    f.hijos = sig ? [...todas.values()].filter((y) => y.nivel === sig && y.code.startsWith(f.code)).map((y) => `${sig}:${y.code}`).sort() : []
  }
  const vale = (id: string) => marcada(v, 'saldosACero') || cs.some((x) => x.importes && c(x.importes.get(id) ?? 0) !== 0)
  const columnas: Columna[] = [col('Cuenta', false), col('Nombre', false), ...columnasComparadas(modo, cs, v, flujo)]
  const filas = new Map<string, Fila>()
  const construir = (f: FilaSumas, padre: string | null, nivel: number): string | null => {
    const id = idSumas(f)
    if (f.nivel === hoja) {
      if (!vale(id)) return null
      const esSub = f.nivel === 'subcuenta'
      filas.set(id, { id, padre, nivel, clase: 'cuenta', celdas: [f.code, esSub ? f.name : (nombres.get(f.code) ?? ''), ...cifrasComparadas(id, modo, cs, v, flujo)], hijos: [], cuenta: esSub ? f.code : undefined })
      return id
    }
    const nombre = nombres.get(f.code)
    const fila: Fila = { id, padre, nivel, clase: 'grupo', celdas: [nombre ? `${f.code} · ${nombre}` : f.code, '', ...cifrasComparadas(id, modo, cs, v, flujo)], junta: 2, hijos: [] }
    fila.hijos = f.hijos.map((h) => todas.get(idSumas({ nivel: h.split(':')[0] as Nivel, code: h.split(':')[1] }))).filter((y): y is FilaSumas => !!y).map((h) => construir(h, id, nivel + 1)).filter((y): y is string => !!y)
    if (!fila.hijos.length && !vale(id)) return null
    filas.set(id, fila)
    return id
  }
  const raiz = [...todas.values()].filter((f) => f.nivel === niveles[0]).sort((a, b) => a.code.localeCompare(b.code)).map((f) => construir(f, null, 0)).filter((y): y is string => !!y)
  const hojas = [...filas.values()].filter((f) => f.clase === 'cuenta')
  const total: Celda[] = [null, null, ...columnas.slice(2).map((k, i) => (k.titulo === '%' ? null : hojas.reduce((s, h) => s + c((h.celdas[i + 2] as number | null) ?? 0), 0) / 100))]
  return { raiz, filas, columnas, total, cuantas: hojas.length, cuadra: null, avisos: [], ...anchosComparados(columnas.length) }
}

/** Anchos de pantalla (%) y de hoja (mm) para muchas columnas de cifras. */
function anchosComparados(n: number, primera = n > 8 ? 10 : 13, segunda = n > 8 ? 17 : 24): Pick<Arbol, 'anchos' | 'hoja'> {
  const cifras = n - 2
  // El balance y la PyG llevan la partida en la primera columna, junta con la segunda (casi vacía): en la hoja, a la segunda.
  const hoja0 = segunda <= 4 ? 2 : 22
  const resto = Math.max(0, 100 - primera - segunda)
  const apaisada = n > 6
  const ancho = apaisada ? 269 : 182
  const mmCifra = cifras ? Math.max(14, Math.min(26, (ancho - 70) / cifras)) : 0
  return {
    anchos: [primera, segunda, ...Array(cifras).fill(cifras ? resto / cifras : 0)],
    hoja: { anchos: [hoja0, Math.max(30, ancho - hoja0 - mmCifra * cifras), ...Array(cifras).fill(mmCifra)], apaisada, sumar: [], soloHojas: false, letra: n > 12 ? 6.5 : n > 8 ? 7 : undefined },
  }
}

// ── Balance y P. y G. ─────────────────────────────────────────────────────

/**
 * El balance o la PyG en el molde: cada partida del modelo (calcularEstado, las cifras de Estados) con sus cuentas
 * colgando («Partidas y cuentas»), en una columna o en las de la comparativa. Las partidas «a crear» sin saldo no salen
 * (como en Estados); las de importe 0, solo con «Incluir saldos a 0».
 */
export function arbolEstado(estado: 'balance' | 'pyg', porColumna: readonly { col: ColumnaPeriodo; r: ResultadoEstado | null }[], v: ValoresOpciones): Arbol {
  const modo = texto(v, 'comparar') || 'no'
  const flujo = estado === 'pyg'
  const conCuentas = texto(v, 'vista') !== 'partidas'
  const base = porColumna.find((x) => x.r)?.r ?? null
  const cs: ColumnaComparada[] = porColumna.map(({ col: k, r }) => {
    if (!r) return { ...k, importes: null }
    const m = new Map<string, number>()
    for (const l of r.lineas) { m.set(`l:${l.code}`, l.importe); for (const cu of l.cuentas) m.set(`c:${l.code}:${cu.code}`, (m.get(`c:${l.code}:${cu.code}`) ?? 0) + cu.importe) }
    return { ...k, importes: m }
  })
  const sola = modo === 'no'
  const columnas: Columna[] = [col('Partida', false), col('', false), ...(sola ? [col('Importe', true)] : columnasComparadas(modo, cs, v, flujo))]
  const cifras = (id: string): Celda[] => (sola ? [cs[0].importes?.get(id) ?? 0] : cifrasComparadas(id, modo, cs, v, flujo))
  const filas = new Map<string, Fila>()
  const raiz: string[] = []
  if (!base) return { raiz, filas, columnas, total: columnas.map(() => null), cuantas: 0, cuadra: null, avisos: [], ...anchosComparados(columnas.length, columnas.length > 8 ? 20 : 40, 2) }
  // Las partidas de todas las columnas (una cuenta puede tener saldo en un mes y no en otro).
  const lineas = base.lineas
  const visible = (l: LineaCalculada) => {
    const id = `l:${l.code}`
    const con = cs.some((x) => x.importes && c(x.importes.get(id) ?? 0) !== 0)
    const algunaCuenta = porColumna.some(({ r }) => r?.lineas.find((y) => y.code === l.code)?.cuentas.length)
    if (l.isTotal) return true
    if (l.oculta && !con) return false
    return con || algunaCuenta || marcada(v, 'saldosACero')
  }
  const porCodigo = new Map(lineas.map((l) => [l.code, l]))
  const padreVisible = (l: LineaCalculada): string | null => {
    let p = l.parentCode
    while (p) { const pl = porCodigo.get(p); if (!pl) return null; if (visible(pl)) return `l:${pl.code}`; p = pl.parentCode }
    return null
  }
  for (const l of lineas) {
    if (!visible(l)) continue
    const id = `l:${l.code}`
    const padre = padreVisible(l)
    const nivel = padre ? (filas.get(padre)?.nivel ?? 0) + 1 : 0
    const fila: Fila = { id, padre, nivel, clase: l.isTotal || nivel === 0 ? 'grupo' : 'partida', celdas: [l.text, '', ...cifras(id)], junta: 2, hijos: [] }
    filas.set(id, fila)
    if (padre) filas.get(padre)!.hijos.push(id); else raiz.push(id)
    if (conCuentas) {
      const codigos = new Set<string>()
      for (const { r } of porColumna) for (const cu of r?.lineas.find((y) => y.code === l.code)?.cuentas ?? []) codigos.add(`${cu.code}\u0000${cu.name}`)
      for (const k of [...codigos].sort()) {
        const [code, name] = k.split('\u0000')
        const idc = `c:${l.code}:${code}`
        filas.set(idc, { id: idc, padre: id, nivel: nivel + 1, clase: 'movimiento', celdas: [`${code} ${name}`, '', ...cifras(idc)], junta: 2, hijos: [], cuenta: code })
        fila.hijos.push(idc)
      }
    }
  }
  // El total de abajo: en la PyG, el resultado del ejercicio (la última partida total); en el balance, el total del activo.
  const totalId = estado === 'pyg' ? [...lineas].reverse().find((l) => l.isTotal && visible(l)) : lineas.find((l) => l.code === 'ACT.TOTAL') ?? lineas.find((l) => l.isTotal && l.side === 'activo') ?? null
  const total: Celda[] = [null, null, ...(totalId ? cifras(`l:${totalId.code}`) : columnas.slice(2).map(() => null))]
  return { raiz, filas, columnas, total, cuantas: lineas.filter((l) => visible(l) && !l.isTotal).length, cuadra: null, avisos: [], totalNombre: totalId?.text, ...anchosComparados(columnas.length, columnas.length > 8 ? 20 : 40, 2) }
}

// ── El mayor ──────────────────────────────────────────────────────────────

type ApMayor = ApunteMayor & { concepto: string; serie: number; numero: number | null }

/**
 * El mayor con sus opciones: Serie y Contrapartida (solo esos movimientos: el saldo inicial, el de siempre), Ordenación
 * (por fecha o por asiento), Indicar nº asiento (la columna) e Incluir saldos a 0 (las cuentas que acaban a 0).
 */
export function arbolMayorCon(apuntes: readonly ApMayor[], desde: string, hasta: string, rango: { desde: string; hasta: string }, v: ValoresOpciones, conContrapartida: ReadonlySet<string> | null): Arbol {
  const serie = texto(v, 'serie').trim()
  const filtrado = !!serie || !!conContrapartida
  // Lo de antes de «desde» entra entero (es el saldo inicial); lo del periodo, solo lo que pasa los filtros.
  const vale = (m: ApMayor) => m.fecha < desde || ((!serie || String(m.serie) === serie) && (!conContrapartida || conContrapartida.has(m.entryId)))
  let ms = filtrado ? apuntes.filter(vale) : [...apuntes]
  if (texto(v, 'ordenacion') === 'asiento') ms = [...ms].sort((a, b) => (a.fecha < desde ? 0 : 1) - (b.fecha < desde ? 0 : 1) || a.serie - b.serie || (a.numero ?? 0) - (b.numero ?? 0) || a.fecha.localeCompare(b.fecha))
  const a = arbolMayor(ms, desde, hasta, rango)
  if (!marcada(v, 'saldosACero')) {
    a.raiz = a.raiz.filter((id) => { const f = a.filas.get(id)!; return f.celdas[5] !== 0 || f.celdas[6] !== null })
    a.cuantas = a.raiz.length
    const td = a.raiz.reduce((s, id) => s + c((a.filas.get(id)!.celdas[3] as number) ?? 0), 0) / 100
    const th = a.raiz.reduce((s, id) => s + c((a.filas.get(id)!.celdas[4] as number) ?? 0), 0) / 100
    a.total = [null, null, null, td, th, null, null]
  }
  if (!marcada(v, 'numeroAsiento')) return sinColumna(a, 1)
  return a
}

/** Marca una columna para no enseñarla (Indicar nº asiento, Imprimir nº documento sin marcar): el árbol sigue entero. */
export const sinColumna = (a: Arbol, k: number): Arbol => ({ ...a, ocultas: [...(a.ocultas ?? []), k] })

/** El árbol como se enseña: sin las columnas ocultas (las celdas, las juntas, los anchos y el total). */
export function ocultar(a: Arbol): Arbol {
  const fuera = [...new Set(a.ocultas ?? [])].sort((x, y) => y - x)
  if (!fuera.length) return a
  let x = a
  for (const k of fuera) {
    const quitar = <T,>(xs: readonly T[]) => xs.filter((_, i) => i !== k)
    const filas = new Map<string, Fila>()
    for (const [id, f] of x.filas) filas.set(id, { ...f, celdas: quitar(f.celdas), junta: f.junta && f.junta > k ? f.junta - 1 : f.junta })
    x = { ...x, filas, columnas: quitar(x.columnas), total: quitar(x.total), anchos: x.anchos ? quitar(x.anchos) : undefined }
  }
  return { ...x, ocultas: [] }
}

// ── Los diarios ───────────────────────────────────────────────────────────

/** El diario resumido con sus opciones: Nivel de agrupación (subcuenta, cuenta mayor o subgrupo) y Serie. */
export function arbolDiarioCon(apuntes: readonly (ApunteMayor & { concepto: string; serie?: number })[], v: ValoresOpciones, resumir: (ms: ApunteMayor[], nivel: number | null) => MesResumido[]): Arbol {
  const serie = texto(v, 'serie').trim()
  const ms = serie ? apuntes.filter((m) => String(m.serie) === serie) : [...apuntes]
  const ag = texto(v, 'agrupacion')
  const nivel = ag === '3' || ag === '2' ? Number(ag) : null
  if (!nivel) return arbolDiario(resumir(ms, null), ms)
  // Agrupado: las filas de cada mes son la cuenta mayor (o el subgrupo); sus movimientos, los de sus subcuentas.
  const a = arbolDiario(resumir(ms, nivel), ms.map((m) => ({ ...m, cuenta: m.cuenta.slice(0, nivel) })))
  return a
}

type ApDiario = ApunteMayor & { concepto: string; serie: number; numero: number | null; documento?: string | null }

/**
 * E4 · El diario detallado (ERP10, «Diario detallado»): asiento › sus apuntes, con la fecha, el asiento, la cuenta, el
 * concepto, el documento, el Debe y el Haber. Acotación por fecha o por asiento (del … al …), ordenación por fecha o
 * por asiento, Serie, Imprimir nº documento y Totalizar apuntes. Cada asiento cuadra (si no, «Mira esto.»).
 */
export function arbolDetallado(apuntes: readonly ApDiario[], v: ValoresOpciones): Arbol {
  const serie = texto(v, 'serie').trim()
  const porAsiento = texto(v, 'acotacion') === 'asiento'
  const dNum = Number(texto(v, 'asientoDesde')) || null
  const hNum = Number(texto(v, 'asientoHasta')) || null
  const vale = (m: ApDiario) => (!serie || String(m.serie) === serie) && (!porAsiento || ((dNum === null || (m.numero ?? 0) >= dNum) && (hNum === null || (m.numero ?? 0) <= hNum)))
  const grupos = new Map<string, ApDiario[]>()
  for (const m of apuntes) { if (!vale(m)) continue; const l = grupos.get(m.entryId) ?? []; l.push(m); grupos.set(m.entryId, l) }
  const orden = [...grupos.entries()].sort(([, a], [, b]) => (texto(v, 'ordenacion') === 'asiento'
    ? a[0].serie - b[0].serie || (a[0].numero ?? 0) - (b[0].numero ?? 0) || a[0].fecha.localeCompare(b[0].fecha)
    : a[0].fecha.localeCompare(b[0].fecha) || a[0].serie - b[0].serie || (a[0].numero ?? 0) - (b[0].numero ?? 0)))
  const columnas: Columna[] = [col('Fecha', false), col('Asiento', false), col('Cuenta', false), col('Concepto', false), col('Documento', false), col('Debe', true), col('Haber', true)]
  const filas = new Map<string, Fila>()
  const raiz: string[] = []
  let td = 0, th = 0
  for (const [entryId, ms] of orden) {
    const p = ms[0]
    const id = `a:${entryId}`
    const d = ms.reduce((s, m) => s + c(m.debe), 0), h = ms.reduce((s, m) => s + c(m.haber), 0)
    const numero = p.numero === null || p.numero === undefined ? '' : `${p.serie}/${p.numero}`
    const fila: Fila = {
      id, padre: null, nivel: 0, clase: 'mes', entryId, hijos: [],
      celdas: [ddmm(p.fecha), numero, `${ms.length} ${ms.length === 1 ? 'apunte' : 'apuntes'}`, p.concepto, p.documento ?? '', d / 100, h / 100],
      mirar: d === h ? undefined : `Este asiento no cuadra: ${Math.abs(d - h) / 100} de diferencia entre Debe y Haber.`,
    }
    filas.set(id, fila)
    raiz.push(id)
    ms.forEach((m, i) => {
      const idm = `${id}:${i}`
      filas.set(idm, { id: idm, padre: id, nivel: 1, clase: 'movimiento', hijos: [], cuenta: m.cuenta, entryId, celdas: [ddmm(m.fecha), numero, `${m.cuenta} ${m.nombreCuenta}`, m.concepto, m.documento ?? '', m.debe || null, m.haber || null] })
      fila.hijos.push(idm)
    })
    td += d; th += h
  }
  const a: Arbol = {
    raiz, filas, columnas, total: [null, null, null, null, null, td / 100, th / 100], cuantas: raiz.length, cuadra: td === th,
    avisos: td === th ? [] : [`Debe y haber no cuadran: ${Math.abs(td - th) / 100} de diferencia.`],
    anchos: [11, 6, 24, 27, 10, 11, 11],
    hoja: { anchos: [16, 18, 62, 84, 25, 32, 32], apaisada: true, sumar: [5, 6], soloHojas: false, totalizar: marcada(v, 'totalizar') },
  }
  return marcada(v, 'numeroDocumento') ? a : sinColumna(a, 4)
}

// ── El libro de I.V.A. ────────────────────────────────────────────────────

const trimestre = (f: string) => `${Math.floor((Number(f.slice(5, 7)) - 1) / 3) + 1}T ${f.slice(0, 4)}`

/**
 * El libro de I.V.A. con sus opciones (ERP10, «Libro de I.V.A.»): Ordenación (fecha, número, NIF), Modificación de
 * bases y cuotas (solo rectificativas), Serie, N.I.F., Actividad, Imprimir nº documento, Renumerar documentos (un Nº de
 * orden delante), Totales por trimestre (los grupos, por trimestre y no por mes), Imprimir sólo resumen y No imprimir
 * resumen (el resumen por tipo de I.V.A., al final). El cuadre con el diario es el de siempre (todo el libro).
 */
/**
 * E4c · Las facturas que pasan los filtros del listado (Modificación de bases y cuotas, Serie, N.I.F., Actividad y, desde
 * el E4c, Subcuenta: las de los asientos que tocan esa cuenta). Las mismas que salen en el listado y en el ZIP.
 */
export function filtrarIva(anotaciones: readonly AnotacionLibro[], v: ValoresOpciones, conSubcuenta: ReadonlySet<string> | null = null): AnotacionLibro[] {
  const serie = texto(v, 'serieFactura').trim().toLowerCase()
  const nif = texto(v, 'nif').trim().toUpperCase().replace(/[\s.-]/g, '')
  const actividad = texto(v, 'actividadIva').trim()
  const vale = (a: AnotacionLibro) => (!marcada(v, 'modificacion') || a.invoiceType.startsWith('R') || !!a.correctsRef)
    && (!serie || (a.series ?? '').toLowerCase() === serie) && (!nif || (a.counterpartTaxId ?? '').toUpperCase().replace(/[\s.-]/g, '') === nif)
    && (!actividad || a.activityCode === actividad) && (!conSubcuenta || conSubcuenta.has(a.entryId))
  return anotaciones.filter(vale)
}

/**
 * El libro de I.V.A. con sus opciones. E4c · `conSubcuenta`: los asientos que tocan la Subcuenta pedida (null: sin ese
 * filtro). `documentos`: con «Gestión documental» marcada, qué asientos tienen su documento guardado en Sumied (una
 * columna «Documento» al final: Sí / No).
 */
export function arbolIvaCon(anotaciones: readonly AnotacionLibro[], libro: 'issued' | 'received', diario: number | null, apuntes: readonly ApunteIva[] | undefined, v: ValoresOpciones,
  conSubcuenta: ReadonlySet<string> | null = null, documentos: ReadonlySet<string> | null = null): Arbol {
  const a = arbolIvaSinDocumentos(anotaciones, libro, diario, apuntes, v, conSubcuenta)
  if (!marcada(v, 'gestionDocumental') || !documentos) return a
  const filas = new Map<string, Fila>()
  for (const [id, f] of a.filas) filas.set(id, { ...f, celdas: [...f.celdas, f.clase === 'factura' && f.entryId ? (documentos.has(f.entryId) ? 'Sí' : 'No') : ''] })
  const anchos = a.anchos ?? [11, 15, 12, 20, 11, 6, 12, 13]
  const mm = a.hoja?.anchos ?? [22, 34, 26, 85, 28, 14, 28, 32]
  return {
    ...a, filas, columnas: [...a.columnas, col('Documento', false)], total: [...a.total, null],
    // El sitio de la columna nueva sale del nombre (la columna más ancha).
    anchos: anchos.map((x, i) => (i === anchos.indexOf(Math.max(...anchos)) ? x - 7 : x)).concat(7),
    hoja: { ...(a.hoja ?? { apaisada: true, sumar: [4, 6, 7], soloHojas: false }), anchos: mm.map((x, i) => (i === mm.indexOf(Math.max(...mm)) ? x - 18 : x)).concat(18) },
  }
}

function arbolIvaSinDocumentos(anotaciones: readonly AnotacionLibro[], libro: 'issued' | 'received', diario: number | null, apuntes: readonly ApunteIva[] | undefined, v: ValoresOpciones, conSubcuenta: ReadonlySet<string> | null): Arbol {
  const filtrado = filtrarIva(anotaciones, v, conSubcuenta)
  const base = arbolIva(filtrado, libro, filtrado.length === anotaciones.length ? diario : null, apuntes)
  let a: Arbol = filtrado.length === anotaciones.length ? base : { ...base, avisos: [...base.avisos, 'Con filtros: el libro no se compara con el diario (solo cuadra el libro entero).'] }
  // Ordenación y trimestres: se rehacen los grupos con las mismas facturas.
  const orden = texto(v, 'ordenacion')
  if (orden === 'numero' || orden === 'nif' || marcada(v, 'porTrimestre')) {
    const filas = new Map(a.filas)
    const facturas = [...a.filas.values()].filter((f) => f.clase === 'factura')
    const grupo = (f: Fila) => {
      const an = filtrado.find((x) => `f:${x.id}` === f.id)!
      return marcada(v, 'porTrimestre') ? trimestre(an.issueDate) : nombreMes(an.issueDate.slice(0, 7))
    }
    for (const id of a.raiz) filas.delete(id)
    const raiz: string[] = []
    const cmp = (x: Fila, y: Fila) => (orden === 'numero' ? String(x.celdas[1]).localeCompare(String(y.celdas[1]), 'es', { numeric: true }) : orden === 'nif' ? String(x.celdas[2]).localeCompare(String(y.celdas[2])) : 0)
    const porGrupo = new Map<string, Fila[]>()
    for (const f of facturas) { const g = grupo(f); porGrupo.set(g, [...(porGrupo.get(g) ?? []), f]) }
    for (const [g, fs] of porGrupo) {
      const id = `g:${g}`
      const hijas = [...fs].sort(cmp)
      const sum = (k: number) => hijas.reduce((s, h) => s + c((h.celdas[k] as number) ?? 0), 0) / 100
      filas.set(id, { id, padre: null, nivel: 0, clase: 'mes', junta: 4, hijos: hijas.map((h) => h.id), celdas: [`${g} · ${hijas.length} ${hijas.length === 1 ? 'factura' : 'facturas'}`, '', '', '', sum(4), null, sum(6), sum(7)] })
      for (const h of hijas) filas.set(h.id, { ...h, padre: id })
      raiz.push(id)
    }
    a = { ...a, filas, raiz }
  }
  if (marcada(v, 'renumerar')) {
    let n = 0
    const filas = new Map<string, Fila>()
    for (const id of a.raiz) {
      const g = a.filas.get(id)!
      filas.set(id, { ...g, celdas: ['', ...g.celdas], junta: (g.junta ?? 1) + 1 })
      for (const h of g.hijos) { const f = a.filas.get(h)!; filas.set(h, { ...f, celdas: [String(++n), ...f.celdas] }) }
    }
    a = { ...a, filas, columnas: [col('Nº', false), ...a.columnas], total: [null, ...a.total], anchos: [5, ...(a.anchos ?? [11, 15, 12, 20, 11, 6, 12, 13]).map((x, i) => (i === 3 ? x - 5 : x))], hoja: { anchos: [10, 20, 32, 26, 77, 28, 14, 28, 32], apaisada: true, sumar: [5, 7, 8], soloHojas: false } }
  }
  if (!marcada(v, 'numeroDocumento')) a = sinColumna(a, marcada(v, 'renumerar') ? 2 : 1)
  // El resumen por tipo de I.V.A. (la base, la cuota y el total de cada tipo), al final; o solo él.
  if (marcada(v, 'sinResumen')) return a
  const vivas = filtrado.filter((x) => !x.voidedAt)
  const porTipo = new Map<string, { base: number; cuota: number; total: number; n: number; tipo: number | null }>()
  for (const x of vivas) { const k = x.taxRate === null ? 'sin' : String(x.taxRate); const t = porTipo.get(k) ?? { base: 0, cuota: 0, total: 0, n: 0, tipo: x.taxRate }; t.base += c(x.taxBase); t.cuota += c(x.taxAmount); t.total += c(x.total ?? 0); t.n++; porTipo.set(k, t) }
  if (!porTipo.size) return a
  const pre: Celda[] = marcada(v, 'renumerar') ? [''] : []
  const filas = new Map(a.filas)
  const idr = 'r:resumen'
  const tipos = [...porTipo.entries()].sort((x, y) => (x[1].tipo ?? -1) - (y[1].tipo ?? -1))
  const resumen: Fila = { id: idr, padre: null, nivel: 0, clase: 'resumen', junta: 4 + pre.length, hijos: [], celdas: [...pre, 'Resumen por tipo de I.V.A.', '', '', '', null, null, null, null] }
  filas.set(idr, resumen)
  for (const [k, t] of tipos) {
    const id = `r:${k}`
    filas.set(id, { id, padre: idr, nivel: 1, clase: 'resumen', junta: 4 + pre.length, hijos: [], celdas: [...pre, `${k === 'sin' ? 'Sin tipo' : `Al ${Number(k).toLocaleString('es-ES')} %`} · ${t.n} ${t.n === 1 ? 'factura' : 'facturas'}`, '', '', '', t.base / 100, t.tipo, t.cuota / 100, t.total / 100] })
    resumen.hijos.push(id)
  }
  return { ...a, filas, raiz: marcada(v, 'soloResumen') ? [idr] : [...a.raiz, idr] }
}
