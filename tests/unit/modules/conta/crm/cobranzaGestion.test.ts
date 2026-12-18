// tests/unit/modules/conta/crm/cobranzaGestion.test.ts
//
// CBV2 · Cobranza viva · El estado de cada fila se DERIVA de la deuda, el aviso, la suspensión y las gestiones apuntadas:
// cobrado > a suspensión > baja/moroso > justificante recibido > prometido > por reclamar. Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  diaDeMadrid, estadoDe, filasDeLista, textoDeGestionApuntada, type ClienteBase, type GestionBase, type ListaBase,
} from '@/modules/conta/crm/cobranza/modelo'

const HOY = '2027-01-08'
const cli = (o: Partial<ClienteBase> = {}): ClienteBase => ({
  party_id: 'p1', nombre: 'Cliente Inventado Uno SL', aviso: null, suspendido_desde: null, gestion: null, ...o,
})
const g = (o: Partial<GestionBase>): GestionBase => ({
  id: 'g' + Math.random().toString(36).slice(2, 8), party_id: 'p1', tipo: 'llamada', fecha_promesa: null, nota: null,
  at: '2027-01-05T10:00:00Z', autor: 'Responsable Inventada', archivo: null, ...o,
})
const estado = (debe: number, c: ClienteBase | undefined, h: GestionBase[]) => estadoDe(debe, c, h, HOY)

describe('CBV2 · estado derivado', () => {
  it('sin nada: por reclamar', () => {
    expect(estado(12100, cli(), []).estado).toBe('por_reclamar')
  })

  it('promesa con fecha de hoy en adelante: prometido, con su fecha', () => {
    const r = estado(12100, cli(), [g({ tipo: 'promesa', fecha_promesa: '2027-01-15' })])
    expect(r).toEqual({ estado: 'prometido', promesaIncumplida: null, promesaPara: '15/01' })
    expect(estado(12100, cli(), [g({ tipo: 'promesa', fecha_promesa: HOY })]).estado).toBe('prometido')
  })

  it('promesa vencida sin cobro: vuelve a por reclamar con «promesa incumplida dd/mm»', () => {
    const r = estado(12100, cli(), [g({ tipo: 'promesa', fecha_promesa: '2027-01-07' })])
    expect(r).toEqual({ estado: 'por_reclamar', promesaIncumplida: '07/01', promesaPara: null })
  })

  it('una promesa nueva tapa la incumplida (cuenta la última)', () => {
    const r = estado(12100, cli(), [
      g({ tipo: 'promesa', fecha_promesa: '2027-01-20', at: '2027-01-08T08:00:00Z' }),
      g({ tipo: 'promesa', fecha_promesa: '2027-01-02', at: '2027-01-01T08:00:00Z' }),
    ])
    expect(r.estado).toBe('prometido')
    expect(r.promesaIncumplida).toBeNull()
  })

  it('justificante recibido gana a prometido', () => {
    const r = estado(12100, cli(), [g({ tipo: 'promesa', fecha_promesa: '2027-01-15' }), g({ tipo: 'justificante' })])
    expect(r.estado).toBe('justificante')
  })

  it('baja/moroso (suspendido) gana a justificante y a prometido', () => {
    const r = estado(12100, cli({ suspendido_desde: '2026-12-20T10:00:00Z' }), [g({ tipo: 'justificante' }), g({ tipo: 'promesa', fecha_promesa: '2027-01-15' })])
    expect(r.estado).toBe('baja_moroso')
  })

  it('a suspensión: ya salió el último aviso y el servicio sigue sin suspender; gana a baja/moroso, justificante y prometido', () => {
    const c = cli({ aviso: { n: 3, de: 3, at: '2026-12-28T09:00:00Z' } })
    expect(estado(12100, c, [g({ tipo: 'justificante' })]).estado).toBe('a_suspension')
    expect(estado(12100, cli({ aviso: { n: 2, de: 3, at: '2026-12-20T09:00:00Z' } }), []).estado).toBe('por_reclamar')
    // ya suspendido: es baja/moroso, no «a suspensión»
    expect(estado(12100, cli({ aviso: { n: 3, de: 3, at: '2026-12-28T09:00:00Z' }, suspendido_desde: '2027-01-02T10:00:00Z' }), []).estado).toBe('baja_moroso')
  })

  it('cobrado (debe 0) gana a todo, aunque haya promesa vencida o aviso final', () => {
    const c = cli({ aviso: { n: 3, de: 3, at: '2026-12-28T09:00:00Z' }, suspendido_desde: '2027-01-02T10:00:00Z' })
    expect(estado(0, c, [g({ tipo: 'promesa', fecha_promesa: '2027-01-01' })])).toEqual({ estado: 'cobrado', promesaIncumplida: null, promesaPara: null })
  })

  it('«confirmar» es solo una marca: no cambia el estado', () => {
    expect(estado(12100, cli(), [g({ tipo: 'confirmado' })]).estado).toBe('por_reclamar')
  })
})

describe('CBV2 · la fila con sus gestiones', () => {
  const cuota = {
    gc_id: 'PM1', recibo_id: null, party_id: 'p1', cliente: 'Cliente Inventado Uno SL', codigo: null, mes: '2026-11', estado_gc: 'failed',
    fecha: '2026-11-05', devuelto_el: '2026-11-10', cent: 12100, motivo: 'Fondos insuficientes', concepto: null, pagado_por: null, pagado_el: null, correo: null,
  }
  const lista = (c: ClienteBase): ListaBase => ({
    tarea_id: 't1', mes: '2026-12', responsable: 'Responsable Inventada', abierta_el: '2026-12-31', hoy: HOY, cartera: 3,
    empresas: [{ company_id: 'e1', empresa: 'Empresa Inventada', hoy: HOY, cuotas: [cuota], cobros_sin_cuota: [] }], clientes: [c],
  })

  it('la última gestión es la más nueva entre la apuntada aquí y la nota de la ficha', () => {
    const nota = { tipo: 'nota' as const, texto: 'Pide factura.', at: '2027-01-03T10:00:00Z' }
    const [a] = filasDeLista(lista(cli({ gestion: nota })), [g({ tipo: 'promesa', fecha_promesa: '2027-01-15', at: '2027-01-05T10:00:00Z', nota: 'Paga el viernes' })])
    expect(a.gestion).toBe('Promesa de pago del 05/01 · para el 15/01: Paga el viernes')
    const [b] = filasDeLista(lista(cli({ gestion: { ...nota, at: '2027-01-07T10:00:00Z' } })), [g({ tipo: 'confirmado', at: '2027-01-05T10:00:00Z' })])
    expect(b.gestion).toBe('Nota del 07/01: Pide factura.')
  })

  it('el historial va por cliente y la más reciente primero; la empresa sale de la cuota', () => {
    const [f] = filasDeLista(lista(cli()), [
      g({ id: 'a', at: '2027-01-02T10:00:00Z' }), g({ id: 'b', at: '2027-01-06T10:00:00Z' }), g({ id: 'c', party_id: 'p9', at: '2027-01-07T10:00:00Z' }),
    ])
    expect(f.historial.map((x) => x.id)).toEqual(['b', 'a'])
    expect(f.empresaId).toBe('e1')
  })

  it('«cobro confirmado» se ve en la fila como marca', () => {
    const [f] = filasDeLista(lista(cli()), [g({ tipo: 'confirmado', at: '2027-01-06T23:30:00Z' })])
    expect(f.confirmadoEl).toBe('07/01') // 23:30 UTC ya es el día 7 en Madrid
    expect(f.estado).toBe('por_reclamar')
  })
})

describe('CBV2 · fechas en Madrid y frases', () => {
  it('un instante UTC se dice en el día de Madrid (regla 4)', () => {
    expect(diaDeMadrid('2027-01-06T23:30:00Z')).toBe('2027-01-07')
    expect(diaDeMadrid('2027-07-06T22:30:00Z')).toBe('2027-07-07')
  })
  it('la gestión en una línea: con el archivo si no hay nota', () => {
    expect(textoDeGestionApuntada(g({ tipo: 'justificante', archivo: { id: 'a', nombre: 'transferencia-inventada.pdf', ruta: 'x/y' } })))
      .toBe('Justificante subido del 05/01: transferencia-inventada.pdf')
  })
})
