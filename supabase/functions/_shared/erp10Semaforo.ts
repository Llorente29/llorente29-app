// SEM1a · Lo que la edge function conta-erp10-semaforo saca de lo leído de ERP10 de UN autónomo: las pruebas de cada situación
// (SEM1_especificacion.md §2). PURO: sin base ni red. Solo recuentos: nunca importes, proveedores, clientes ni números de factura (§2.2).
//
// La regla que manda (§0): un 0 de ERP10 nunca confirma nada. Aquí solo se devuelven las pruebas de que SÍ lo usa; lo que no
// aparece en `evidencias` es «sin dato», nunca «no lo usa». Esa decisión (y los colores) son de SEM1b.

type Fila = Record<string, unknown>

export type ClaveSituacion =
  | 'recargo' | 'caja' | 'prorrata' | 'trabajadores' | 'existencias' | 'alquiler_paga' | 'profesionales_paga'
  | 'ue_compras' | 'ue_ventas' | 'bienes_usados' | 'agricola' | 'venta_distancia' | 'alquiler_cobra'

/** Las situaciones que se marcan a mano (las 13 del semáforo; `regimen` no lleva marca). */
export const SITUACIONES: readonly ClaveSituacion[] = [
  'recargo', 'caja', 'prorrata', 'trabajadores', 'existencias', 'alquiler_paga', 'profesionales_paga',
  'ue_compras', 'ue_ventas', 'bienes_usados', 'agricola', 'venta_distancia', 'alquiler_cobra',
]

export type Evidencia = {
  n: number; por_ejercicio: Record<string, number>; detalle: string
  /** CAJ1 · Criterio de caja: solo en recibidas. No está acogido él, sino un proveedor suyo. */
  solo_proveedor?: boolean
}
export type ActividadLeida = { codigo: string; epigrafe: string }
export type EvidenciasDeUnaEmpresa = {
  tipoContabilidad: number | null
  evidencias: Partial<Record<ClaveSituacion, Evidencia>>
  actividades: ActividadLeida[]
}

/** §2.1 · Prefijos de NIF-IVA de la UE (sin ES). Un NIF español nunca empieza por dos letras. */
export const PREFIJOS_UE: readonly string[] = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'EL', 'FI', 'FR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'XI']
// El país como código ISO: Grecia es GR (en el NIF-IVA es EL).
const PAISES_UE: ReadonlySet<string> = new Set([...PREFIJOS_UE.filter((p) => p !== 'EL' && p !== 'XI'), 'GR'])

/** Un número de ERP10: con coma o texto, sin fiarse de ceros delante; lo que no es número, 0. */
export const num = (x: unknown): number => {
  if (typeof x === 'boolean') return x ? 1 : 0
  const n = typeof x === 'number' ? x : Number(String(x ?? '').trim().replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
const distinto0 = (x: unknown) => num(x) !== 0

/** ¿El NIF lleva el prefijo de un país de la UE (no ES)? */
export function nifConPrefijoUe(x: unknown): boolean {
  const t = String(x ?? '').toUpperCase().replace(/[\s.-]/g, '')
  return t.length > 2 && PREFIJOS_UE.includes(t.slice(0, 2)) && /^[A-Z]{2}/.test(t)
}
const paisUe = (x: unknown): boolean => typeof x === 'string' && PAISES_UE.has(x.trim().toUpperCase())

const ej = (f: Fila): string => { const n = Math.trunc(num(f.Ejercicio)); return n > 0 ? String(n) : 'sin' }

/** Cuenta, por ejercicio, los documentos para los que alguna de las pruebas da cierto (cada documento una sola vez). */
function contar(lista: readonly Fila[], pruebas: Record<string, (f: Fila) => boolean>): { n: number; por: Record<string, number>; partes: Record<string, number> } {
  const por: Record<string, number> = {}
  const partes: Record<string, number> = {}
  let n = 0
  for (const f of lista) {
    let alguna = false
    for (const [k, p] of Object.entries(pruebas)) if (p(f)) { partes[k] = (partes[k] ?? 0) + 1; alguna = true }
    if (alguna) { n++; por[ej(f)] = (por[ej(f)] ?? 0) + 1 }
  }
  return { n, por, partes }
}

const frase = (partes: Record<string, number>) => Object.entries(partes).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${k}`).join(' · ')

const recargo = (f: Fila) => distinto0(f.RecargoEquivalencia) || [1, 2, 3, 4].some((i) => distinto0(f[`BaseRecargo${i}`]) || distinto0(f[`CuotaRecargo${i}`]))
const conRetencion = (f: Fila) => distinto0(f.CuotaRetencion)
const al19 = (f: Fila) => num(f.PorcentajeRetencion) === 19

/**
 * Lo que dice ERP10 de un autónomo → las pruebas de cada situación (solo las que SÍ aparecen), el TipoContabilidad y las actividades.
 * Cada lista es la de uno o dos ejercicios (el en curso y el anterior); `filaDespacho` es la fila de la lista E7b si la hay.
 */
export function evidenciasDeUnaEmpresa(o: {
  parametros: Fila
  actividades: readonly Fila[]
  emitidas: readonly Fila[]
  recibidas: readonly Fila[]
  otrosIngresos: readonly Fila[]
  otrosGastos: readonly Fila[]
  filaDespacho?: { erp10?: Fila | null } | null
  /** §2 «si la empresa ya está en Sumied»: su perfil fiscal. Solo cuentan los TRUE (un false es el valor por defecto, no una confirmación). */
  perfilSumied?: { vat_cash_basis?: boolean | null; vat_surcharge?: boolean | null; vat_prorata?: boolean | null } | null
}): EvidenciasDeUnaEmpresa {
  const ev: Partial<Record<ClaveSituacion, Evidencia>> = {}
  const poner = (k: ClaveSituacion, n: number, por: Record<string, number>, detalle: string) => { if (n > 0) ev[k] = { n, por_ejercicio: por, detalle } }
  const gastos = [...o.recibidas, ...o.otrosGastos]
  const todos = [...o.emitidas, ...o.recibidas, ...o.otrosIngresos, ...o.otrosGastos]

  const tc = Math.trunc(num(o.parametros.TipoContabilidad))
  const tipoContabilidad = o.parametros.TipoContabilidad == null || String(o.parametros.TipoContabilidad).trim() === '' ? null : tc

  // Recargo de equivalencia: actividad, o documento (emitido o recibido).
  {
    const d = contar([...o.emitidas, ...o.recibidas], { 'documentos con recargo': recargo })
    const a = o.actividades.filter(recargo).length
    poner('recargo', d.n + a, d.por, frase({ ...d.partes, ...(a ? { 'actividades con recargo': a } : {}) }))
  }
  // Criterio de caja: cualquier documento.
  {
    const d = contar(todos, { 'documentos con criterio de caja': (f) => distinto0(f.CriterioCaja) }); poner('caja', d.n, d.por, frase(d.partes))
    // CAJ1 · Solo recibidas: el autónomo no está acogido, lo está un proveedor suyo (se deduce al pagarle), y eso Sumied lo hace.
    if (ev.caja && ev.caja.n === o.recibidas.filter((f) => distinto0(f.CriterioCaja)).length) {
      ev.caja = { ...ev.caja, solo_proveedor: true, detalle: `${ev.caja.n} ${ev.caja.n === 1 ? 'recibida' : 'recibidas'} de un proveedor en criterio de caja` }
    }
  }
  // Prorrata: recibidas y otros gastos.
  { const d = contar(gastos, { 'gastos con prorrata': (f) => distinto0(f.ProrrataIva) }); poner('prorrata', d.n, d.por, frase(d.partes)) }
  // Trabajadores: la lista del despacho dice laboral, o gastos de sueldos (4) o indemnizaciones (5). El 8 (RETA del titular) no cuenta.
  {
    const d = contar(gastos, { 'gastos de sueldos o indemnizaciones': (f) => { const g = Math.trunc(num(f.GrupoGastos)); return g === 4 || g === 5 } })
    const laboral = o.filaDespacho?.erp10?.laboral === true
    poner('trabajadores', d.n + (laboral ? 1 : 0), d.por, frase({ ...d.partes, ...(laboral ? { 'marca «laboral» en la lista del despacho': 1 } : {}) }))
  }
  // Retenciones pagadas: 19 % = alquiler; otro porcentaje = profesionales.
  {
    const a = contar(gastos, { 'gastos con retención al 19 %': (f) => conRetencion(f) && al19(f) })
    poner('alquiler_paga', a.n, a.por, frase(a.partes))
    const p = contar(gastos, { 'gastos con retención de profesional': (f) => conRetencion(f) && !al19(f) })
    poner('profesionales_paga', p.n, p.por, frase(p.partes))
  }
  // Compras UE: TipoFactura 5, Intracomunitarias340, país UE o NIF-IVA de proveedor con prefijo UE.
  {
    const d = contar(o.recibidas, {
      'recibidas con TipoFactura 5': (f) => Math.trunc(num(f.TipoFactura)) === 5,
      'con marca intracomunitaria': (f) => distinto0(f.Intracomunitarias340),
      'de un país de la UE': (f) => paisUe(f.Pais),
      'de un proveedor con NIF-IVA de la UE': (f) => nifConPrefijoUe(f.CifProveedor),
    })
    poner('ue_compras', d.n, d.por, d.n ? `${d.n} recibidas intracomunitarias (${frase(d.partes)})` : '')
  }
  // Ventas UE: tipo de operación intracomunitaria o NIF-IVA de cliente con prefijo UE.
  {
    const d = contar(o.emitidas, {
      'con tipo de operación intracomunitaria': (f) => distinto0(f.TipoOperacionIntracomunitaria),
      'a un cliente con NIF-IVA de la UE': (f) => nifConPrefijoUe(f.CifCliente),
    })
    poner('ue_ventas', d.n, d.por, d.n ? `${d.n} emitidas intracomunitarias (${frase(d.partes)})` : '')
  }
  // Régimen agrícola: marcas de la actividad o de la empresa.
  {
    const agri = (f: Fila) => distinto0(f.ClaveActividadAgricola) || distinto0(f.IndiceAgricola) || distinto0(f.TierrasArrendadas)
    const a = o.actividades.filter(agri).length + (agri(o.parametros) ? 1 : 0)
    poner('agricola', a, {}, a ? `${a} marca${a === 1 ? '' : 's'} agrícola${a === 1 ? '' : 's'} (clave, índice o tierras arrendadas)` : '')
  }
  // Ventas a distancia (OSS).
  if (distinto0(o.parametros.TieneRegimenVentaDistancia)) poner('venta_distancia', 1, {}, 'La empresa tiene marcado el régimen de venta a distancia')
  // Arrendador: actividad de alquiler o emitidas con retención al 19 %.
  {
    const d = contar(o.emitidas, { 'emitidas con retención al 19 %': (f) => conRetencion(f) && al19(f) })
    const a = o.actividades.filter((x) => distinto0(x.Alquiler)).length
    poner('alquiler_cobra', d.n + a, d.por, frase({ ...d.partes, ...(a ? { 'actividades de alquiler': a } : {}) }))
  }

  // Lo que ya dice el perfil fiscal de Sumied (solo los true): suma una prueba a la situación.
  const sumar = (k: ClaveSituacion, texto: string) => {
    const e = ev[k]
    ev[k] = e ? { n: e.n + 1, por_ejercicio: e.por_ejercicio, detalle: e.detalle ? `${e.detalle} · ${texto}` : texto } : { n: 1, por_ejercicio: {}, detalle: texto }
  }
  if (o.perfilSumied?.vat_cash_basis === true) sumar('caja', 'Sumied: la empresa está en criterio de caja')
  if (o.perfilSumied?.vat_surcharge === true) sumar('recargo', 'Sumied: la empresa tiene recargo de equivalencia')
  if (o.perfilSumied?.vat_prorata === true) sumar('prorrata', 'Sumied: la empresa tiene prorrata')

  const actividades: ActividadLeida[] = o.actividades
    .map((a) => ({ codigo: String(a.Codigo ?? '').trim().slice(0, 10), epigrafe: String(a.Epigrafe ?? '').trim().slice(0, 12) }))
    .filter((a) => a.codigo || a.epigrafe)
  return { tipoContabilidad, evidencias: ev, actividades }
}

/** Pista sin color (§2, `existencias`): ¿alguna actividad es de comercio (epígrafe del I.A.E. 61 a 66)? */
export function pistaDeComercio(actividades: readonly ActividadLeida[]): boolean {
  return actividades.some((a) => /^6[1-6]/.test(a.epigrafe.replace(/\s/g, '')))
}


/** Tramos de facturación anual (base de las emitidas). Solo se guarda el número de tramo, nunca el importe. */
export const TRAMOS_FACTURACION: readonly number[] = [1, 10_000, 30_000, 60_000, 100_000, 300_000];
export const tramoDeFacturacion = (base: number): number => TRAMOS_FACTURACION.filter((t) => base >= t).length;

/** Suma de la base de una emitida de ERP10 (ImporteIngreso1..5). */
const baseDeEmitida = (f: Fila): number => [1, 2, 3, 4, 5].reduce((s, i) => s + num(f[`ImporteIngreso${i}`]), 0);

/**
 * Orden del semáforo: cuánto mueve un autónomo. Se usa el último ejercicio completo (el anterior al abierto) y, si no
 * hay emitidas en él, el abierto. `tramo` (0 = sin facturación … 6 = más de 300.000 €) y `movimientos` (documentos de
 * emitidas, recibidas y otros del ejercicio); `movimientos_abierto`, los del año en curso (28/12: quien se mueve este año tiene que
 * estar en Sumied). El importe no sale de aquí.
 */
export function actividadDeUnaEmpresa(o: {
  ejercicioAbierto: number
  emitidas: readonly Fila[]
  recibidas: readonly Fila[]
  otrosIngresos: readonly Fila[]
  otrosGastos: readonly Fila[]
}): { ejercicio: number; tramo: number; movimientos: number; movimientos_abierto: number } {
  const delEj = (xs: readonly Fila[], e: number) => xs.filter((f) => Math.trunc(num(f.Ejercicio)) === e);
  const base = (e: number) => delEj(o.emitidas, e).reduce((s, f) => s + baseDeEmitida(f), 0);
  const ejercicio = base(o.ejercicioAbierto - 1) > 0 ? o.ejercicioAbierto - 1 : o.ejercicioAbierto;
  const cuantos = (e: number) => [o.emitidas, o.recibidas, o.otrosIngresos, o.otrosGastos].reduce((s, xs) => s + delEj(xs, e).length, 0);
  return { ejercicio, tramo: tramoDeFacturacion(base(ejercicio)), movimientos: cuantos(ejercicio), movimientos_abierto: cuantos(o.ejercicioAbierto) };
}
