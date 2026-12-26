// src/modules/conta/renta/fiscales/pasar.ts
//
// REN22 (25/12) · Los datos de Hacienda, a la renta: por apartados, y solo donde no haya nada escrito o lo escrito viniera ya de Hacienda. Lo que ha
// puesto una persona del despacho manda. Un apartado queda mirado si Hacienda no deja en él nada por aclarar; lo demás, a `mirar`. Sin red.
import { APARTADOS, cuantosDe, errorIngresos, leerIngresos, SIN_INGRESOS, type Apartado, type DefApartado, type Ingresos } from '@/modules/conta/renta/prerenta/ingresos'
import type { PersonaRenta } from '@/modules/conta/renta/mesa/modelo'
import type { DatosFiscales, Mirar } from './aRenta'

/** De qué apartado es cada cosa por aclarar. Lo que no está aquí es de «otros»: así no se da por mirado lo que no se conoce. */
const DE_QUIEN: Record<string, Apartado | null> = {
  Hijos: null, 'Familia numerosa': null, 'Pago a cuenta sin ingresar': null, 'Cursos, conferencias u obras': 'trabajo',
  'Rentas vitalicias u otros rendimientos': 'bancos', 'Seguros de ahorro': 'bancos', 'Seguros, letras y bonos': 'bancos',
  'Casa alquilada': 'casas', 'Garaje o trastero': 'casas', 'Local alquilado': 'casas',
  'Planes de pensiones': 'planes', 'Cuotas a partidos': 'planes', 'Donativo prioritario': 'planes',
}
const apartadoDe = (m: Mirar): Apartado | null => (m.titulo in DE_QUIEN ? DE_QUIEN[m.titulo] : /fondo|acci|venta|transmisi|cripto|moneda/i.test(m.titulo) ? 'ventas' : 'otros')

const clavesDe = (a: DefApartado) => a.sueltos.map((c) => c.clave)
const trozo = (x: Ingresos, a: DefApartado) => JSON.stringify([clavesDe(a).map((k) => x.sueltos[k] ?? 0), a.lista ? x.listas[a.lista.clave] ?? [] : []])

/** Lo que Hacienda dice de una persona, con la forma de la ficha. Las pérdidas de hace más de cuatro años ya no se restan. */
export function ingresosDeHacienda(d: DatosFiscales): Ingresos {
  const x = leerIngresos(d.ingresos), vivas = x.listas.pendientes?.filter((f) => (f.ano as number) < d.ejercicio && (f.ano as number) >= d.ejercicio - 4)
  if (vivas?.length) x.listas.pendientes = vivas; else delete x.listas.pendientes
  return x
}

export interface Pasado { persona: PersonaRenta; /** Apartados puestos con lo de Hacienda. */ puestos: Apartado[]; /** Con otra cosa escrita a mano: no se tocan. */ distintos: Apartado[] }

/** `antes`: lo último que trajo Hacienda de esta persona, para distinguirlo de lo escrito a mano. */
export function pasarIngresos(p: PersonaRenta, d: DatosFiscales, antes: DatosFiscales | null, conConyuge: boolean): Pasado {
  const suyo = p.ingresos ?? SIN_INGRESOS, nuevo = ingresosDeHacienda(d), viejo = antes && ingresosDeHacienda(antes)
  const r: Ingresos = { visto: { ...suyo.visto }, sueltos: { ...suyo.sueltos }, listas: { ...suyo.listas }, aparte: suyo.aparte }
  const porAclarar = new Set(d.mirar.map(apartadoDe)), puestos: Apartado[] = [], distintos: Apartado[] = []
  for (const a of APARTADOS) {
    const igual = trozo(suyo, a) === trozo(nuevo, a), deHacienda = !!viejo && trozo(suyo, a) === trozo(viejo, a), hay = cuantosDe(nuevo, a) > 0
    if (igual) { if (!porAclarar.has(a.clave)) r.visto[a.clave] = true; continue }
    // Escrito a mano, o mirado y sin nada: manda el despacho.
    if (!deHacienda && (cuantosDe(suyo, a) > 0 || suyo.visto[a.clave])) { if (hay) distintos.push(a.clave); continue }
    for (const k of clavesDe(a)) { delete r.sueltos[k]; if (nuevo.sueltos[k]) r.sueltos[k] = nuevo.sueltos[k] }
    if (a.lista) { delete r.listas[a.lista.clave]; const l = nuevo.listas[a.lista.clave]; if (l) r.listas[a.lista.clave] = l }
    delete r.visto[a.clave]
    if (!porAclarar.has(a.clave)) r.visto[a.clave] = true
    puestos.push(a.clave)
  }
  const mal = errorIngresos(r, d.ejercicio, conConyuge)
  if (mal) throw new Error(`Lo de Hacienda no se puede pasar tal cual. ${mal}`)
  return { persona: { ...p, ingresos: r }, puestos, distintos }
}

const llano = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z ]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' ')

/** La familia entera: a cada declarante lo suyo, y los hijos y mayores que aún no estén. No quita a nadie ni cambia lo escrito. */
export function pasarALaFamilia(ps: readonly PersonaRenta[], de: ReadonlyMap<string, { datos: DatosFiscales; antes: DatosFiscales | null }>): { personas: PersonaRenta[]; puestos: number; nuevos: string[]; distintos: Apartado[] } {
  const conConyuge = ps.some((p) => p.papel === 'conyuge' && !p.fallecimiento), nuevos: string[] = [], distintos = new Set<Apartado>()
  let puestos = 0
  const personas = ps.map((p) => {
    const x = p.id ? de.get(p.id) : undefined
    if (!x) return p
    const r = pasarIngresos(p, x.datos, x.antes, conConyuge), t = x.datos.titular
    puestos += r.puestos.length
    r.distintos.forEach((a) => distintos.add(a))
    return { ...r.persona, nacimiento: p.nacimiento || t?.nacimiento || '', fallecimiento: p.fallecimiento || t?.fallecimiento || '', discapacidad: p.discapacidad ?? t?.discapacidad ?? null, comunidad: p.comunidad || t?.comunidad || '' }
  })
  const esta = (n: string, nacimiento: string | null) => personas.some((p) => llano(p.nombre) === llano(n) || (!!nacimiento && p.papel !== 'declarante' && p.papel !== 'conyuge' && p.nacimiento === nacimiento))
  for (const { datos } of de.values()) {
    for (const [papel, l] of [['descendiente', datos.hijos], ['ascendiente', datos.mayores]] as const) for (const h of l) {
      if (!h.nombre || (h.fallecimiento && h.fallecimiento < `${datos.ejercicio}-01-01`) || esta(h.nombre, h.nacimiento)) continue
      personas.push({ papel, nombre: h.nombre, nacimiento: h.nacimiento ?? '', fallecimiento: h.fallecimiento ?? '', discapacidad: h.discapacidad, comunidad: '' })
      nuevos.push(h.nombre)
    }
  }
  return { personas, puestos, nuevos, distintos: [...distintos] }
}

/** Lo que se dice al acabar (regla 8). */
export function resumenDe(x: { puestos: number; nuevos: readonly string[]; distintos: readonly Apartado[] }, porAclarar: number): string {
  const titulos = APARTADOS.filter((a) => x.distintos.includes(a.clave)).map((a) => `«${a.titulo}»`)
  return ['Datos de Hacienda traídos.', x.nuevos.length ? `Añadidos a su familia: ${x.nuevos.join(', ')}.` : null,
    titulos.length ? `No se ha tocado lo escrito en ${titulos.join(' y ')}: compáralo.` : null,
    porAclarar ? `${porAclarar === 1 ? 'Queda 1 cosa' : `Quedan ${porAclarar} cosas`} por aclarar.` : null].filter(Boolean).join(' ')
}
