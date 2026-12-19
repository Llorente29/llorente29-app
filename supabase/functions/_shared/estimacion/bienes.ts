// src/modules/conta/estimacion/bienes.ts
//
// BIE1 (14/12) · LOS BIENES DE INVERSIÓN DEL AUTÓNOMO Y SU AMORTIZACIÓN, EN UN SOLO SITIO. De aquí salen la pantalla de
// Inmovilizado, el Libro de bienes de inversión, las anotaciones del grupo 22/23 del libro de gastos y la amortización de la
// casilla 02 del 130: las cuatro cuadran por construcción.
//
// La amortización (estimación directa simplificada):
//   · la tabla de amortizaciones simplificada: Orden de 27 de marzo de 1998 (BOE de 28/03/1998, BOE-A-1998-7200), anexo, a la
//     que remite el art. 30.1.ª del Reglamento del IRPF (RD 439/2007); la misma que publica hoy la AEAT en su manual de
//     actividades económicas (3.5.4 «Tabla de amortización simplificada»). Coeficiente lineal máximo y período máximo por grupo;
//   · base amortizable = precio de adquisición − valor residual; cuota anual = base × coeficiente;
//   · desde la puesta en funcionamiento, el primer año prorrateado por días (días en funcionamiento / días del año: 366 en
//     bisiesto, como ERP10); el último, lo que quede por amortizar; si se vende o se da de baja, ese año hasta ese día;
//   · los años PASADOS que ERP10 ya tiene guardados (tabla 017) se respetan tal cual; si no cuadran con el cálculo, se dice
//     (`cuadra`). El año en curso lo calcula Sumied (sobre lo que quede después de los años anteriores).
// Por trimestres (130 y libro de gastos): la cuota del año repartida según el tiempo en funcionamiento de cada trimestre (un
// trimestre entero pesa 1; uno a medias, sus días entre los del trimestre); con el año entero, una cuarta parte por trimestre,
// acumulada (como la maqueta: 84,44 · 168,87 · 253,31 · 337,74). El último trimestre con amortización se queda con el céntimo.
//
// Importes en céntimos. Puro: sin red ni base. Lo prueba tests/unit/modules/conta/estimacion/bienes.test.ts.

import type { Anotacion, Trimestre } from './libro.ts'

/** Un grupo de la tabla de amortizaciones simplificada (Orden de 27/03/1998, anexo). */
/** `corto`: el nombre que se lee entero en el campo (como la maqueta: «Equipos para procesos de información»). */
export interface GrupoTabla { grupo: number; elementos: string; corto: string; coeficiente: number; anos: number }

export const TABLA_SIMPLIFICADA: readonly GrupoTabla[] = [
  { grupo: 1, elementos: 'Edificios y otras construcciones', corto: 'Edificios y otras construcciones', coeficiente: 3, anos: 68 },
  { grupo: 2, elementos: 'Instalaciones, mobiliario, enseres y resto del inmovilizado material', corto: 'Instalaciones, mobiliario y enseres', coeficiente: 10, anos: 20 },
  { grupo: 3, elementos: 'Maquinaria', corto: 'Maquinaria', coeficiente: 12, anos: 18 },
  { grupo: 4, elementos: 'Elementos de transporte', corto: 'Elementos de transporte', coeficiente: 16, anos: 14 },
  { grupo: 5, elementos: 'Equipos para tratamiento de la información y sistemas y programas informáticos', corto: 'Equipos para procesos de información', coeficiente: 26, anos: 10 },
  { grupo: 6, elementos: 'Útiles y herramientas', corto: 'Útiles y herramientas', coeficiente: 30, anos: 8 },
  { grupo: 7, elementos: 'Ganado vacuno, porcino, ovino y caprino', corto: 'Ganado vacuno, porcino, ovino y caprino', coeficiente: 16, anos: 14 },
  { grupo: 8, elementos: 'Ganado equino y frutales no cítricos', corto: 'Ganado equino y frutales no cítricos', coeficiente: 8, anos: 25 },
  { grupo: 9, elementos: 'Frutales cítricos y viñedos', corto: 'Frutales cítricos y viñedos', coeficiente: 4, anos: 50 },
  { grupo: 10, elementos: 'Olivar', corto: 'Olivar', coeficiente: 2, anos: 100 },
]
export const FUENTE_TABLA = 'Tabla de amortizaciones simplificada · Orden de 27 de marzo de 1998 (BOE 28/03/1998), anexo; art. 30.1.ª del Reglamento del IRPF'

/** El grupo de la tabla por el coeficiente, solo si es de un único grupo (el 16 % es de transporte y de ganado: no se adivina). */
export function grupoPorCoeficiente(pct: number | null): number | null {
  if (pct == null) return null
  const g = TABLA_SIMPLIFICADA.filter((x) => x.coeficiente === pct)
  return g.length === 1 ? g[0].grupo : null
}

export interface Bien {
  id: string
  codigo: number
  descripcion: string
  actividadId: string | null
  proveedor: string | null
  proveedorNif: string | null
  fechaFuncionamiento: string
  fechaCompra: string | null
  facturaCompra: string | null
  /** Céntimos. */
  precio: number
  valorResidual: number
  /** % anual; null: no se amortiza. */
  porcentaje: number | null
  grupoTabla: number | null
  inmaterial: boolean
  fechaBaja: string | null
  motivoBaja: 'venta' | 'baja' | null
  importeVenta: number | null
  observaciones: string | null
  origen: 'sumied' | 'erp10'
  /** La amortización de cada año guardada (la de ERP10, tabla 017), en céntimos. */
  guardadas: ReadonlyMap<number, number>
}

/** El grupo de gastos de su amortización: 23 si es inmaterial, 22 si es material (los de ERP10). */
export const grupoGasto = (b: Pick<Bien, 'inmaterial'>): '22' | '23' => (b.inmaterial ? '23' : '22')

// ── Fechas (ISO, en UTC: sin horas) ──────────────────────────────────────────────────────────────────────────────────

const dia = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
const DIA = 86_400_000
/** Días entre dos fechas, las dos incluidas. */
const dias = (desde: string, hasta: string) => Math.round((dia(hasta) - dia(desde)) / DIA) + 1
export const bisiesto = (a: number) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0
const diasAno = (a: number) => (bisiesto(a) ? 366 : 365)
const max = (a: string, b: string) => (a > b ? a : b)
const min = (a: string, b: string) => (a < b ? a : b)
const INI_T = ['01-01', '04-01', '07-01', '10-01']
const FIN_T = ['03-31', '06-30', '09-30', '12-31']

/** Lo que el bien está en funcionamiento dentro de [desde, hasta] (días; 0 si nada). */
function enFuncionamiento(b: Pick<Bien, 'fechaFuncionamiento' | 'fechaBaja'>, desde: string, hasta: string): number {
  const a = max(desde, b.fechaFuncionamiento)
  const z = b.fechaBaja ? min(hasta, b.fechaBaja) : hasta
  return a > z ? 0 : dias(a, z)
}

// ── La cuota de cada año ────────────────────────────────────────────────────────────────────────────────────────────

export interface AnoAmortizacion {
  ejercicio: number
  /** La que cuenta (la guardada de ERP10 en los años pasados; la calculada en los demás). */
  cuota: number
  calculada: number
  origen: 'erp10' | 'calculada'
  /** La guardada de ERP10 para ese año, si la hay. */
  erp10: number | null
  /** ERP10 y el cálculo dan lo mismo (o no hay de ERP10). */
  cuadra: boolean
  acumulada: number
  pendiente: number
}

export const baseAmortizable = (b: Pick<Bien, 'precio' | 'valorResidual'>) => Math.max(0, b.precio - b.valorResidual)
/** La cuota de un año entero: base × coeficiente, en céntimos. */
export const cuotaAnualEntera = (b: Pick<Bien, 'precio' | 'valorResidual' | 'porcentaje'>) => (b.porcentaje ? Math.round((baseAmortizable(b) * b.porcentaje) / 100) : 0)

/**
 * El plan de amortización del bien desde el año de su puesta en funcionamiento hasta `hasta` (incluido). `enCurso`: el año de
 * hoy (los anteriores con cifra de ERP10 la respetan).
 */
export function planAmortizacion(b: Bien, hasta: number, enCurso: number): AnoAmortizacion[] {
  const fuera: AnoAmortizacion[] = []
  const base = baseAmortizable(b)
  const entera = cuotaAnualEntera(b)
  const desde = Number(b.fechaFuncionamiento.slice(0, 4))
  let acumulada = 0
  for (let y = desde; y <= hasta; y++) {
    const pendienteAntes = base - acumulada
    const d = enFuncionamiento(b, `${y}-01-01`, `${y}-12-31`)
    const prorr = d === diasAno(y) ? entera : Math.round((entera * d) / diasAno(y))
    const calculada = Math.max(0, Math.min(prorr, pendienteAntes))
    const erp10 = b.guardadas.has(y) ? b.guardadas.get(y)! : null
    const usaErp10 = erp10 !== null && y < enCurso
    const cuota = usaErp10 ? erp10! : calculada
    acumulada += cuota
    fuera.push({ ejercicio: y, cuota, calculada, origen: usaErp10 ? 'erp10' : 'calculada', erp10, cuadra: erp10 === null || erp10 === calculada, acumulada, pendiente: base - acumulada })
  }
  return fuera
}

/** La cuota de un año (0 si es anterior a la puesta en funcionamiento). */
export function cuotaDelAno(b: Bien, ano: number, enCurso: number): AnoAmortizacion | null {
  if (ano < Number(b.fechaFuncionamiento.slice(0, 4))) return null
  return planAmortizacion(b, ano, enCurso).at(-1) ?? null
}

/** Lo amortizado en los años anteriores a `ano` (lo de «Años ant.» del libro). */
export function amortizadoAntes(b: Bien, ano: number, enCurso: number): number {
  if (ano <= Number(b.fechaFuncionamiento.slice(0, 4))) return 0
  return planAmortizacion(b, ano - 1, enCurso).at(-1)?.acumulada ?? 0
}

// ── Por trimestres ──────────────────────────────────────────────────────────────────────────────────────────────────

/** El peso de cada trimestre del año: la parte del trimestre en funcionamiento (entero = 1). */
function pesos(b: Pick<Bien, 'fechaFuncionamiento' | 'fechaBaja'>, ano: number): number[] {
  return [0, 1, 2, 3].map((q) => {
    const desde = `${ano}-${INI_T[q]}`, hasta = `${ano}-${FIN_T[q]}`
    return enFuncionamiento(b, desde, hasta) / dias(desde, hasta)
  })
}

/** La amortización del año acumulada al final del trimestre `t` (céntimos). */
export function acumuladaAlTrimestre(b: Bien, ano: number, t: Trimestre, enCurso: number): number {
  const c = cuotaDelAno(b, ano, enCurso)?.cuota ?? 0
  if (!c) return 0
  const w = pesos(b, ano)
  const total = w.reduce((s, x) => s + x, 0)
  const hasta = w.slice(0, t).reduce((s, x) => s + x, 0)
  if (total === 0) return 0
  const ultimo = w.reduce((u, x, i) => (x > 0 ? i + 1 : u), 0)
  return t >= ultimo ? c : Math.round((c * hasta) / total)
}

/** La cuota de cada trimestre del año (lo que va al libro de gastos al final de cada trimestre). */
export function cuotasTrimestrales(b: Bien, ano: number, enCurso: number): [number, number, number, number] {
  const a = ([1, 2, 3, 4] as Trimestre[]).map((t) => acumuladaAlTrimestre(b, ano, t, enCurso))
  return [a[0], a[1] - a[0], a[2] - a[1], a[3] - a[2]]
}

/** La amortización acumulada al trimestre de unos bienes (los de una actividad, o todos). */
export const amortizacionFichas = (bs: readonly Bien[], ano: number, t: Trimestre, enCurso: number) => bs.reduce((s, b) => s + acumuladaAlTrimestre(b, ano, t, enCurso), 0)

// ── Al libro de gastos ──────────────────────────────────────────────────────────────────────────────────────────────

/** El texto del porcentaje: «26 %», «12,5 %». */
export const pctTexto = (p: number | null) => (p == null ? 'sin %' : `${String(p).replace('.', ',')} %`)

/**
 * Las anotaciones de amortización del libro de gastos: una por bien y trimestre con cuota, el último día del trimestre, en el
 * grupo 22 (material) o 23 (inmaterial). `trimestres`: los que pide el libro (acumulado: 1..t; solo el trimestre: t).
 */
export function anotacionesAmortizacion(bs: readonly Bien[], ano: number, trimestres: readonly Trimestre[], enCurso: number, actividadPorDefecto: string | null): Anotacion[] {
  const fuera: Anotacion[] = []
  for (const b of bs) {
    const q = cuotasTrimestrales(b, ano, enCurso)
    for (const t of trimestres) {
      const c = q[t - 1]
      if (!c) continue
      fuera.push({
        origen: 'amortizacion', id: `amort:${b.id}:${ano}:${t}`, fecha: `${ano}-${FIN_T[t - 1]}`, numero: '—', tercero: '', nif: '',
        actividadId: b.actividadId ?? actividadPorDefecto, grupo: grupoGasto(b), grupoDe: 'calculada desde Inmovilizado',
        concepto: `Amortización ${t}T · ${b.descripcion} (${pctTexto(b.porcentaje)})`, base: c, iva: 0, retencion: 0, total: c,
      })
    }
  }
  return fuera
}

// ── El personal (018) al libro de gastos ────────────────────────────────────────────────────────────────────────────

export interface Personal {
  id: string
  actividadId: string
  ejercicio: number
  mes: number
  linea: number
  trabajadores: number
  /** Céntimos. */
  sueldo: number
  especie: number
  baseIrpf: number
  cuotaIrpf: number
  seguridadSocial: number
  indemnizaciones: number
  dietas: number
  aportaciones: number
  mutua: number
  /** TRA1a · De dónde viene la línea (opcional: el cuadre no lo mira). */
  origen?: 'sumied' | 'erp10'
}

/** Cada importe del personal y su grupo de gastos (los de ERP10: 04 sueldos, 05 indemnizaciones, 06 dietas, 07 aportaciones, 08 Seguridad Social, 09 mutualidades). */
export const GRUPOS_PERSONAL: readonly { campo: keyof Personal; grupo: string; concepto: string }[] = [
  { campo: 'sueldo', grupo: '04', concepto: 'Sueldos y salarios' },
  { campo: 'especie', grupo: '04', concepto: 'Retribución en especie' },
  { campo: 'indemnizaciones', grupo: '05', concepto: 'Indemnizaciones' },
  { campo: 'dietas', grupo: '06', concepto: 'Dietas' },
  { campo: 'aportaciones', grupo: '07', concepto: 'Aportaciones a sistemas de previsión social' },
  { campo: 'seguridadSocial', grupo: '08', concepto: 'Seguridad Social a cargo de la empresa' },
  { campo: 'mutua', grupo: '09', concepto: 'Mutualidades' },
]

const ultimoDia = (a: number, m: number) => `${a}-${String(m).padStart(2, '0')}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`
const MES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']

/**
 * Las anotaciones del personal en el libro de gastos: una por importe distinto de cero, el último día del mes. La retención
 * practicada al trabajador va en la del sueldo (columna Retención; el total es lo que cobra): no es gasto ni cambia la base.
 */
export function anotacionesPersonal(ps: readonly Personal[], desde: string, hasta: string): Anotacion[] {
  const fuera: Anotacion[] = []
  for (const p of ps) {
    const fecha = ultimoDia(p.ejercicio, p.mes)
    if (fecha < desde || fecha > hasta) continue
    for (const g of GRUPOS_PERSONAL) {
      const base = p[g.campo] as number
      if (!base) continue
      const retencion = g.campo === 'sueldo' ? p.cuotaIrpf : 0
      fuera.push({
        origen: 'personal', id: `personal:${p.id}:${g.campo}`, fecha, numero: '—', tercero: `Personal · ${MES[p.mes - 1]} ${p.ejercicio}${p.trabajadores ? ` · ${p.trabajadores} ${p.trabajadores === 1 ? 'trabajador' : 'trabajadores'}` : ''}`,
        nif: '', actividadId: p.actividadId, grupo: g.grupo, grupoDe: 'personal del mes', concepto: g.concepto, base, iva: 0, retencion, total: base - retencion,
      })
    }
  }
  return fuera
}

/** Lo que el personal suma en gastos (sin la retención, que no es gasto). */
export const gastoPersonal = (p: Personal) => GRUPOS_PERSONAL.reduce((s, g) => s + (p[g.campo] as number), 0)
