// CLI29 · El «Debe» de la ficha es el de la lista, y quien paga por transferencia lo dice. Datos inventados.
import { describe, expect, it } from 'vitest'
import { cobraEnCorto, cobraEnPalabras } from '@/modules/conta/crm/clientes/modelo'
import { conLoQueDebe, devueltosDelCliente } from '@/modules/conta/crm/clientes/ficha/loQueDebe'
import { fraseFicha } from '@/modules/conta/crm/suspension/modelo'
import { debePorCliente } from '@/modules/conta/facturacion/recibos/teDeben'
import type { ModeloFicha } from '@/modules/conta/gestoria/g04/modelo'
import { clasificar, type CuotaDevuelta } from '../../../../../supabase/functions/_shared/cobros/impagados.ts'

const cuota = (gcId: string, cent: number, mas: Partial<CuotaDevuelta> = {}): CuotaDevuelta => ({
  gcId, reciboId: null, partyId: 'c1', cliente: 'Cliente Inventado', mes: '2026-11', estadoGc: 'failed', fecha: '2026-11-05', devueltoEl: null, cent, motivo: null, pagadoPor: null, pagadoEl: null, correo: null, ...mas,
})
const a = clasificar([cuota('PM1', 6050), cuota('PM2', 2420, { pagadoPor: 'banco' })], [], '2027-01-02')
const b = clasificar([cuota('deuda:1', 10000, { estadoGc: 'deuda_anterior', fecha: '2026-06-01' }), cuota('PM3', 500, { partyId: 'otro' })], [], '2027-01-02')
const porEmpresa = [{ empresaId: 'e1', cuotas: a }, { empresaId: 'e2', cuotas: b }]
const ficha = { fila: { debeCent: 99999, devuelto: true, devueltos: [], estado: { texto: 'Devuelto', detalle: 'x', tono: 'mal' }, aviso: { titulo: 'x', texto: 'x', accion: 'otra_via', boton: 'x' } } } as unknown as ModeloFicha

describe('CLI29 · Debe en la ficha', () => {
  it('suma todas las empresas y da lo mismo que la lista', () => {
    const m = conLoQueDebe(ficha, devueltosDelCliente(porEmpresa, 'c1'))
    const lista = (debePorCliente(a).get('c1') ?? 0) + (debePorCliente(b).get('c1') ?? 0)
    expect(m.fila.debeCent).toBe(16050)
    expect(m.fila.debeCent).toBe(lista)
    expect(m.fila.devueltos.map((d) => [d.id, d.empresaId, d.marcable])).toEqual([['deuda:1', 'e2', false], ['PM1', 'e1', true]])
  })
  it('sin nada que deber, no queda el aviso ni «Devuelto»', () => {
    const m = conLoQueDebe(ficha, [])
    expect([m.fila.debeCent, m.fila.devuelto, m.fila.estado.texto, m.fila.aviso]).toEqual([0, false, 'Al día', null])
  })
  it('la banda de suspensión solo llama recargos a los recargos', () => {
    const s = { desde_at: '2026-12-19T10:00:00Z', deuda_cent: 6250, quien: null, empresa: null, company_id: 'e1' }
    const debe = devueltosDelCliente(porEmpresa, 'c1')
    expect(fraseFicha(s, debe).detalle).toMatch(/debe 62,50\s€ con recargos \(60,50\s€ sin ellos\)/)
    expect(fraseFicha({ ...s, deuda_cent: 6050 }, debe).detalle).not.toMatch(/recargos|recibo/)
    expect(fraseFicha({ ...s, deuda_cent: 12100 }, debe).detalle).toContain('según su último recibo')
  })
})

describe('CLI29 · quién cobra', () => {
  it('por transferencia se dice, también en la columna estrecha', () => {
    const t = cobraEnPalabras(['APELLIDO, NOMBRE'], true)
    expect(t).toBe('APELLIDO, NOMBRE · transferencia')
    expect(cobraEnCorto({ cobra: t })).toBe('Nombre · transf.')
    expect(cobraEnCorto({ cobra: cobraEnPalabras(['APELLIDO, NOMBRE']) })).toBe('Nombre')
  })
})
