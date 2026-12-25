// CAN1 · «Volver a cobrar» una nota cuyo cargo se canceló en GoCardless (supabase/functions/conta-cobro/reabrir.ts): solo se toca la nota si GoCardless
// dice, en vivo, que ESE cargo está cancelado; y nunca se crea un cargo. Datos e identificadores inventados.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { volverACobrar } from '../../../../../supabase/functions/conta-cobro/reabrir'

const CX = { entorno: 'pruebas' as const, base: 'https://gc.invalid', cabeceras: { Authorization: 'Bearer inventado' } }
const NOTA = { id: 'n1', numero: 'NC-2027-00001', estado: 'cancelado', entorno: 'pruebas', gc_cobro_id: 'PM1' }

function montar(nota: Record<string, unknown> | null, respuesta: { status: number; cuerpo: unknown }) {
  const rpc = vi.fn(async () => ({ data: { id: 'n1', numero: 'NC-2027-00001', intento: 1, cobrar_cent: 5300, mes: '2027-01' }, error: null as { message: string } | null }))
  const filtros: [string, unknown][] = []
  const q = { select: () => q, eq: (c: string, v: unknown) => { filtros.push([c, v]); return q }, maybeSingle: async () => ({ data: nota, error: null }) }
  const red = vi.fn(async (_url: string, _o?: RequestInit) => new Response(JSON.stringify(respuesta.cuerpo), { status: respuesta.status }))
  vi.stubGlobal('fetch', red)
  return { admin: { from: () => q, rpc }, rpc, red, filtros }
}
const pago = (status: string, id = 'PM1') => ({ status: 200, cuerpo: { payments: { id, status, charge_date: '2027-01-04' } } })
afterEach(() => vi.unstubAllGlobals())

describe('CAN1 · volver a cobrar', () => {
  it('cancelado en GoCardless: la nota vuelve a estar por enviar, y se dice que aún no hay cargo', async () => {
    const m = montar(NOTA, pago('cancelled'))
    const r = await volverACobrar(m.admin, 'e1', 'n1', CX, 'Persona Prueba')
    expect(r.status).toBe(200)
    expect(r.body.frase).toBe('La nota NC-2027-00001, de 53,00 €, vuelve a estar por enviar. Aún no se ha creado ningún cargo: márcala y pulsa «Enviar el cobro».')
    expect(m.rpc).toHaveBeenCalledExactlyOnceWith('conta_cobro_reabrir_cancelado', { p_recibo: 'n1', p_gc_cobro: 'PM1', p_por_name: 'Persona Prueba' })
    expect(m.filtros).toEqual([['id', 'n1'], ['company_id', 'e1']])
    // Una sola lectura: ni crea ni cancela nada allí.
    expect(m.red).toHaveBeenCalledTimes(1)
    expect(m.red.mock.calls[0][0]).toBe('https://gc.invalid/payments/PM1')
    expect(m.red.mock.calls[0][1]?.method ?? 'GET').toBe('GET')
  })
  it.each(['pending_submission', 'submitted', 'confirmed', 'paid_out', 'failed', 'charged_back', 'pending_customer_approval', 'customer_approval_denied', 'otro_estado'])('en GoCardless está «%s»: no se toca nada, aunque Sumied diga cancelado', async (estado) => {
    const m = montar(NOTA, pago(estado))
    const r = await volverACobrar(m.admin, 'e1', 'n1', CX, 'Persona Prueba')
    expect(r.status).toBe(409)
    expect(String(r.body.error)).toContain('no está cancelado en GoCardless')
    expect(m.rpc).not.toHaveBeenCalled()
  })
  it('GoCardless no contesta, o contesta por otro cargo: no se toca nada', async () => {
    for (const x of [{ status: 500, cuerpo: {} }, { status: 404, cuerpo: {} }, pago('cancelled', 'PM2')]) {
      const m = montar(NOTA, x)
      expect((await volverACobrar(m.admin, 'e1', 'n1', CX, 'P')).status).toBe(502)
      expect(m.rpc).not.toHaveBeenCalled()
    }
  })
  it('la nota no está, no tiene un cargo cancelado o es de la otra cuenta: ni se pregunta a GoCardless', async () => {
    for (const [nota, status] of [[null, 404], [{ ...NOTA, estado: 'enviado' }, 409], [{ ...NOTA, gc_cobro_id: null }, 409], [{ ...NOTA, entorno: 'real' }, 409]] as const) {
      const m = montar(nota, pago('cancelled'))
      expect((await volverACobrar(m.admin, 'e1', 'n1', CX, 'P')).status).toBe(status)
      expect(m.red).not.toHaveBeenCalled()
      expect(m.rpc).not.toHaveBeenCalled()
    }
  })
  it('la base dice que no: sale su porqué', async () => {
    const m = montar(NOTA, pago('cancelled'))
    m.rpc.mockResolvedValueOnce({ data: null as never, error: { message: 'La nota ya no tiene ese cargo: actualiza la página.' } })
    expect(await volverACobrar(m.admin, 'e1', 'n1', CX, 'P')).toEqual({ status: 409, body: { error: 'La nota ya no tiene ese cargo: actualiza la página.' } })
  })
})
