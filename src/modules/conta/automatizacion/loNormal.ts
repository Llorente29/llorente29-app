// src/modules/conta/automatizacion/loNormal.ts
//
// AUT2 · Lo normal del despacho en «Qué hace Sumied solo»: qué le toca a cada empresa y qué cambiaría si lo siguiera. Puro: se prueba sin React ni base
// (tests/unit/modules/conta/automatizacion/loNormal.test.ts). Quien decide de verdad es la base (_conta_automatizacion_toca).

export interface LoNormal { autonomos: boolean; sociedades: boolean; quien: string | null; cuando: string | null }
export interface ComoEsta { solas: boolean; sigue: boolean; autonoma: boolean }

/** De partida, mientras el despacho no diga otra cosa: en un autónomo se guarda en los libros; en una sociedad se crean asientos. */
export const DE_PARTIDA = { autonomos: true, sociedades: false }
const SIN_AJUSTE: ComoEsta = { solas: false, sigue: false, autonoma: false }

export const comoSeLlama = (solas: boolean) => (solas ? 'Contabiliza lo seguro' : 'Solo prepara')
export const empresas = (n: number) => (n === 1 ? '1 empresa' : `${n} empresas`)
export const leToca = (n: Pick<LoNormal, 'autonomos' | 'sociedades'>, autonoma: boolean) => (autonoma ? n.autonomos : n.sociedades)

export type Fila<T> = T & { como: ComoEsta }
export function repartir<T extends { id: string }>(lista: readonly T[], como: ReadonlyMap<string, ComoEsta>): { siguen: Fila<T>[]; suyas: Fila<T>[] } {
  const filas = lista.map((e) => ({ ...e, como: como.get(e.id) ?? SIN_AJUSTE }))
  return { siguen: filas.filter((f) => f.como.sigue), suyas: filas.filter((f) => !f.como.sigue) }
}

/** Las que empezarían a contabilizar solas y las que dejarían de hacerlo si siguieran `n`. */
export function queCambia<T>(filas: readonly Fila<T>[], n: Pick<LoNormal, 'autonomos' | 'sociedades'>): { empiezan: Fila<T>[]; dejan: Fila<T>[] } {
  const cambian = filas.filter((f) => f.como.solas !== leToca(n, f.como.autonoma))
  return { empiezan: cambian.filter((f) => !f.como.solas), dejan: cambian.filter((f) => f.como.solas) }
}

const nombres = (xs: readonly { nombre: string }[]) => (xs.length <= 5 ? xs.map((x) => x.nombre).join(', ') : `${xs.slice(0, 5).map((x) => x.nombre).join(', ')} y ${xs.length - 5} más`)

/** Lo que va a pasar, antes de confirmar: una frase por cosa. */
export function enFrases(c: { empiezan: readonly { nombre: string }[]; dejan: readonly { nombre: string }[] }): string[] {
  const r: string[] = []
  const punto = (t: string) => (t.endsWith('.') ? t : `${t}.`)   // «…, S.L.» ya lleva el suyo
  if (c.empiezan.length) r.push(punto(`${empresas(c.empiezan.length)} ${c.empiezan.length === 1 ? 'empieza' : 'empiezan'} a contabilizar lo seguro, también lo que ya está por revisar: ${nombres(c.empiezan)}`))
  if (c.dejan.length) r.push(punto(`${empresas(c.dejan.length)} ${c.dejan.length === 1 ? 'pasa' : 'pasan'} a solo preparar: ${nombres(c.dejan)}`))
  return r.length ? r : ['No cambia lo que hace ninguna empresa.']
}
