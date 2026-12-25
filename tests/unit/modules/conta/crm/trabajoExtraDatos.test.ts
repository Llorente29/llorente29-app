// El mes elegido en pantalla tiene que llegar a la base: antes iba siempre null y un trabajo apuntado a final de mes caía en un mes ya cargado.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const llamadas: { fn: string; args: Record<string, unknown> }[] = []
vi.mock('@/lib/supabase', () => ({ supabase: {} }))
vi.mock('@/modules/conta/services/bd', () => ({
  hayBase: () => true, mensaje: (t: string) => t, tabla: () => { throw new Error('no se lee nada') },
  rpc: async (fn: string, args: Record<string, unknown>) => { llamadas.push({ fn, args }); return {} },
}))
const { apuntarTrabajoExtra } = await import('@/modules/conta/crm/clientes/ficha/datosTrabajoExtra')

const d = { empresa: 'e', partyId: 'p', servicioId: 's', concepto: 'Trabajo inventado', baseCent: 6000, plazos: 3, pedidoPor: '', clave: 'k', medio: 'domiciliacion' as const }
describe('apuntar un trabajo extra', () => {
  beforeEach(() => { llamadas.length = 0 })
  it('con la cuota y en plazos, manda el mes elegido', async () => {
    await apuntarTrabajoExtra({ ...d, forma: 'cuota', primerMes: '2027-01' })
    await apuntarTrabajoExtra({ ...d, forma: 'plazos', primerMes: '2027-02' })
    expect(llamadas.map((l) => [l.fn, l.args.p_forma, l.args.p_plazos, l.args.p_primer_mes])).toEqual([
      ['conta_trabajo_extra_apuntar', 'cuota', 1, '2027-01'], ['conta_trabajo_extra_apuntar', 'plazos', 3, '2027-02']])
  })
  it('«ahora, aparte» no lleva mes: la base lo rechazaría', async () => {
    await apuntarTrabajoExtra({ ...d, forma: 'aparte', primerMes: '2027-01' })
    expect(llamadas[0].args.p_primer_mes).toBeNull()
  })
})
