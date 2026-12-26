// src/modules/conta/renta/prerenta/campo.ts
//
// REN12 (25/12) · Lo que las actividades en módulos no dicen en su modelo 131: dónde está el quiosco de prensa y, de agricultores, ganaderos y
// forestales, lo ingresado por producto. Se guarda con lo demás del declarante (apuntado.ts), en céntimos. Sin red ni pantalla.
import { calcularAgraria, INDICES_2026, type ActividadAgraria, type ProductoAgrario } from '@/modules/conta/renta/motor/agrarias'
import type { DatosModulos } from '@/modules/conta/estimacion/modulos'

export type Quiosco = NonNullable<DatosModulos['quiosco']>
export const QUIOSCOS: readonly { clave: Quiosco; nombre: string }[] = [
  { clave: 'madrid_barcelona', nombre: 'En Madrid o Barcelona' }, { clave: 'mas_de_100000', nombre: 'En otro municipio de más de 100.000 habitantes' }, { clave: 'resto', nombre: 'En un municipio más pequeño' },
]
export const nombreQuiosco = (q: Quiosco) => QUIOSCOS.find((x) => x.clave === q)!.nombre
export const EPIGRAFE_PRENSA = '659.4'
/** La división 0 del IAE es la ganadería independiente. Quien cultiva no paga IAE: su actividad no lleva epígrafe. */
export const esDelCampo = (epigrafe: string | null) => !epigrafe?.trim() || /^0/.test(epigrafe.trim())

export type Clase = 'agraria' | 'forestal' | 'mejillon'
const claseDelProducto = (p: ProductoAgrario): Clase => (p.startsWith('forestal') ? 'forestal' : p === 'mejillon' ? 'mejillon' : 'agraria')
/** Los bosques y el mejillón llevan sus propios índices: manda el primer producto. */
export const claseDe = (a: Pick<ActividadAgraria, 'productos'>): Clase => (a.productos.length ? claseDelProducto(a.productos[0].producto) : 'agraria')

type ClaveEuros = 'gasoleo' | 'fertilizantes' | 'amortizacion' | 'costePersonal' | 'reintegroSubvenciones' | 'gastosExtraordinarios'
type ClaveParte = 'arrendadas' | 'regadioElectrico'
type ClaveMarca = 'mediosAjenos' | 'piensosComprados' | 'ecologica' | 'joven' | 'planForestal'
export interface CampoAgrario<C extends string> { clave: C; texto: string; ayuda?: string; clases: readonly Clase[] }
const TODAS: readonly Clase[] = ['agraria', 'forestal', 'mejillon'], AGRARIA: readonly Clase[] = ['agraria']
export const EUROS_AGRARIOS: readonly CampoAgrario<ClaveEuros>[] = [
  { clave: 'gasoleo', texto: 'Gasóleo agrícola', ayuda: 'Lo comprado en el año, con factura', clases: AGRARIA }, { clave: 'fertilizantes', texto: 'Fertilizantes', ayuda: 'Lo comprado en el año, con factura', clases: AGRARIA },
  { clave: 'amortizacion', texto: 'Amortización del año', ayuda: 'De tractores, naves, plantaciones y demás bienes', clases: ['agraria', 'mejillon'] }, { clave: 'costePersonal', texto: 'Coste del personal', ayuda: 'Sueldos y Seguridad Social', clases: AGRARIA },
  { clave: 'reintegroSubvenciones', texto: 'Subvenciones devueltas', clases: TODAS }, { clave: 'gastosExtraordinarios', texto: 'Gastos extraordinarios', ayuda: 'Incendios, inundaciones y otros, comunicados a Hacienda', clases: TODAS },
]
export const PARTES_AGRARIAS: readonly CampoAgrario<ClaveParte>[] = [
  { clave: 'arrendadas', texto: 'Parte que viene de tierras arrendadas, en %', clases: AGRARIA }, { clave: 'regadioElectrico', texto: 'Parte que viene de regadío con electricidad, en %', clases: AGRARIA },
]
export const MARCAS_AGRARIAS: readonly CampoAgrario<ClaveMarca>[] = [
  { clave: 'mediosAjenos', texto: 'Solo usa medios de producción ajenos, sin contar el suelo', clases: AGRARIA }, { clave: 'piensosComprados', texto: 'Más de la mitad del pienso es comprado', clases: AGRARIA },
  { clave: 'ecologica', texto: 'Con certificado de agricultura ecológica', clases: AGRARIA }, { clave: 'joven', texto: 'Agricultor joven con explotación prioritaria, en sus cinco primeros años', clases: AGRARIA },
  { clave: 'planForestal', texto: 'Finca con plan de gestión forestal aprobado y corta a los 20 años o más', clases: ['forestal'] },
]
export const PRODUCTOS = Object.entries(INDICES_2026).map(([clave, x]) => ({ clave: clave as ProductoAgrario, nombre: x.nombre, seTransforma: x.transformacion !== null }))

const objeto = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {})
const entero = (x: unknown, max = Number.MAX_SAFE_INTEGER): x is number => typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= max
export const leerQuiosco = (x: unknown): Quiosco | null => QUIOSCOS.find((q) => q.clave === x)?.clave ?? null
/** Lo guardado, sin fiarse de su forma. Solo lo que vale para su clase: el gasóleo de un bosque no cuenta. */
export function leerAgrarias(x: unknown): ActividadAgraria[] {
  return (Array.isArray(x) ? x : []).flatMap((y) => {
    const o = objeto(y)
    const productos = (Array.isArray(o.productos) ? o.productos : []).flatMap((z) => {
      const q = objeto(z), t = PRODUCTOS.find((k) => k.clave === q.producto)
      return t && entero(q.ingresos) ? [{ producto: t.clave, ingresos: q.ingresos, ...(q.transformado === true && t.seTransforma ? { transformado: true } : {}) }] : []
    })
    if (!productos.length) return []
    const a: ActividadAgraria = { productos }, clase = claseDe(a)
    for (const c of EUROS_AGRARIOS) { const v = o[c.clave]; if (c.clases.includes(clase) && entero(v) && v > 0) a[c.clave] = v }
    for (const c of PARTES_AGRARIAS) { const v = o[c.clave]; if (c.clases.includes(clase) && entero(v, 100) && v > 0) a[c.clave] = v }
    for (const c of MARCAS_AGRARIAS) if (c.clases.includes(clase) && o[c.clave] === true) a[c.clave] = true
    if (clase === 'mejillon' && entero(o.bateas, 99) && o.bateas > 0) a.bateas = o.bateas
    return [a]
  })
}

/** Lo que impide guardarla; null si vale. */
export function errorAgraria(a: ActividadAgraria): string | null {
  if (!a.productos.length) return 'Pon al menos un producto con lo que ha ingresado.'
  if (new Set(a.productos.map((p) => claseDelProducto(p.producto))).size > 1) return 'Los bosques y el mejillón van en una explotación aparte.'
  try { calcularAgraria(a); return null } catch (x) { return (x as Error).message }
}
export const ingresosDelCampo = (as: readonly ActividadAgraria[]) => as.reduce((s, a) => s + a.productos.reduce((t, p) => t + p.ingresos, 0), 0)
