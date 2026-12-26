// C7b3 · La conversación del cobro: los correos (aviso de cargo, avisos de impagado, suspensión, factura) y las devoluciones del
// banco de un cliente, como momentos de su actividad en la ficha. Puro, sin pantalla ni base: lo lee datosConversacionCobro.ts.
import type { Momento } from '@/modules/conta/crm/clientes/ficha/modelo'

export interface EventoCobro { id: string; reciboId: string; tipo: string; texto: string; cuando: string; quien: string | null }
export interface AvisoCobro { id: string; reciboId: string; n: number; para: string | null; asunto: string | null; estado: string; creadoAt: string; quien: string | null }
export interface SuspensionCobro { id: string; reciboId: string; para: string | null; asunto: string | null; estado: string; creadoAt: string; quien: string | null }
export interface FacturaEnviada { id: string; invoiceId: string; para: string | null; asunto: string | null; creadoAt: string; quien: string | null }
export interface DatosConversacionCobro {
  /** reciboId → número de la nota (NC-…) o null si aún no tiene. */
  notas: ReadonlyMap<string, string | null>
  /** invoiceId → número de la factura. */
  facturas: ReadonlyMap<string, string>
  eventos: readonly EventoCobro[]
  avisos: readonly AvisoCobro[]
  suspensiones: readonly SuspensionCobro[]
  enviadas: readonly FacturaEnviada[]
}

/** Los eventos de la nota que cuentan en la conversación; el resto (emitida, enviado a GoCardless, cobrado…) ya está en la tarjeta. */
export const EVENTOS_EN_CONVERSACION = ['aviso_cargo', 'devuelto', 'cargo_extra', 'cargo_extra_movido', 'cargo_extra_quitado'] as const

const sinVacio = (s: string | null | undefined): string | null => (s && s.trim() ? s.trim() : null)
const juntar = (...xs: (string | null)[]): string | null => xs.filter(Boolean).join(' · ') || null

export function momentosDeCobro(d: DatosConversacionCobro): Momento[] {
  const nota = (reciboId: string) => d.notas.get(reciboId) ?? null
  const con = (n: string | null) => (n ? ` ${n}` : '')
  const out: Momento[] = []
  for (const e of d.eventos) {
    const n = nota(e.reciboId)
    const base = { id: `cobro:ev:${e.id}`, at: e.cuando, texto: sinVacio(e.texto), de: n ? `Cobro · ${n}` : 'Cobro' }
    if (e.tipo === 'aviso_cargo') out.push({ ...base, clase: 'conversacion', titulo: `Correo enviado: aviso de cargo${con(n)}` })
    else if (e.tipo === 'devuelto') out.push({ ...base, clase: 'conversacion', titulo: `Devuelto por el banco${con(n)}` })
    else if (e.tipo === 'cargo_extra_movido') out.push({ ...base, clase: 'cambio', titulo: 'Cargo extra pasado a otro mes' })
    else if (e.tipo === 'cargo_extra') out.push({ ...base, clase: 'cambio', titulo: `Cargo extra añadido${n ? ` a la nota ${n}` : ''}` })
    else if (e.tipo === 'cargo_extra_quitado') out.push({ ...base, clase: 'cambio', titulo: `Cargo extra quitado${n ? ` de la nota ${n}` : ''}` })
  }
  for (const a of d.avisos) {
    if (a.estado !== 'enviado') continue
    const n = nota(a.reciboId)
    out.push({ id: `cobro:aviso:${a.id}`, at: a.creadoAt, clase: 'conversacion', titulo: `Correo enviado: aviso ${a.n} de impagado${con(n)}`,
      texto: juntar(sinVacio(a.asunto), sinVacio(a.para), a.quien ? `de ${a.quien}` : null), de: n ? `Cobro · ${n}` : 'Cobro' })
  }
  for (const s of d.suspensiones) {
    if (s.estado !== 'enviado') continue
    const n = nota(s.reciboId)
    out.push({ id: `cobro:susp:${s.id}`, at: s.creadoAt, clase: 'conversacion', titulo: `Correo enviado: aviso de suspensión del servicio${con(n)}`,
      texto: juntar(sinVacio(s.asunto), sinVacio(s.para), s.quien ? `de ${s.quien}` : null), de: n ? `Cobro · ${n}` : 'Cobro' })
  }
  for (const f of d.enviadas) {
    const num = d.facturas.get(f.invoiceId) ?? null
    out.push({ id: `cobro:fac:${f.id}`, at: f.creadoAt, clase: 'conversacion', titulo: `Correo enviado: factura${con(num)}`,
      texto: juntar(sinVacio(f.asunto), sinVacio(f.para), f.quien ? `de ${f.quien}` : null), de: 'Facturación' })
  }
  return out
}
