// src/modules/conta/grupos/informeGrupo.ts
//
// GRE1 · Las cuentas del informe de un grupo de empresas, sin React: una columna por empresa, «Entre ellas» y «Grupo».
//   · Cada columna se calcula con calcularEstado, el mapeo de la empresa y sus saldos: lo mismo que su Balance y sus Pérdidas y ganancias.
//   · «Entre ellas» es lo que cambia cada línea al quitar lo que una empresa tiene apuntado con otra de las que salen en el informe. Lo que
//     tiene con una del grupo que no sale (un autónomo, una sin permiso) no se quita: su otra mitad no está en la suma.
//   · Lo que no casa (una ha facturado y la otra no lo tiene) no se corrige ni se esconde: se dice, con las dos cifras.

import {
  calcularEstado, centimos, cuadreBalance, mapeoEfectivo, type Estado, type FilaMapeo, type LineaModelo, type Modelo, type ResultadoEstado, type SaldoCuenta,
} from '@/modules/conta/lib/cuentasAnuales'
import type { SaldoPartido } from '@/modules/conta/lib/sumasSaldos'
import { aSaldoCuenta } from '@/modules/conta/lib/saldoDelEstado'

export type Vista = 'resultados' | 'balance' | 'banco' | 'iva'
export interface FilaMapeoEmpresa extends FilaMapeo { model: Modelo; statement: Estado }
export interface EmpresaConSaldos {
  id: string
  nombre: string
  modelo: Modelo
  ejercicio: { inicio: string; fin: string } | null
  saldos: SaldoPartido[]
  /** Lo que tiene apuntado con otra empresa del grupo (`con`), cuenta a cuenta. */
  entre: (SaldoPartido & { con: string })[]
  /** Facturas con una del grupo y con otro tercero en el mismo asiento: no se reparten a ojo. */
  mezclados: number
  mapeo: FilaMapeoEmpresa[]
}
export interface FilaGrupo { id: string; texto: string; total: boolean; nivel: number; empresas: number[]; entre: number | null; grupo: number }
export interface TablaGrupo { titulo: string; filas: FilaGrupo[] }

const claveNif = (nif: string | null): string => (nif ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase()
/** NIF1 · Las del grupo, arriba, y las demás que se pueden meter. Otra ficha con el NIF de una que ya está es la misma empresa: no se ofrece. */
export function paraElegir<T extends { id: string; nif: string | null }>(delGrupo: readonly T[], elegibles: readonly T[]): T[] {
  const ids = new Set(delGrupo.map((e) => e.id))
  const nifs = new Set(delGrupo.map((e) => claveNif(e.nif)).filter(Boolean))
  return [...delGrupo, ...elegibles.filter((e) => !ids.has(e.id) && !nifs.has(claveNif(e.nif)))]
}

/** El modelo con el que se comparan: el de todas si coinciden; si no, el abreviado. */
export const modeloComun = (empresas: readonly Pick<EmpresaConSaldos, 'modelo'>[]): Modelo =>
  empresas.length > 0 && empresas.every((e) => e.modelo === empresas[0].modelo) ? empresas[0].modelo : 'abreviado'

/** «Norte Inventada, S.L.» → «Norte Inventada»: el título de su columna. */
export const nombreCorto = (n: string): string => n.replace(/[\s,]+(S\.?\s?L\.?(\s?U\.?)?|S\.?\s?A\.?(\s?U\.?)?|S\.?\s?C\.?|C\.?\s?B\.?|S\.?\s?L\.?\s?P\.?)$/i, '').trim() || n

/** De céntimos a euros; el cero, sin signo («-0,00 €» no existe). */
const e2 = (c: number) => c / 100 || 0
/** El texto del modelo sin su fórmula: «A) RESULTADO DE EXPLOTACIÓN (1 + 2 + 3)» → «A) RESULTADO DE EXPLOTACIÓN». */
const sinFormula = (t: string) => t.replace(/\s*\([^()]*\+[^()]*\)\.?$/, '')
const suma = (xs: readonly number[]) => e2(xs.reduce((a, x) => a + centimos(x), 0))

/** Lo de `entre` que se puede quitar: con una empresa que también sale en el informe. */
const conLasQueSalen = (e: EmpresaConSaldos, salen: ReadonlySet<string>) => e.entre.filter((x) => salen.has(x.con))

/** Los saldos de la empresa sin lo que tiene con las demás. */
function sinEntre(e: EmpresaConSaldos, salen: ReadonlySet<string>, para: 'balance' | 'pyg'): SaldoCuenta[] {
  const quitar = new Map<string, { debe: number; haber: number }>()
  for (const x of conLasQueSalen(e, salen)) {
    const s = aSaldoCuenta(x, para); const q = quitar.get(x.code) ?? { debe: 0, haber: 0 }
    quitar.set(x.code, { debe: q.debe + s.debe, haber: q.haber + s.haber })
  }
  return e.saldos.map((x) => { const s = aSaldoCuenta(x, para); const q = quitar.get(x.code); return q ? { ...s, debe: s.debe - q.debe, haber: s.haber - q.haber } : s })
}

export interface EstadoGrupo {
  tablas: TablaGrupo[]
  /** El estado de cada empresa, tal como sale en su pantalla. */
  deCadaUna: ResultadoEstado[]
  /** Cuentas con saldo que no tienen línea en el modelo, por empresa. */
  sinSitio: { empresa: string; cuentas: string[] }[]
  /** Balance: activo menos patrimonio neto y pasivo. */
  descuadres: { empresa: string; diferencia: number }[]
  descuadreGrupo: number
}

export function estadoDelGrupo(estado: 'balance' | 'pyg', modelo: Modelo, lineas: LineaModelo[], serie: FilaMapeo[], empresas: readonly EmpresaConSaldos[]): EstadoGrupo {
  const salen = new Set(empresas.map((e) => e.id))
  const calc = empresas.map((e) => {
    const mapeo = mapeoEfectivo(serie, e.mapeo.filter((m) => m.model === modelo && m.statement === estado))
    return { suya: calcularEstado(estado, lineas, mapeo, e.saldos.map((s) => aSaldoCuenta(s, estado))), sin: calcularEstado(estado, lineas, mapeo, sinEntre(e, salen, estado)) }
  })
  const importe = (r: ResultadoEstado, code: string) => r.lineas.find((l) => l.code === code)?.importe ?? 0
  const filas = [...lineas].sort((a, b) => a.sortOrder - b.sortOrder).filter((l) => l.isTotal || l.level <= 2).map((l) => {
    const suyas = calc.map((c) => importe(c.suya, l.code))
    const entre = suma(calc.map((c, i) => e2(centimos(importe(c.sin, l.code)) - centimos(suyas[i]))))
    return { linea: l, fila: { id: l.code, texto: sinFormula(l.text), total: l.isTotal, nivel: l.level, empresas: suyas, entre, grupo: suma([...suyas, entre]) } }
  })
    // Un informe junto no enseña las partidas del modelo que nadie usa; un total sale siempre.
    .filter(({ linea, fila }) => linea.isTotal || fila.empresas.some((x) => x !== 0) || fila.entre !== 0)
  const lado = (s: 'activo' | 'pn_pasivo') => filas.filter((f) => f.linea.side === s).map((f) => f.fila)
  const cuadres = calc.map((c) => cuadreBalance(c.suya).diferencia)
  return {
    tablas: estado === 'balance' ? [{ titulo: 'Activo', filas: lado('activo') }, { titulo: 'Patrimonio neto y pasivo', filas: lado('pn_pasivo') }] : [{ titulo: 'Pérdidas y ganancias', filas: filas.map((f) => f.fila) }],
    deCadaUna: calc.map((c) => c.suya),
    sinSitio: calc.flatMap((c, i) => (c.suya.sinSitio.length ? [{ empresa: empresas[i].nombre, cuentas: c.suya.sinSitio.map((s) => s.code) }] : [])),
    descuadres: estado === 'balance' ? cuadres.flatMap((d, i) => (d !== 0 ? [{ empresa: empresas[i].nombre, diferencia: d }] : [])) : [],
    descuadreGrupo: estado === 'balance' ? suma(calc.map((c) => cuadreBalance(c.sin).diferencia)) : 0,
  }
}

const saldoDe = (filas: readonly SaldoPartido[], re: RegExp): number =>
  suma(filas.filter((s) => re.test(s.code)).map((s) => { const x = aSaldoCuenta(s, 'balance'); return e2(centimos(x.debe) - centimos(x.haber)) }))

/** Banco, cobros y pagos: lo que hay en bancos y caja, lo que deben los clientes y lo que se debe a proveedores y acreedores. */
export function bancoDelGrupo(empresas: readonly EmpresaConSaldos[]): TablaGrupo {
  const salen = new Set(empresas.map((e) => e.id))
  const fila = (id: string, texto: string, re: RegExp): FilaGrupo => {
    const suyas = empresas.map((e) => saldoDe(e.saldos, re))
    const entre = suma(empresas.map((e) => -saldoDe(conLasQueSalen(e, salen), re)))
    return { id, texto, total: false, nivel: 1, empresas: suyas, entre, grupo: suma([...suyas, entre]) }
  }
  const filas = [fila('banco', 'En bancos y caja', /^57/), fila('cobrar', 'Pendiente de cobrar', /^4[34]/), fila('pagar', 'Pendiente de pagar', /^4[01]/)]
  const total: FilaGrupo = {
    id: 'quedaria', texto: 'Quedaría', total: true, nivel: 1, empresas: empresas.map((_, i) => suma(filas.map((f) => f.empresas[i]))),
    entre: suma(filas.map((f) => f.entre ?? 0)), grupo: suma(filas.map((f) => f.grupo)),
  }
  return { titulo: 'Banco, cobros y pagos', filas: [...filas, total] }
}

export interface IvaEmpresa { estado: 'presentado' | 'en_parte' | 'libros' | 'simplificado' | 'sin_permiso'; repercutido: number; soportado: number }

/** El I.V.A.: sin «Entre ellas», porque cada una presenta su 303. Solo las que tienen cifra. */
export function ivaDelGrupo(datos: readonly IvaEmpresa[]): TablaGrupo {
  const fila = (id: string, texto: string, total: boolean, f: (x: IvaEmpresa) => number): FilaGrupo => {
    const empresas = datos.map(f)
    return { id, texto, total, nivel: 1, empresas, entre: null, grupo: suma(empresas) }
  }
  return { titulo: 'I.V.A.', filas: [
    fila('repercutido', 'I.V.A. repercutido', false, (x) => x.repercutido), fila('soportado', 'I.V.A. soportado que se deduce', false, (x) => e2(-centimos(x.soportado))),
    fila('resultado', 'A ingresar, o a compensar si es negativo', true, (x) => e2(centimos(x.repercutido) - centimos(x.soportado))),
  ] }
}

export interface NoCasa { que: 'facturas' | 'deuda'; de: string; con: string; una: number; otra: number }

/** De cada pareja, en los dos sentidos: lo que una ha vendido a la otra y lo que esta tiene de gasto; lo que una le reclama y lo que la otra dice deber. */
export function loQueNoCasa(empresas: readonly EmpresaConSaldos[]): NoCasa[] {
  const r: NoCasa[] = []
  for (const a of empresas) for (const b of empresas) {
    if (a.id === b.id) continue
    const deA = a.entre.filter((x) => x.con === b.id); const deB = b.entre.filter((x) => x.con === a.id)
    const pyg = (filas: readonly SaldoPartido[], re: RegExp) => suma(filas.filter((s) => re.test(s.code)).map((s) => { const x = aSaldoCuenta(s, 'pyg'); return e2(centimos(x.debe) - centimos(x.haber)) }))
    const vende = e2(-centimos(pyg(deA, /^7/))); const gasta = pyg(deB, /^6/)
    if (vende !== gasta) r.push({ que: 'facturas', de: a.nombre, con: b.nombre, una: vende, otra: gasta })
    const cobrar = saldoDe(deA, /^4[34]/); const pagar = e2(-centimos(saldoDe(deB, /^4[01]/)))
    if (cobrar !== pagar) r.push({ que: 'deuda', de: a.nombre, con: b.nombre, una: cobrar, otra: pagar })
  }
  return r
}

/** Las fechas que se pueden elegir: los fines de mes del año en curso hasta hoy, y el cierre de los tres años de antes. */
export function fechasDelInforme(hoy: string): string[] {
  const anio = Number(hoy.slice(0, 4)); const mes = Number(hoy.slice(5, 7))
  const fin = (m: number) => `${anio}-${String(m).padStart(2, '0')}-${String(new Date(anio, m, 0).getDate()).padStart(2, '0')}`
  const meses = Array.from({ length: mes }, (_, i) => (i + 1 === mes ? hoy : fin(i + 1))).reverse()
  return [...meses, ...[1, 2, 3].map((n) => `${anio - n}-12-31`)]
}
export interface Trimestre { ejercicio: number; trimestre: number }
/** Los ocho últimos trimestres, el de hoy primero. */
export function trimestresDelInforme(hoy: string): Trimestre[] {
  const n = Number(hoy.slice(0, 4)) * 4 + Math.floor((Number(hoy.slice(5, 7)) - 1) / 3)
  return Array.from({ length: 8 }, (_, i) => ({ ejercicio: Math.floor((n - i) / 4), trimestre: ((n - i) % 4) + 1 }))
}
