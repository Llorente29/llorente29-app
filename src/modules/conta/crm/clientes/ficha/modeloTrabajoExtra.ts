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
  return 'Entra en la nota'
}

/** Una clave por intento de apuntar: la pantalla la guarda hasta que el apunte sale bien. */
export const claveNueva = (): string => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `k${Date.now()}${Math.random().toString(36).slice(2)}`)
