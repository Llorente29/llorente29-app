// src/modules/conta/renta/mesa/papeles.ts
//
// REN14 · Lo que el cliente ha contestado en el enlace de su renta, leído para el despacho: qué dice, qué se puede pasar a la renta y qué queda por
// apuntar a mano con sus papeles. Sin red ni pantalla (tests/unit/modules/conta/renta/papeles.test.ts).
// Lo que ya hay apuntado en la renta manda: aquí solo se rellena lo vacío, y lo que no cuadra se dice.
import { APARTADOS, cuantosDe, SIN_INGRESOS, type Ingresos } from '@/modules/conta/renta/prerenta/ingresos'
import { CIVILES, leerRespuestas, PREGUNTAS, VIVIENDAS, type Apartado, type ClavePapel, type Familiar, type Respuestas } from '../../../../../supabase/functions/_shared/renta/papeles.ts'
import { nombreComunidad } from './comunidades'
import { personaNueva, type Papel, type PersonaRenta } from './modelo'

export interface PapelSubido { id: string; pregunta: ClavePapel; nombre: string; tipo: string; bytes: number; ruta: string; subido_at: string; visto_at: string | null }
/** Lo que da conta_renta_enlace_ver. */
export interface EnlaceRenta {
  enlace: { token: string; creado_at: string; caduca_at: string; abierto_at: string | null; bloqueado_at: string | null; caducado: boolean } | null
  respuesta: { respuestas: unknown; enviado_at: string | null; guardado_at: string; revisado_at: string | null; revisado_por: string | null } | null
  papeles: PapelSubido[]
}
/** Una fila de conta_renta_enlaces. */
export interface ResumenEnlace { declaracion_id: string; caduca_at: string | null; abierto_at: string | null; bloqueado: boolean; enviado_at: string | null; revisado_at: string | null; papeles: number; sin_ver: number }
/** Ha mandado algo y nadie lo ha dado por revisado. */
export const porRevisar = (e: Pick<ResumenEnlace, 'enviado_at' | 'revisado_at'> | undefined) => !!e?.enviado_at && !e.revisado_at

/** La llave va detrás de la almohadilla: así no queda en ningún registro del servidor. */
export const urlPapeles = (origen: string, token: string) => `${origen}/mi-renta.html#${token}`
const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso))
export const mensajeParaCliente = (url: string, ejercicio: number, caduca: string) =>
  `Hola. Para preparar tu renta de ${ejercicio} necesitamos que contestes unas preguntas y nos subas tu documentación. Puedes hacerlo desde el móvil, con fotos, y no hace falta contraseña:\n\n${url}\n\nTe pedirá los cuatro últimos caracteres de tu DNI. Se va guardando solo, así que puedes hacerlo en varios ratos. El enlace vale hasta el ${dia(caduca)} y es solo para ti: no lo reenvíes.`

const llano = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim()
/** La misma persona: el mismo día de nacimiento y alguna palabra del nombre en común, o el mismo nombre. Dos gemelos nacen el mismo día. */
function esLaMisma(p: PersonaRenta, f: Familiar): boolean {
  const a = llano(p.nombre).split(' ').filter(Boolean), b = llano(f.nombre).split(' ').filter(Boolean)
  if (a.length === b.length && [...a].sort().join() === [...b].sort().join()) return !p.nacimiento || !f.nacimiento || p.nacimiento === f.nacimiento
  // El nombre de pila va delante o detrás de los apellidos según quién lo escriba: basta con que uno contenga al otro.
  const [corto, largo] = a.length < b.length ? [a, b] : [b, a]
  return !!p.nacimiento && p.nacimiento === f.nacimiento && corto.length > 0 && corto.every((x) => largo.includes(x))
}
const fechaES = (iso: string) => iso.split('-').reverse().join('/')
/** Cómo se llama cada apartado para el despacho. */
const TITULO: Readonly<Record<Apartado, string>> = { ...Object.fromEntries(PREGUNTAS.map((p) => [p.clave, p.titulo])) as Record<Apartado, string>, planes: 'Planes, donativos y gastos' }
const EN_FRASE: Readonly<Record<Apartado, string>> = { trabajo: 'sueldos, pensiones ni paro', bancos: 'bancos ni dividendos', casas: 'otras casas', ventas: 'ventas', planes: 'planes, donativos ni hipoteca antigua', otros: 'ayudas ni premios' }

export interface Pasado { personas: PersonaRenta[]; /** Lo que cambia en la renta, en frases. */ cambios: string[]; /** Lo que queda para una persona. */ aMano: string[] }

/** Lo que se puede pasar a la renta sin inventar nada: la familia que falta y los apartados que dice que no tiene. Los importes se apuntan con los papeles. */
export function pasarALaRenta(antes: readonly PersonaRenta[], x: unknown, ejercicio: number): Pasado {
  const r = leerRespuestas(x), cambios: string[] = [], aMano: string[] = []
  let ps = antes.map((p) => ({ ...p }))
  const yo = ps.find((p) => p.papel === 'declarante')
  if (!yo) return { personas: ps, cambios, aMano: ['Esta renta no tiene declarante: apúntalo en «La familia».'] }

  if (r.nacimiento) {
    if (!yo.nacimiento) { yo.nacimiento = r.nacimiento; cambios.push(`Nació el ${fechaES(r.nacimiento)}`) }
    else if (yo.nacimiento !== r.nacimiento) aMano.push(`Dice que nació el ${fechaES(r.nacimiento)} y en la renta pone ${fechaES(yo.nacimiento)}.`)
  }
  if (r.comunidad === 'foral') aMano.push('Vivía en Navarra o el País Vasco: esta renta no se hace aquí, va por su hacienda foral.')
  else if (r.comunidad) {
    if (!yo.comunidad) { yo.comunidad = r.comunidad; cambios.push(`Vivía en ${nombreComunidad(r.comunidad)}`) }
    else if (yo.comunidad !== r.comunidad) aMano.push(`Dice que vivía en ${nombreComunidad(r.comunidad)} y en la renta pone ${nombreComunidad(yo.comunidad)}.`)
  }

  const anadir = (papel: Papel, f: Familiar, como: string) => {
    const nombre = f.nombre.trim()
    if (!nombre) return
    const ya = ps.find((p) => p.papel === papel && esLaMisma(p, f))
    if (ya) { if (!ya.nacimiento && f.nacimiento) { ya.nacimiento = f.nacimiento; cambios.push(`${ya.nombre} nació el ${fechaES(f.nacimiento)}`) } return }
    ps = [...ps, { ...personaNueva(papel), nombre, nacimiento: f.nacimiento }]
    cambios.push(`${como}: ${nombre}${f.nacimiento ? ` (${fechaES(f.nacimiento)})` : ''}`)
  }
  const suConyuge = ps.find((p) => p.papel === 'conyuge')
  if (r.conyuge?.nombre.trim()) {
    if (!suConyuge || esLaMisma(suConyuge, r.conyuge)) anadir('conyuge', r.conyuge, 'Cónyuge')
    else aMano.push(`Dice que su cónyuge es ${r.conyuge.nombre.trim()} y en la renta está ${suConyuge.nombre || 'otra persona'}.`)
  } else if (r.civil && r.civil !== 'casado' && suConyuge && !suConyuge.fallecimiento) aMano.push(`En la renta tiene cónyuge (${suConyuge.nombre || 'sin nombre'}) y dice que está «${CIVILES.find((c) => c.clave === r.civil)!.nombre.toLowerCase()}».`)
  for (const h of r.hijos) anadir('descendiente', h, 'Hijo o hija')
  for (const m of r.mayores) anadir('ascendiente', m, 'Ascendiente a cargo')
  if (r.hijos.length && r.civil && r.civil !== 'casado') aMano.push('Tiene hijos y no está casado: mira con quién viven y si el otro progenitor también los declara.')
  if (r.discapacidad.trim()) aMano.push(`Discapacidad: ${r.discapacidad.trim()}. Apúntala en «La familia» con su certificado.`)
  if (r.vivienda === 'alquiler') aMano.push('Vive de alquiler: mira si le toca la deducción, en «Deducciones».')

  // Un apartado se da por mirado si dice que no lo tiene y no hay nada apuntado. Lo que sí tiene, o no sabe, se apunta con sus papeles.
  const conyuge = ps.find((p) => p.papel === 'conyuge' && !p.fallecimiento)
  const mirar = (p: PersonaRenta, a: Apartado): boolean => {
    const x: Ingresos = p.ingresos ?? SIN_INGRESOS, def = APARTADOS.find((d) => d.clave === a)!
    if (cuantosDe(x, def)) { aMano.push(`Dice que ${p.papel === 'conyuge' ? 'su cónyuge no tiene' : 'no tiene'} ${EN_FRASE[a]}, y en la renta hay algo apuntado.`); return false }
    if (x.visto[a]) return false
    p.ingresos = { ...x, visto: { ...x.visto, [a]: true } }
    return true
  }
  const sin: Record<'declarante' | 'conyuge', string[]> = { declarante: [], conyuge: [] }
  for (const { clave } of PREGUNTAS) {
    const q = r.apartados[clave]
    if (!q) continue
    if (q.quien === 'no' || q.quien === 'conyuge') { if (mirar(yo, clave)) sin.declarante.push(EN_FRASE[clave]) }
    if (conyuge && r.civil === 'casado' && (q.quien === 'no' || q.quien === 'yo')) { if (mirar(conyuge, clave)) sin.conyuge.push(EN_FRASE[clave]) }
    if (q.quien === 'no') continue
    const quien = q.quien === 'conyuge' ? ' (su cónyuge)' : q.quien === 'dos' ? ' (los dos)' : '', detalle = q.detalle.trim()
    aMano.push(`${TITULO[clave]}${quien}: ${q.quien === 'nose' ? 'no lo sabe, compruébalo con los datos de Hacienda' : 'apúntalo con sus documentos, en «Ingresos»'}.${detalle ? ` Dice: ${detalle}` : ''}`)
  }
  if (sin.declarante.length) cambios.push(`No tiene ${sin.declarante.join('; ')}`)
  if (sin.conyuge.length) cambios.push(`Su cónyuge no tiene ${sin.conyuge.join('; ')}`)
  if (r.aparte.trim()) aMano.push(`Añade: ${r.aparte.trim()}`)
  if (ps.some((p) => p.nacimiento > `${ejercicio}-12-31`)) aMano.push(`Hay alguien nacido después de ${ejercicio}: quítalo de la familia.`)
  return { personas: ps, cambios, aMano }
}

const QUIEN: Readonly<Record<string, string>> = { no: 'No', yo: 'Sí', conyuge: 'Sí, su cónyuge', dos: 'Sí, los dos', nose: 'No lo sabe' }
/** Lo contestado, para leerlo tal cual. */
export function loContestado(x: unknown): { que: string; dice: string }[] {
  const r: Respuestas = leerRespuestas(x), gente = (l: readonly Familiar[]) => l.map((f) => `${f.nombre.trim()}${f.nacimiento ? ` (${fechaES(f.nacimiento)})` : ''}`).join(', ')
  return [
    r.nacimiento ? { que: 'Nacimiento', dice: fechaES(r.nacimiento) } : null,
    r.comunidad ? { que: 'Vivía en', dice: r.comunidad === 'foral' ? 'Navarra o País Vasco' : nombreComunidad(r.comunidad)! } : null,
    r.vivienda ? { que: 'Su casa', dice: VIVIENDAS.find((v) => v.clave === r.vivienda)!.nombre.replace('Es mía', 'Es suya').replace('mi familia', 'su familia').replace('Pago', 'Paga') } : null,
    r.civil ? { que: 'Estado civil', dice: CIVILES.find((c) => c.clave === r.civil)!.nombre } : null,
    r.conyuge ? { que: 'Cónyuge', dice: gente([r.conyuge]) } : null,
    r.hijos.length ? { que: 'Hijos', dice: gente(r.hijos) } : null, r.mayores.length ? { que: 'Mayores a cargo', dice: gente(r.mayores) } : null,
    r.discapacidad.trim() ? { que: 'Discapacidad', dice: r.discapacidad.trim() } : null,
    ...PREGUNTAS.map((p) => { const q = r.apartados[p.clave]; return q ? { que: TITULO[p.clave], dice: `${QUIEN[q.quien]}${q.detalle.trim() ? `. ${q.detalle.trim()}` : ''}` } : null }),
    r.aparte.trim() ? { que: 'Algo más', dice: r.aparte.trim() } : null,
  ].filter((y): y is { que: string; dice: string } => !!y)
}
