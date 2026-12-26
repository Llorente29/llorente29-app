// src/modules/conta/renta/presentar/deLaFicha.ts
//
// REN23 (25/12) · Del cálculo de una renta y de lo que dijo Hacienda, a lo que pide el fichero oficial (declaracion.ts). Las cifras salen del mismo
// cálculo que se le enseña al cliente; de Hacienda, solo quién es cada uno y los datos de sus casas. Lo que no case se queda sin poner, y entonces
// el fichero dice que falta: aquí no se inventa nada. Sin red ni pantalla.
import type { CalculoDeUno, CalculoPrerenta } from '@/modules/conta/renta/prerenta/modelo'
import type { PersonaRenta } from '@/modules/conta/renta/mesa/modelo'
import type { CasaFiscal, DatosFiscales, HijoFiscal } from '@/modules/conta/renta/fiscales/aRenta'
import { armarDeclaracion, type AlquilerDeclarado, type CasaDeclarada, type EntradaDeclaracion, type Declaracion, type Familiar, type Rentas, type Titular } from './declaracion'

export interface FichaParaPresentar {
  ejercicio: number; calculo: CalculoPrerenta
  yo: PersonaRenta; conyuge: PersonaRenta | null
  /** De su ficha de cliente: por si Hacienda no ha dado sus datos. */
  nif: string | null
  deHacienda: DatosFiscales | null; delConyuge: DatosFiscales | null
  /** De cada actividad de sus libros, por el orden en que se calcularon. */
  epigrafes: (string | null)[]
}

const llano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ')
/** El mismo, por su nombre en cualquier orden o por su fecha de nacimiento si solo hay uno con ella. */
function elMismo<T extends { nombre: string; nacimiento: string | null }>(p: PersonaRenta, l: readonly T[]): T | undefined {
  const mismos = l.filter((x) => llano(x.nombre) === llano(p.nombre)), nacidos = l.filter((x) => !!p.nacimiento && x.nacimiento === p.nacimiento)
  return mismos.length === 1 ? mismos[0] : nacidos.length === 1 ? nacidos[0] : undefined
}

const titularDe = (p: PersonaRenta, h: DatosFiscales | null, nif: string | null): Titular => ({
  nif: h?.titular?.nif || nif || '', nombre: h?.titular?.nombre || p.nombre, nacimiento: p.nacimiento || h?.titular?.nacimiento || '', sexo: h?.titular?.sexo ?? null,
  discapacidad: p.discapacidad, ayuda: h?.titular?.ayuda ?? false,
})
const casaDe = (c: CasaFiscal): CasaDeclarada => ({ referencia: c.referencia, direccion: `${c.direccion}, ${c.municipio}`, propiedad: c.propiedad, catastral: c.catastral })

/** Un alquiler con lo apuntado y con su casa en Hacienda, por la referencia; o, sin ella, la única alquilada que haya. Lo que falte se pide después. */
function alquilerDe(a: NonNullable<CalculoDeUno['alquileres']>[number], alquiladas: readonly CasaFiscal[]): AlquilerDeclarado | undefined {
  const h = a.referencia ? alquiladas.find((x) => x.referencia === a.referencia) : alquiladas.length === 1 ? alquiladas[0] : undefined
  if (!h?.compra?.fecha) return undefined
  const suya = (n: number) => Math.round((n * h.propiedad) / 100)
  return {
    ...casaDe(h), inquilinos: a.inquilinos, contrato: a.contrato ?? '', compra: h.compra.fecha, dias: a.dias, coste: suya(h.compra.coste + h.compra.mejoras), gastosDeCompra: suya(h.compra.gastos), construccion: suya(h.construccion),
    heredada: h.compra.heredada, gastos: { intereses: a.intereses, reparaciones: a.reparaciones, otros: a.gastos },
  }
}

/** Los meses de un hijo menor de tres años: del que nace al anterior a cumplirlos. */
function mesesDe(nacimiento: string, ejercicio: number): number[] {
  const [a, m] = nacimiento.split('-').map(Number)
  return Array.from({ length: 12 }, (_, i) => i + 1).filter((x) => { const van = (ejercicio - a) * 12 + x - m; return van >= 0 && van < 36 })
}
/** Hacienda pide qué meses son, y en la ficha está cuántos: se sabe cuando son todos los que puede tener. Si no, se pide. */
function maternidadDe(c: CalculoDeUno, hijos: readonly PersonaRenta[], ejercicio: number): EntradaDeclaracion['maternidad'] {
  const l = c.datos.maternidad ?? [], pequenos = hijos.filter((h) => h.nacimiento && mesesDe(h.nacimiento, ejercicio).length)
  if (!l.length || l.length !== pequenos.length || l.some((m) => m.alta)) return undefined
  // Cada fila, con el hijo que tenga justo esos meses.
  const quedan = [...l]
  return hijos.map((h) => {
    const meses = h.nacimiento ? mesesDe(h.nacimiento, ejercicio) : [], k = quedan.findIndex((m) => m.meses === meses.length && (!m.guarderia || m.guarderia.meses === meses.length))
    if (!meses.length || k < 0) return undefined
    const [m] = quedan.splice(k, 1)
    return { meses, ...(m.guarderia ? { guarderia: { gastos: m.guarderia.gastos, meses } } : {}) }
  }) as EntradaDeclaracion['maternidad']
}

function rentasDe(c: CalculoDeUno, h: DatosFiscales | null, epigrafes: (string | null)[]): Rentas {
  const habituales = (h?.casas ?? []).filter((x) => x.uso === 'habitual' && x.dias > 0), libres = (h?.casas ?? []).filter((x) => x.uso === 'disposicion')
  // Cada casa calculada, con la de Hacienda que tenga su mismo valor y sus mismos días. Si no la hay, se pide.
  const casas = (c.datos.inmueblesImputados ?? []).map((i) => {
    const k = libres.findIndex((x) => Math.abs(Math.round((x.catastral * x.propiedad) / 100) - i.valorCatastral) <= 1 && Math.min(365, x.dias) === i.dias)
    return k < 0 ? undefined : casaDe(libres.splice(k, 1)[0])
  })
  const dado = c.resultado['0723'], total = h?.ingresos.sueltos.donativos ?? 0
  return {
    // Los donativos entran con un segundo cálculo: aquí se ponen con lo demás que recibió.
    entrada: { ...c.entrada, ...(dado ? { '0723': dado } : {}) }, datos: c.datos, resultado: c.resultado, epigrafes, casas: casas as CasaDeclarada[], ventas: c.ventas, alquileres: c.alquileres?.map((a) => alquilerDe(a, (h?.casas ?? []).filter((x) => x.uso === 'alquilada'))),
    viviendaHabitual: habituales.length === 1 ? { ...casaDe(habituales[0]), habitual: Math.min(365, habituales[0].dias) } : null,
    hipoteca: h?.hipoteca ?? null,
    donativos: dado && total ? (h!.ingresos.sueltos.donativosFieles ? { ley49Repetido: total } : { ley49: total }) : null,
  }
}

export function declaracionDeLaFicha(f: FichaParaPresentar): Declaracion {
  const { calculo: c, deHacienda: h } = f, casado = h?.titular?.estadoCivil === 'casado'
  const hijos = c.hijos.map((p): Familiar => {
    const x: HijoFiscal | undefined = elMismo(p, h?.hijos ?? []), otro = x?.otro
    return { nif: x?.nif || undefined, nombre: x?.nombre || p.nombre, nacimiento: p.nacimiento, discapacidad: p.discapacidad, ayuda: x?.ayuda, deLosDos: x?.deLosDos ?? true, ...(otro ? { otro: { nif: otro.nif, nombre: otro.nombre, sexo: otro.sexo } } : {}) } as Familiar
  })
  const mayores = c.mayores.map((p): Familiar => { const x = elMismo(p, h?.mayores ?? []); return { nif: x?.nif, nombre: x?.nombre || p.nombre, nacimiento: p.nacimiento, discapacidad: p.discapacidad, ayuda: x?.ayuda, ...(x ? { convive: x.convive } : {}) } as Familiar })
  const d = armarDeclaracion({
    ...rentasDe(c.suyo, h, f.epigrafes), ejercicio: f.ejercicio, comunidad: c.comunidad, hijos, mayores, conjunta: c.conjunta, maternidad: maternidadDe(c.suyo, c.hijos, f.ejercicio),
    declarante: { ...titularDe(f.yo, h, f.nif), estadoCivil: h?.titular?.estadoCivil ?? null },
    // Separado o soltero no lleva cónyuge aunque en su familia haya alguien puesto.
    conyuge: f.conyuge && casado ? { ...titularDe(f.conyuge, f.delConyuge, null), ...(c.conyuge ? { rentas: rentasDe(c.conyuge, f.delConyuge, []) } : {}) } : null,
    numerosa: h?.numerosa ? { titulo: h.numerosa.titulo, especial: h.numerosa.especial, ascendientes: casado ? 2 : 1 } : null, todoElAnio: h?.todoElAnio ?? null, iban: h?.titular?.iban ?? null,
  })
  const faltan = [...d.faltan]
  if (!h) faltan.unshift('Traer sus datos de Hacienda')
  if (f.conyuge && h?.titular?.estadoCivil && !casado) faltan.push('Aclarar si está casado: en su familia hay cónyuge y Hacienda no lo tiene como casado')
  return faltan.length ? { xml: null, faltan, noCabe: d.noCabe } : d
}
