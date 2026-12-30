// src/modules/conta/prevenir/radar.ts
//
// SIM2 · Cartas parecidas: si el mismo organismo pregunta lo mismo a varios clientes, qué tienen en común los que la han recibido y quién más
// está igual sin haberla recibido. Sale de lo que ya hay en el buzón y en el simulacro. No lee nada ni manda nada.
import { faltan, llano, type Simulacro } from './comprobaciones'

/** Lo que hace falta de cada notificación del buzón. */
export interface Carta { id: string; party_id: string | null; cliente: string | null; organismo: string; tipo: string; asunto: string; detalle: string | null; puesta_at: string }
export interface Comun { clave: string; tienen: number }
export interface Parecido { s: Simulacro; coincide: string[] }
export interface Racha {
  id: string; organismo: string; tipo: string; tema: string; cartas: Carta[]
  /** Los clientes que la han recibido, una vez cada uno. */
  clientes: { party_id: string; nombre: string }[]
  /** Lo que comparten los que la han recibido y no es lo normal en los demás. */
  comunes: Comun[]
  /** Los que no la han recibido y comparten algo de eso, primero los que más. */
  otros: Parecido[]
}
export interface Radar { rachas: Racha[]; miradas: number; sinTema: number }

export const DIAS = 90
/** Los temas, por lo que dice el asunto. El primero que encaja. */
const TEMAS: readonly [string, RegExp][] = [
  ['Operaciones con terceros (347)', /\b347\b|operaciones con terceras/], ['Operaciones intracomunitarias (349)', /\b349\b|intracomunitari/],
  ['IVA', /\biva\b|valor anadido|\b303\b|\b390\b/], ['Retenciones', /retencion|\b1(11|15|80|90|93)\b/], ['Impuesto sobre Sociedades', /sociedades|\b20[02]\b/],
  ['Renta e IRPF', /\birpf\b|renta de las personas|declaracion de la renta|\b1(00|30|31)\b/], ['Alta y datos censales', /censal|\b03[67]\b/],
  ['Cuentas anuales', /cuentas anuales|deposito de cuentas/], ['Jornada, contratos y nóminas', /jornada|contrato|nomina|trabajador/],
  ['Cotización a la Seguridad Social', /cotizacion|\btc[12]\b|\brnt\b|\brlc\b/], ['Embargo a un tercero', /embargo de creditos|diligencia de embargo/],
]
const VACIAS = new Set(('a al ante con de del el en la las los por para que se su sus un una y o notificacion notificaciones comunicacion comunicaciones aviso electronica electronico agencia estatal administracion tributaria '
  + 'aeat tgss seguridad social tesoreria general requerimiento liquidacion provisional propuesta resolucion acto carta sin asunto numero num referencia expediente documento organismo').split(' '))

/** De qué va. Nulo si el asunto no lo dice: no se juntan cartas por «Notificación». */
export function tema(c: Pick<Carta, 'asunto' | 'detalle'>): string | null {
  const asunto = llano(c.asunto)
  // Un año no es un modelo: «ejercicio 2020» no es Sociedades.
  const limpio = (t: string) => t.replace(/\b20[1-3]\d\b/g, ' ')
  for (const t of [asunto, llano(c.detalle ?? '')]) for (const [nombre, re] of TEMAS) if (re.test(limpio(t))) return nombre
  const palabras = asunto.replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !VACIAS.has(w))
  if (palabras.length < 2) return null
  const t = palabras.slice(0, 5).join(' ')
  return `«${t}»`
}

const de = (s: Simulacro) => new Set(faltan(s).map((c) => c.clave))

/** Lo que tienen al menos la mitad (y dos) de los que la recibieron, y es más raro en los demás. Como mucho tres, lo más propio primero. */
export function enComun(dentro: readonly Simulacro[], fuera: readonly Simulacro[]): Comun[] {
  if (dentro.length < 2) return []
  const cuenta = (l: readonly Simulacro[]) => {
    const m = new Map<string, number>()
    for (const s of l) for (const k of de(s)) m.set(k, (m.get(k) ?? 0) + 1)
    return m
  }
  const a = cuenta(dentro), b = cuenta(fuera)
  return [...a].map(([clave, tienen]) => ({ clave, tienen, propio: tienen / dentro.length - (fuera.length ? (b.get(clave) ?? 0) / fuera.length : 0) }))
    .filter((x) => x.tienen >= 2 && x.tienen * 2 >= dentro.length && x.propio >= 0.2)
    .sort((x, y) => y.propio - x.propio || y.tienen - x.tienen || x.clave.localeCompare(y.clave)).slice(0, 3).map(({ clave, tienen }) => ({ clave, tienen }))
}

export function radar(cartas: readonly Carta[], simulacros: readonly Simulacro[], ahora: Date): Radar {
  const desde = ahora.getTime() - DIAS * 86_400_000
  const recientes = cartas.filter((c) => Date.parse(c.puesta_at) >= desde && c.party_id)
  const grupos = new Map<string, Racha>()
  let sinTema = 0
  for (const c of recientes) {
    const t = tema(c)
    if (!t) { sinTema++; continue }
    const id = [llano(c.organismo).trim(), c.tipo, t].join('|')
    const g = grupos.get(id) ?? { id, organismo: c.organismo, tipo: c.tipo, tema: t, cartas: [], clientes: [], comunes: [], otros: [] }
    g.cartas.push(c)
    if (!g.clientes.some((x) => x.party_id === c.party_id)) g.clientes.push({ party_id: c.party_id!, nombre: c.cliente ?? 'Cliente sin nombre' })
    grupos.set(id, g)
  }
  const rachas = [...grupos.values()].filter((g) => g.clientes.length >= 2).map((g) => {
    const tienen = new Set(g.clientes.map((x) => x.party_id))
    const mirados = simulacros.filter((s) => s.hecho_at && Object.keys(s.huecos).length)
    const fuera = mirados.filter((s) => !tienen.has(s.party_id))
    const comunes = enComun(mirados.filter((s) => tienen.has(s.party_id)), fuera)
    const otros = fuera.map((s) => { const k = de(s); return { s, coincide: comunes.filter((c) => k.has(c.clave)).map((c) => c.clave) } })
      .filter((x) => x.coincide.length).sort((x, y) => y.coincide.length - x.coincide.length || x.s.cliente.localeCompare(y.s.cliente, 'es'))
    return { ...g, cartas: [...g.cartas].sort((x, y) => y.puesta_at.localeCompare(x.puesta_at)), comunes, otros }
  }).sort((x, y) => y.clientes.length - x.clientes.length || y.cartas[0].puesta_at.localeCompare(x.cartas[0].puesta_at))
  return { rachas, miradas: recientes.length, sinTema }
}
