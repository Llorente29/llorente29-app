// src/modules/conta/crm/suspension/modelo.ts
//
// SUS1 · Cliente suspendido en Sumied (PR 1 de 3). Lo que no necesita base ni navegador
// (tests/unit/modules/conta/crm/suspension.test.ts). Un cliente queda suspendido cuando sale la suspensión del servicio
// que confirma una persona (el día 18 de Anny, o el que diga la empresa); se levanta solo al pagar todo lo vencido, o a
// mano con el permiso «Levantar suspensión» y un motivo. La marca roja sale en la lista de clientes, en Ctrl K y en la
// bandeja. Nada se manda a ningún cliente desde aquí, ni se escribe en Bitrix24 (eso es el PR 3).

/** Un cliente suspendido, como lo da conta_clientes_suspendidos. */
export interface Suspendido {
  id: string
  party_id: string
  company_id: string
  cliente: string
  empresa: string | null
  deuda_cent: number
  deuda_al_suspender_cent: number
  desde_at: string
  quien: string | null
  recibo_id: string | null
  recibo_pago_id: string | null
  registros: string[]
  puedo_levantar: boolean
}

/** Un apunte de la línea de tiempo (conta_cliente_suspension_historial). */
export interface EventoSuspension {
  tipo: 'suspendido' | 'avisado' | 'reactivado' | 'levantada' | 'otra_suspension' | 'motivo' | 'tareas_pausa' | 'tareas_vuelta'
  texto: string
  quien: string | null
  cuando: string
  suspension_id: string
}

/** Para buscar rápido: por cliente (party) y por ficha del CRM (registro). Un cliente puede estarlo en dos empresas. */
export interface IndiceSuspendidos {
  porCliente: Map<string, Suspendido[]>
  porFicha: Map<string, Suspendido[]>
}

export function indexar(lista: readonly Suspendido[]): IndiceSuspendidos {
  const porCliente = new Map<string, Suspendido[]>()
  const porFicha = new Map<string, Suspendido[]>()
  const meter = (m: Map<string, Suspendido[]>, k: string, s: Suspendido) => {
    const v = m.get(k)
    if (!v) m.set(k, [s])
    else if (!v.some((x) => x.id === s.id)) v.push(s)
  }
  for (const s of lista) {
    meter(porCliente, s.party_id, s)
    for (const r of s.registros ?? []) meter(porFicha, r, s)
  }
  return { porCliente, porFicha }
}

export function eurosCent(cent: number): string {
  const n = (cent ?? 0) / 100
  return n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2, useGrouping: 'always' })
}

function fecha(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Europe/Madrid' })
}

/** La frase de la banda roja: qué pasa, cuánto debe hoy, desde cuándo y quién lo confirmó. */
export function fraseBanda(s: Suspendido): string {
  const debe = s.deuda_cent > 0 ? `debe ${eurosCent(s.deuda_cent)}` : 'ya no debe nada vencido (se reactivará al leer el banco)'
  const desde = fecha(s.desde_at)
  const quien = s.quien?.trim() ? `, lo confirmó ${s.quien.trim()}` : ''
  const emp = s.empresa?.trim() ? ` con ${s.empresa.trim()}` : ''
  return `Suspendido por impago${emp}: ${debe}. Desde el ${desde}${quien}.`
}

/** Una cuota de las que suman el «Debe» de la ficha. */
export interface CuotaDeLaFicha { empresaId?: string; importeCent: number; recargoCent?: number }

/**
 * CLI29 · La banda sale del último recibo guardado de la empresa que suspende; «Debe», de las cuotas de todas. Solo se llama «recargos» a lo que
 * lo es: si la banda es justo las cuotas de esa empresa más sus recargos. Si no cuadra así, se dice de dónde sale.
 */
function porQueDifiere(s: { deuda_cent: number; company_id?: string }, debe?: readonly CuotaDeLaFicha[]): string {
  if (!debe) return ''
  const suyas = debe.filter((d) => d.empresaId === s.company_id)
  const cent = suyas.reduce((t, d) => t + d.importeCent, 0), recargo = suyas.reduce((t, d) => t + (d.recargoCent ?? 0), 0)
  if (s.deuda_cent === cent) return ''
  return recargo > 0 && s.deuda_cent === cent + recargo ? ` con recargos (${eurosCent(cent)} sin ellos)` : ' según su último recibo'
}

/**
 * Ficha v4 · PR 2 · La frase de la banda en la ficha, la de la maqueta aprobada (en vez de la de SUS1, que sigue en Bandeja
 * y en el buscador): «Cliente suspendido desde el 12/11» y, debajo, «Motivo: impago · debe 370,00 € · lo suspendió Ana».
 * Solo se muestra: la suspensión no cambia.
 */
export function fraseFicha(s: Pick<Suspendido, 'desde_at' | 'deuda_cent' | 'quien' | 'empresa'> & { company_id?: string }, debe?: readonly CuotaDeLaFicha[]): { titulo: string; detalle: string } {
  const d = new Date(s.desde_at)
  const desde = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit' })
  const conRecargos = porQueDifiere(s, debe)
  const partes = ['Motivo: impago', s.deuda_cent > 0 ? `debe ${eurosCent(s.deuda_cent)}${conRecargos}` : 'ya no debe nada vencido (se reactivará al leer el banco)']
  if (s.empresa?.trim()) partes.push(`con ${s.empresa.trim()}`)
  if (s.quien?.trim()) partes.push(`lo suspendió ${s.quien.trim()}`)
  return { titulo: `Cliente suspendido${desde ? ` desde el ${desde}` : ''}`, detalle: partes.join(' · ') }
}

/** El chip corto de las listas. */
export function chipSuspendido(lista: readonly Suspendido[] | undefined): string | null {
  if (!lista?.length) return null
  const total = lista.reduce((t, s) => t + Math.max(0, s.deuda_cent), 0)
  return total > 0 ? `Suspendido · debe ${eurosCent(total)}` : 'Suspendido'
}

/** El motivo para levantar a mano: obligatorio, de 3 a 500 letras. null si vale; si no, lo que falta. */
export function errorMotivo(motivo: string): string | null {
  const t = motivo.trim()
  if (t.length < 3) return 'Escribe el motivo (al menos 3 letras): queda en la línea de tiempo del cliente.'
  if (motivo.length > 500) return 'El motivo es demasiado largo (500 letras como mucho).'
  return null
}

/** El enlace público de pago de un recibo (la misma página que el aviso: pagar.html?t=…). */
export function urlPago(origen: string, token: string): string {
  return `${origen.replace(/\/$/, '')}/pagar.html?t=${encodeURIComponent(token)}`
}

/** El icono de cada apunte de la línea de tiempo, en palabras para el lector de pantalla. */
export function nombreEvento(tipo: EventoSuspension['tipo']): string {
  switch (tipo) {
    case 'suspendido': return 'Suspendido'
    case 'avisado': return 'Avisado el equipo'
    case 'reactivado': return 'Reactivado al pagar'
    case 'levantada': return 'Levantada a mano'
    case 'otra_suspension': return 'Otra suspensión'
    case 'motivo': return 'Siguió con motivo'
    case 'tareas_pausa': return 'Tareas en pausa'
    case 'tareas_vuelta': return 'Tareas de vuelta'
  }
}
