// tests/unit/modules/conta/crm/suspensionMotivo.test.ts
//
// SUS2 · Pedir motivo con un cliente suspendido: el texto del aviso, la marca de la tarea en pausa, los apuntes nuevos de
// la línea de tiempo y que el CHECK de la base y la pantalla dicen los mismos tipos. Datos inventados (T11).
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { enPausaPorImpago, textoAviso, textoMotivoApuntado, type SuspensionAPreguntar } from '@/modules/conta/crm/suspension/motivo'
import { nombreEvento, type EventoSuspension } from '@/modules/conta/crm/suspension/modelo'

vi.mock('@/modules/conta/services/bd', () => ({ rpc: vi.fn() }))

const n = (t: string) => t.replace(/\s/g, ' ')
const sus = (x: Partial<SuspensionAPreguntar>): SuspensionAPreguntar => ({
  suspension_id: 's1', cliente: 'Cliente Inventado SL', empresa: 'Gestoría Ejemplo', deuda_cent: 10600, desde_at: '2026-12-18T09:00:00Z', ...x,
})

describe('SUS2 · el aviso', () => {
  it('dice quién, cuánto debe y que se puede seguir con motivo', () => {
    expect(n(textoAviso('tarea', [sus({})]))).toBe('Cliente Inventado SL está suspendido por impago (debe 106 €). Puedes crear la tarea igual, pero escribe el motivo: queda en su línea de tiempo.')
    expect(textoAviso('etapa', [sus({ deuda_cent: 0 })])).toBe('Cliente Inventado SL está suspendido por impago. Puedes cambiarla de etapa igual, pero escribe el motivo: queda en su línea de tiempo.')
  })
  it('varios clientes (al presentar en lote) se cuentan y suman', () => {
    const t = n(textoAviso('presentar', [sus({}), sus({ suspension_id: 's2', cliente: 'Otro Inventado SL', deuda_cent: 5000 })]))
    expect(t).toBe('2 clientes están suspendidos por impago (deben 156 €). Puedes presentar igual, pero escribe el motivo: queda en su línea de tiempo.')
  })
  it('el mismo cliente en dos empresas es un cliente', () => {
    expect(n(textoAviso('tarea', [sus({}), sus({ suspension_id: 's2', empresa: 'Otra empresa' })]))).toMatch(/^Cliente Inventado SL está suspendido por impago \(debe 212 €\)/)
  })
  it('la confirmación dice dónde queda', () => {
    expect(textoMotivoApuntado(1)).toBe('El motivo queda en la línea de tiempo del cliente suspendido.')
    expect(textoMotivoApuntado(2)).toBe('El motivo queda en la línea de tiempo de los 2 clientes suspendidos.')
  })
})

describe('SUS2 · la tarea en pausa', () => {
  it('solo la que espera por impago', () => {
    expect(enPausaPorImpago({ estado: 'esperando', esperando_motivo: 'En pausa por impago' })).toBe(true)
    expect(enPausaPorImpago({ estado: 'esperando', esperando_motivo: 'Falta el DNI' })).toBe(false)
    expect(enPausaPorImpago({ estado: 'en_curso', esperando_motivo: null })).toBe(false)
  })
  it('el texto de la pausa es el mismo que escribe la base', () => {
    const sql = readFileSync('supabase/migrations/20261214T2141_sus2_pedir_motivo.sql', 'utf8')
    expect(sql).toContain("esperando_motivo = 'En pausa por impago'")
  })
})

describe('SUS2 · la línea de tiempo', () => {
  it('los tipos de la pantalla son los del CHECK de la base, y cada uno tiene nombre', () => {
    const sql = readFileSync('supabase/migrations/20261214T2142_sus2_pedir_motivo_comun.sql', 'utf8')
    const tipos = [...(sql.match(/check \(tipo in \(([^)]*)\)\)/)?.[1] ?? '').matchAll(/'([a-z_]+)'/g)].map((m) => m[1]) as EventoSuspension['tipo'][]
    expect(tipos).toEqual(['suspendido', 'avisado', 'reactivado', 'levantada', 'otra_suspension', 'motivo', 'tareas_pausa', 'tareas_vuelta'])
    for (const t of tipos) expect(nombreEvento(t)).toBeTruthy()
  })
})
