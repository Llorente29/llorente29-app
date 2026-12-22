import { dejaMargenDeCargo } from '../../../../../../supabase/functions/_shared/cobro/diaSepa.ts'
// TE2 · «Trabajo extra»: lo que decide el formulario y la lista, sin React. El reparto es el mismo de conta_trabajo_extra_anadir (TE1):
// la base en N partes al céntimo y la última absorbe el resto (583,00 / 3 = 194,33 + 194,33 + 194,34).
export interface PlazoFila {
  id: string
  mes: string
  concepto: string
  plazo: number
  plazos: number
  baseCent: number
  totalCent: number
  estadoAprobacion: 'no_hace_falta' | 'pendiente' | 'aprobado' | 'rechazado'
  pausado: boolean
  anulado: boolean
  trabajoId: string | null
  pedidoPor: string | null
  partyId?: string
  servicioId: string | null
  forma?: 'cuota' | 'plazos' | 'aparte'
  medio?: 'domiciliacion' | 'enlace'
}

export interface Trabajo {
  clave: string
  trabajoId: string | null
  concepto: string
  plazos: PlazoFila[]
  totalCent: number
  estado: 'pendiente' | 'rechazado' | 'quitado' | 'pausado' | 'en_curso'
  pedidoPor: string | null
  partyId?: string
}

export function repartoPlazos(baseCent: number, n: number): number[] {
  const b = Math.floor(baseCent / n)
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? baseCent - b * (n - 1) : b))
}

export function mesesDesde(primerMes: string, n: number): string[] {
  const [a, m] = primerMes.split('-').map(Number)
  return Array.from({ length: n }, (_, i) => {
    const t = (a * 12 + (m - 1)) + i
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`
  })
}

export const totalConIvaCent = (baseCent: number, ivaPct: number): number => baseCent + Math.round((baseCent * ivaPct) / 100)

/** ¿Pedirá visto bueno? Solo donde hay aprobadores: «otro trabajo» o un total con IVA por encima del umbral (lo decide el servidor; esto solo avisa). */
export const pideVistoBueno = (servicioId: string | null, totalIvaCent: number, umbralCent: number, hayAprobadores: boolean): boolean =>
  hayAprobadores && (servicioId === null || totalIvaCent > umbralCent)

/** Une los plazos de un mismo trabajo; un cargo de antes (sin trabajo) es su propio trabajo de un plazo. */
export function agruparTrabajos(filas: readonly PlazoFila[]): Trabajo[] {
  const por = new Map<string, PlazoFila[]>()
  for (const f of filas) {
    const k = f.trabajoId ?? f.id
    por.set(k, [...(por.get(k) ?? []), f])
  }
  const fuera: Trabajo[] = []
  for (const [k, ps] of por) {
    const orden = [...ps].sort((a, b) => a.plazo - b.plazo || a.mes.localeCompare(b.mes))
    const vivos = orden.filter((p) => !p.anulado)
    const rechazado = orden.some((p) => p.estadoAprobacion === 'rechazado')
    const estado: Trabajo['estado'] = vivos.length === 0 ? (rechazado ? 'rechazado' : 'quitado')
      : vivos.some((p) => p.estadoAprobacion === 'pendiente') ? 'pendiente' : vivos.some((p) => p.pausado) ? 'pausado' : 'en_curso'
    fuera.push({ clave: k, trabajoId: orden[0].trabajoId, concepto: orden[0].concepto.replace(/ \(plazo \d+\/\d+\)$/, ''), plazos: orden,
      totalCent: vivos.reduce((t, p) => t + p.totalCent, 0), estado, pedidoPor: orden[0].pedidoPor, partyId: orden[0].partyId })
  }
  return fuera.sort((a, b) => (b.plazos[0]?.mes ?? '').localeCompare(a.plazos[0]?.mes ?? '') || a.concepto.localeCompare(b.concepto))
}

export const TEXTO_ESTADO: Record<Trabajo['estado'], string> = {
  pendiente: 'Espera visto bueno', rechazado: 'Rechazado', quitado: 'Quitado', pausado: 'En pausa (un plazo se devolvió)', en_curso: 'Apuntado',
}

export function textoPlazo(p: PlazoFila): string {
  if (p.anulado) return p.estadoAprobacion === 'rechazado' ? 'Rechazado' : 'Quitado'
  if (p.estadoAprobacion === 'pendiente') return 'Espera visto bueno'
  if (p.pausado) return 'En pausa'
  if (p.medio === 'enlace') return 'Se paga con su enlace'
  return p.forma === 'aparte' ? 'Con su propia nota' : 'Entra en la nota'
}

// ── TE3e · La nota propia de un trabajo extra («ahora, aparte» o por enlace) ──────────────────────────────────
export type EstadoNota = 'preparada' | 'emitida' | 'avisada' | 'enviada' | 'en_el_banco' | 'cobrada' | 'facturada' | 'devuelta' | 'retrocedida' | 'cancelada' | 'anulada'

export interface NotaExtra {
  id: string
  numero: string | null
  concepto: string
  totalCent: number
  medio: 'domiciliacion' | 'enlace'
  cargoEl: string | null
  estado: EstadoNota
  factura: string | null
  ultimo: string | null
}

export const TEXTO_NOTA: Record<EstadoNota, string> = {
  preparada: 'Sin emitir', emitida: 'Emitida, sin avisar', avisada: 'Avisada', enviada: 'Cargo en GoCardless', en_el_banco: 'En el banco', cobrada: 'Cobrada',
  facturada: 'Cobrada y facturada', devuelta: 'Devuelta', retrocedida: 'Retrocedida', cancelada: 'Cancelada', anulada: 'Anulada',
}

/** Lo que aún falta por hacer a mano con una nota. Por enlace, al avisar ya está todo: paga el cliente. */
export type Paso = 'emitir' | 'avisar' | 'cargar'
export function pasosDeCobro(n: Pick<NotaExtra, 'estado' | 'medio'>): Paso[] {
  const todos: Paso[] = n.medio === 'enlace' ? ['emitir', 'avisar'] : ['emitir', 'avisar', 'cargar']
  const desde = n.estado === 'preparada' ? 0 : n.estado === 'emitida' ? 1 : n.estado === 'avisada' ? 2 : null
  return desde === null ? [] : todos.slice(desde)
}

export const textoBotonCobro = (n: Pick<NotaExtra, 'estado' | 'medio'>): string =>
  n.medio === 'enlace' ? 'Enviar el enlace de pago' : n.estado === 'avisada' ? 'Crear el cargo' : 'Cobrar ahora'

export interface Respuesta { ok: boolean; texto: string; /** Salió un correo aunque algo fallara después: no se repite. */ salio?: boolean }
export interface Emitida { frase: string; cargoEl: string | null }
export interface OperacionesCobro {
  emitir(): Promise<Emitida>
  /** Los cerrojos del cargo, antes de avisar: no se anuncia a un cliente un cargo que no se podrá crear. */
  puedeCargar(): Promise<Respuesta>
  avisar(): Promise<Respuesta>
  cargar(cargoEl: string): Promise<Respuesta>
}

/**
 * «Cobrar ahora»: emitir → aviso → cargo, en orden y parando en el primer fallo. Siempre devuelve con contenido lo que ha pasado
 * y lo que no (regla 8): nunca hay cargo sin aviso antes.
 */
export async function cobrarNota(n: Pick<NotaExtra, 'estado' | 'medio' | 'numero' | 'cargoEl'>, op: OperacionesCobro): Promise<Respuesta> {
  const hecho: string[] = []
  let cargoEl = n.cargoEl
  const fin = (ok: boolean, texto: string, salio?: boolean): Respuesta => ({ ok, texto: [...hecho, texto].join(' '), ...(salio ? { salio } : {}) })
  const pasos = pasosDeCobro(n)
  if (n.medio === 'domiciliacion' && pasos.includes('avisar')) {
    try {
      const p = await op.puedeCargar()
      if (!p.ok) return p
    } catch (e) { return fin(false, `No se ha podido comprobar si se puede cargar, así que no se ha avisado: ${(e as Error).message}`) }
  }
  for (const paso of pasos) {
    try {
      if (paso === 'emitir') {
        const e = await op.emitir()
        cargoEl = e.cargoEl
        hecho.push(e.frase)
        continue
      }
      if (paso === 'cargar' && !cargoEl) return fin(false, 'La nota no tiene día de cargo: no se ha creado ningún cargo.')
      const r = paso === 'avisar' ? await op.avisar() : await op.cargar(cargoEl!)
      if (!r.ok) return fin(false, r.texto, r.salio)
      hecho.push(r.texto)
    } catch (e) {
      const que = paso === 'emitir' ? 'No consta que la nota se haya emitido' : paso === 'avisar' ? 'No se sabe si el aviso ha salido (míralo en Enviados antes de repetirlo)' : 'No se sabe si el cargo se ha creado (míralo en GoCardless; repetir no cobra dos veces)'
      return fin(false, `${que}: ${(e as Error).message}`)
    }
  }
  return { ok: true, texto: hecho.join(' ') }
}

/** Emitida o avisada con un día de cargo que ya no da margen: ni se avisa ni se carga; se quita y se apunta otra vez. */
export const cargoCaducado = (n: Pick<NotaExtra, 'estado' | 'medio' | 'cargoEl'>, hoy: string): boolean =>
  n.medio === 'domiciliacion' && (n.estado === 'emitida' || n.estado === 'avisada') && !!n.cargoEl && !dejaMargenDeCargo(hoy, n.cargoEl)

/** Lo que vuelve a deberse de los trabajos extra: los devueltos o retrocedidos. */
export const devueltoCent = (notas: readonly Pick<NotaExtra, 'estado' | 'totalCent'>[]): number =>
  notas.reduce((t, n) => t + (n.estado === 'devuelta' || n.estado === 'retrocedida' ? n.totalCent : 0), 0)

/** Una clave por intento de apuntar: la pantalla la guarda hasta que el apunte sale bien. */
export const claveNueva = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`)
