// src/modules/conta/lib/informeCliente.ts
//
// E6d · Los datos del «Informe para el cliente» y de «Análisis», como los devuelve conta_informe_cliente (migración
// 20261214T0300_e6d_informe_cliente). Núcleo puro: tipos, paso del JSON de la base a los nombres del cliente y las
// comprobaciones que una pantalla o el PDF hacen antes de enseñar nada. Sin pantalla todavía (la maqueta E6 está
// pendiente de aprobación).
//
// Las cifras salen de la base y aquí no se recalculan: lo que se comprueba es que son coherentes entre sí (el balance
// cuadra, cada eje de la analítica suma el resultado del mes, la serie acaba en el mes).

export type Modelo = 'abreviado' | 'pymes' | 'normal'
export type Corte = 'mes' | 'mesAnioAnterior' | 'anio' | 'anioAnterior'

export interface Periodo { desde: string; hasta: string }

export interface LineaPyg {
  codigo: string; texto: string; nivel: number; padre: string | null; total: boolean; aCrear: boolean
  mes: number; mesAnioAnterior: number; anio: number; anioAnterior: number
}

export interface GrupoPyg { codigo: string; nombre: string | null; mes: number; mesAnioAnterior: number; anio: number; anioAnterior: number }

export interface LineaBalance {
  codigo: string; texto: string; nivel: number; padre: string | null; lado: 'activo' | 'pn_pasivo' | null; total: boolean; aCrear: boolean
  actual: number; anterior: number
}

export interface CuentaSinSitio { cuenta: string; plantilla: string; saldo: number }

/** Un ratio: `valor` null cuando no tiene sentido (p. ej. fondos propios negativos), con el porqué en `motivo`. */
export interface Ratio { valor: number | null; motivo: string | null }

export interface Ratios {
  liquidez: Ratio; fondoManiobra: Ratio; endeudamiento: Ratio; autonomia: Ratio; roe: Ratio; roa: Ratio; diasCobro: Ratio; diasPago: Ratio
  /** Las magnitudes de las que salen, para enseñar el cálculo. */
  activoCorriente: number; pasivoCorriente: number; patrimonioNeto: number; fondosPropios: number; pasivo: number; activo: number
  clientes: number; proveedores: number; resultado: number; resultadoExplotacion: number; cifraNegocios: number; aprovisionamientos: number; dias: number
}

export interface MesSerie { mes: string; ingresos: number; gastos: number; resultado: number; compras: number; personal: number; sueldos: number; amortizaciones: number }

/**
 * «comun»: marcado común y la empresa tiene regla de reparto que suma 100. «comun_sin_repartir»: marcado común sin esa
 * regla; es un hueco y cuenta como sin asignar, también en el aviso de gasto sin local (Julio, 08/12).
 */
export type TipoAnalitica = 'asignado' | 'comun' | 'comun_sin_repartir' | 'sin_asignar'
export interface FilaAnalitica { id: string | null; tipo: TipoAnalitica; nombre: string; ingresos: number; gastos: number; personal: number; resultado: number }

export type Aviso =
  | { tipo: 'sin_local'; nivel: 'aviso' | 'info'; gasto: number; gastoSinLocal: number; pctGastoSinLocal: number | null; gastoComun: number; pctGastoComun: number | null
      ingreso: number; ingresoSinLocal: number; pctIngresoSinLocal: number | null; ingresoComun: number; pctIngresoComun: number | null
      ingresoSinMarca: number; pctIngresoSinMarca: number | null
      /** false: lo común no tiene regla de reparto y ya está dentro de lo sin local. */
      comunSeReparte: boolean }
  | { tipo: 'compras_bajas'; nivel: 'aviso'; mediana: number; meses: { mes: string; compras: number }[] }
  | { tipo: 'nominas_faltan'; nivel: 'aviso'; meses: string[] }
  | { tipo: 'sin_amortizaciones'; nivel: 'aviso'; inmovilizado: number }
  | { tipo: 'local_sin_personal'; nivel: 'info'; locales: { id: string; nombre: string; ingresos: number }[] }
  | { tipo: 'cuentas_sin_sitio'; nivel: 'aviso'; cuentas: CuentaSinSitio[] }

export interface InformeCliente {
  empresa: { id: string; nombre: string }
  modelo: Modelo
  /** «2026-10». */
  mes: string
  periodos: Record<Corte, Periodo>
  pyg: { lineas: LineaPyg[]; grupos: GrupoPyg[]; subgrupos: GrupoPyg[] }
  balance: { lineas: LineaBalance[]; sinSitio: { actual: CuentaSinSitio[]; anterior: CuentaSinSitio[] } }
  ratios: { actual: Ratios; anterior: Ratios }
  serie: MesSerie[]
  analitica: { porLocal: FilaAnalitica[]; porMarca: FilaAnalitica[]; porCanal: FilaAnalitica[] }
  avisos: Aviso[]
}

type J = Record<string, unknown>
const n = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v))
const nO = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))
const t = (v: unknown): string | null => (v === null || v === undefined ? null : String(v))
const arr = (v: unknown): J[] => (Array.isArray(v) ? (v as J[]) : [])
const obj = (v: unknown): J => (v && typeof v === 'object' ? (v as J) : {})

const periodo = (v: unknown): Periodo => ({ desde: String(obj(v).desde), hasta: String(obj(v).hasta) })
const grupo = (g: J): GrupoPyg => ({
  codigo: String(g.codigo), nombre: t(g.nombre), mes: n(g.mes), mesAnioAnterior: n(g.mes_anio_anterior), anio: n(g.anio), anioAnterior: n(g.anio_anterior),
})
const sinSitio = (v: unknown): CuentaSinSitio[] => arr(v).map((c) => ({ cuenta: String(c.cuenta), plantilla: String(c.plantilla ?? c.cuenta), saldo: n(c.saldo) }))
const ratio = (v: unknown): Ratio => ({ valor: nO(obj(v).valor), motivo: t(obj(v).motivo) })
const ratios = (v: unknown): Ratios => {
  const r = obj(v)
  return {
    liquidez: ratio(r.liquidez), fondoManiobra: ratio(r.fondo_maniobra), endeudamiento: ratio(r.endeudamiento), autonomia: ratio(r.autonomia),
    roe: ratio(r.roe), roa: ratio(r.roa), diasCobro: ratio(r.dias_cobro), diasPago: ratio(r.dias_pago),
    activoCorriente: n(r.activo_corriente), pasivoCorriente: n(r.pasivo_corriente), patrimonioNeto: n(r.patrimonio_neto), fondosPropios: n(r.fondos_propios),
    pasivo: n(r.pasivo), activo: n(r.activo), clientes: n(r.clientes), proveedores: n(r.proveedores), resultado: n(r.resultado),
    resultadoExplotacion: n(r.resultado_explotacion), cifraNegocios: n(r.cifra_negocios), aprovisionamientos: n(r.aprovisionamientos), dias: n(r.dias),
  }
}
const fila = (f: J): FilaAnalitica => ({
  id: t(f.id), tipo: String(f.tipo) as TipoAnalitica, nombre: String(f.nombre ?? ''), ingresos: n(f.ingresos), gastos: n(f.gastos), personal: n(f.personal), resultado: n(f.resultado),
})

function aviso(a: J): Aviso | null {
  switch (a.tipo) {
    case 'sin_local': return {
      tipo: 'sin_local', nivel: a.nivel === 'aviso' ? 'aviso' : 'info', gasto: n(a.gasto), gastoSinLocal: n(a.gasto_sin_local), pctGastoSinLocal: nO(a.pct_gasto_sin_local),
      gastoComun: n(a.gasto_comun), pctGastoComun: nO(a.pct_gasto_comun), ingreso: n(a.ingreso), ingresoSinLocal: n(a.ingreso_sin_local),
      pctIngresoSinLocal: nO(a.pct_ingreso_sin_local), ingresoComun: n(a.ingreso_comun), pctIngresoComun: nO(a.pct_ingreso_comun),
      ingresoSinMarca: n(a.ingreso_sin_marca), pctIngresoSinMarca: nO(a.pct_ingreso_sin_marca), comunSeReparte: a.comun_se_reparte === true,
    }
    case 'compras_bajas': return { tipo: 'compras_bajas', nivel: 'aviso', mediana: n(a.mediana), meses: arr(a.meses).map((m) => ({ mes: String(m.mes), compras: n(m.compras) })) }
    case 'nominas_faltan': return { tipo: 'nominas_faltan', nivel: 'aviso', meses: (Array.isArray(a.meses) ? a.meses : []).map(String) }
    case 'sin_amortizaciones': return { tipo: 'sin_amortizaciones', nivel: 'aviso', inmovilizado: n(a.inmovilizado) }
    case 'local_sin_personal': return { tipo: 'local_sin_personal', nivel: 'info', locales: arr(a.locales).map((l) => ({ id: String(l.id), nombre: String(l.nombre), ingresos: n(l.ingresos) })) }
    case 'cuentas_sin_sitio': return { tipo: 'cuentas_sin_sitio', nivel: 'aviso', cuentas: sinSitio(a.cuentas) }
    default: return null   // un aviso nuevo de la base que este cliente aún no conoce: no se inventa cómo enseñarlo
  }
}

/** Del JSON de conta_informe_cliente a los nombres del cliente. */
export function aInformeCliente(json: unknown): InformeCliente {
  const j = obj(json)
  const p = obj(j.periodos); const pyg = obj(j.pyg); const bal = obj(j.balance); const an = obj(j.analitica); const ra = obj(j.ratios)
  return {
    empresa: { id: String(obj(j.empresa).id), nombre: String(obj(j.empresa).nombre ?? '') },
    modelo: String(j.modelo) as Modelo,
    mes: String(j.mes),
    periodos: { mes: periodo(p.mes), mesAnioAnterior: periodo(p.mes_anio_anterior), anio: periodo(p.anio), anioAnterior: periodo(p.anio_anterior) },
    pyg: {
      lineas: arr(pyg.lineas).map((l) => ({
        codigo: String(l.codigo), texto: String(l.texto), nivel: n(l.nivel), padre: t(l.padre), total: l.total === true, aCrear: l.a_crear === true,
        mes: n(l.mes), mesAnioAnterior: n(l.mes_anio_anterior), anio: n(l.anio), anioAnterior: n(l.anio_anterior),
      })),
      grupos: arr(pyg.grupos).map(grupo),
      subgrupos: arr(pyg.subgrupos).map(grupo),
    },
    balance: {
      lineas: arr(bal.lineas).map((l) => ({
        codigo: String(l.codigo), texto: String(l.texto), nivel: n(l.nivel), padre: t(l.padre), lado: (t(l.lado) as LineaBalance['lado']),
        total: l.total === true, aCrear: l.a_crear === true, actual: n(l.actual), anterior: n(l.anterior),
      })),
      sinSitio: { actual: sinSitio(obj(bal.sin_sitio).actual), anterior: sinSitio(obj(bal.sin_sitio).anterior) },
    },
    ratios: { actual: ratios(ra.actual), anterior: ratios(ra.anterior) },
    serie: arr(j.serie).map((s) => ({
      mes: String(s.mes), ingresos: n(s.ingresos), gastos: n(s.gastos), resultado: n(s.resultado), compras: n(s.compras),
      personal: n(s.personal), sueldos: n(s.sueldos), amortizaciones: n(s.amortizaciones),
    })),
    analitica: { porLocal: arr(an.por_local).map(fila), porMarca: arr(an.por_marca).map(fila), porCanal: arr(an.por_canal).map(fila) },
    avisos: arr(j.avisos).map(aviso).filter((a): a is Aviso => a !== null),
  }
}

const centimos = (x: number) => Math.round(x * 100)

/** El resultado del ejercicio (la última línea total de la PyG) en un corte. */
export function resultado(inf: InformeCliente, corte: Corte): number {
  const totales = inf.pyg.lineas.filter((l) => l.total)
  return totales.length ? totales[totales.length - 1][corte] : 0
}

/** Una línea de la PyG o del balance por su código del modelo («1», «=A», «PNP.A.A1»…). */
export const lineaPyg = (inf: InformeCliente, codigo: string) => inf.pyg.lineas.find((l) => l.codigo === codigo) ?? null
export const lineaBalance = (inf: InformeCliente, codigo: string) => inf.balance.lineas.find((l) => l.codigo === codigo) ?? null

export interface Incoherencia { que: string; diferencia: number }

/**
 * Lo que una pantalla o el PDF comprueban antes de enseñar el informe: el balance cuadra en las dos fechas, cada eje de
 * la analítica suma el resultado del mes y el último mes de la serie es el del informe con su mismo resultado. Vacío =
 * coherente.
 */
export function comprobarInforme(inf: InformeCliente): Incoherencia[] {
  const fuera: Incoherencia[] = []
  for (const col of ['actual', 'anterior'] as const) {
    const totales = inf.balance.lineas.filter((l) => l.total)
    const activo = totales.find((l) => l.lado === 'activo')?.[col] ?? 0
    const pnPasivo = totales.find((l) => l.lado === 'pn_pasivo')?.[col] ?? 0
    if (centimos(activo) !== centimos(pnPasivo)) fuera.push({ que: `El balance ${col === 'actual' ? 'a fin de mes' : 'del año anterior'} no cuadra`, diferencia: (centimos(activo) - centimos(pnPasivo)) / 100 })
  }
  const delMes = centimos(resultado(inf, 'mes'))
  for (const [eje, filas] of [['local', inf.analitica.porLocal], ['marca', inf.analitica.porMarca], ['canal', inf.analitica.porCanal]] as const) {
    const suma = filas.reduce((a, f) => a + centimos(f.resultado), 0)
    if (filas.length && suma !== delMes) fuera.push({ que: `La analítica por ${eje} no suma el resultado del mes`, diferencia: (suma - delMes) / 100 })
  }
  const ultimo = inf.serie[inf.serie.length - 1]
  if (!ultimo || ultimo.mes !== inf.mes) fuera.push({ que: 'La serie no acaba en el mes del informe', diferencia: 0 })
  else if (centimos(ultimo.resultado) !== delMes) fuera.push({ que: 'El resultado del mes en la serie no es el de la PyG', diferencia: (centimos(ultimo.resultado) - delMes) / 100 })
  return fuera
}
