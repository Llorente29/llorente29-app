// FD6 · Columna derecha de la ficha: lo que sugiere, lo que cuenta de Bitrix24 y las lecturas, con `tabla` simulado que devuelve
// filas DISTINTAS por tabla (cada una tiene que caer en su campo). Nombres entre comillas comprobados contra las migraciones
// (regla 40). Datos inventados (T11).
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { fraseBitrix, relacionesPorResolver, resumenBitrix, sugeridas, tareasAbiertas, vencida, diaMadrid } from '@/modules/conta/crm/clientes/ficha/modeloLado'

const pedidas: { t: string; sel?: string; filtros: string[] }[] = []
const FILAS: Record<string, unknown[]> = {
  party: [{ id: 'p1', name: 'Cliente Prueba, S.L.' }],
  conta_crm_cliente_estado: [{ party_id: 'p1', estado: 'activo' }],
  conta_crm_fuente: [{ tipo: 'company', externo_id: '412', borrado_externo_at: null }, { tipo: 'deal', externo_id: '9', borrado_externo_at: null }],
  conta_crm_duplicado: [],
  conta_crm_cliente_nota: [{ id: 'n1', texto: 'nota' }],
  conta_crm_tarea: [{ id: 't1', titulo: 'Llamar', responsable_id: 'u1' }],
  conta_crm_registro: [],
  conta_crm_bitrix_crudo: [
    { tipo: 'company', bitrix_id: '412', modificado_bitrix: '2026-09-03T22:30:00Z' },
    { tipo: 'company', bitrix_id: '999', modificado_bitrix: '2026-12-01T10:00:00Z' },
  ],
}
function consulta(t: string) {
  const reg = { t, sel: undefined as string | undefined, filtros: [] as string[] }
  pedidas.push(reg)
  const q: Record<string, unknown> = {}
  for (const m of ['eq', 'in', 'is', 'not', 'or', 'order', 'limit']) q[m] = (...a: unknown[]) => { if (m === 'eq' || m === 'in') reg.filtros.push(`${m}:${String(a[0])}`); return q }
  q.select = (s: string) => { reg.sel = s; return q }
  q.maybeSingle = async () => ({ data: (FILAS[t] ?? [])[0] ?? null, error: null })
  q.then = (ok: (v: unknown) => unknown) => ok({ data: FILAS[t] ?? [], error: null, count: (FILAS[t] ?? []).length })
  return q
}
// Ficha v4 · PR 2: sin conta_crm_ficha_primera (PGRST202), la ficha lee como antes, tabla a tabla: es lo que se prueba aquí.
vi.mock('@/modules/conta/services/bd', () => ({ tabla: (n: string) => consulta(n), mensaje: (x: string) => x, rpc: vi.fn(async () => { throw new Error('PGRST202 Could not find the function public.conta_crm_ficha_primera') }) }))
const { leerFicha360, leerUltimoCambioBitrix } = await import('@/modules/conta/crm/clientes/ficha/api')

const hoy = '2026-12-17'
const base = { revisar: false, revisarPorque: null, devueltos: 0, activas: 1, proximo: null, relaciones: 0, abiertas: [], hoy }

describe('FD6 · sugeridas', () => {
  it('sale de lo que ya calcula la ficha y como mucho 3, por urgencia', () => {
    const s = sugeridas({ ...base, devueltos: 2, revisar: true, revisarPorque: 'Sin NIF', activas: 0, relaciones: 1 })
    expect(s.map((x) => x.clave)).toEqual(['devueltos', 'revisar', 'sin-cobro'])
    expect(s[0].titulo).toBe('Reclamar 2 recibos devueltos')
    expect(s[1].porque).toBe('Sin NIF')
  })
  it('el próximo cobro cercano propone la tarea con su fecha; uno lejano o pasado, no', () => {
    expect(sugeridas({ ...base, proximo: { fecha: '2026-12-20', importe: 10, siguiente: null, cuantos: 1 } })[0]).toMatchObject({ clave: 'proximo-cobro', vence: '2026-12-20', titulo: 'Revisar el cobro del 20 dic' })
    expect(sugeridas({ ...base, proximo: { fecha: '2027-01-20', importe: 10, siguiente: null, cuantos: 1 } })).toEqual([])
    expect(sugeridas({ ...base, proximo: { fecha: '2026-12-10', importe: 10, siguiente: null, cuantos: 1 } })).toEqual([])
  })
  it('lo que ya es tarea abierta no se vuelve a proponer; sin nada que decir, nada', () => {
    expect(sugeridas({ ...base, devueltos: 1, abiertas: ['reclamar el recibo devuelto'] })).toEqual([])
    expect(sugeridas({ ...base, activas: null, devueltos: null })).toEqual([])
  })
  it('solo cuentan las relaciones por decidir', () => {
    expect(relacionesPorResolver([{ clase: 'confirmar' }, { clase: 'revisar' }, { clase: 'relacion' }])).toBe(2)
  })
})

describe('FD6 · tareas y fechas en Madrid', () => {
  it('abiertas por fecha de vencimiento, sin fecha al final, sin hechas ni canceladas', () => {
    const t = (id: string, vence: string | null, estado: string | null = null, hecha: string | null = null) => ({ id, registro_id: null, titulo: id, vence_at: vence, estado, hecha_at: hecha })
    expect(tareasAbiertas([t('c', null), t('b', '2026-12-20T10:00:00Z'), t('a', '2026-12-18T10:00:00Z'), t('x', null, 'hecha'), t('y', null, 'cancelada'), t('z', null, null, '2026-12-01T00:00:00Z')]).map((x) => x.id)).toEqual(['a', 'b', 'c'])
  })
  it('vencida y día se miran en Madrid, no en UTC', () => {
    expect(diaMadrid('2026-09-03T22:30:00Z')).toBe('4 sep')
    expect(vencida('2026-12-16T23:30:00Z', new Date('2026-12-17T10:00:00Z'))).toBe(false) // 17 dic en Madrid: hoy, no vencida
    expect(vencida('2026-12-16T10:00:00Z', new Date('2026-12-17T10:00:00Z'))).toBe(true)
  })
})

describe('FD6 · En Bitrix24', () => {
  it('«Empresa N · N trámites · N negociación» con lo vivo (lo borrado allí no cuenta)', () => {
    const r = resumenBitrix([{ tipo: 'company', externo_id: '412', borrado_externo_at: null }, { tipo: 't1032', externo_id: '1', borrado_externo_at: null }, { tipo: 't170', externo_id: '2', borrado_externo_at: null },
      { tipo: 't170', externo_id: '3', borrado_externo_at: '2026-11-01T00:00:00Z' }, { tipo: 'deal', externo_id: '9', borrado_externo_at: null }, { tipo: 'contact', externo_id: '5', borrado_externo_at: null }])
    expect(fraseBitrix(r)).toBe('Empresa 412 · 2 trámites · 1 negociación')
    expect(resumenBitrix([]).hay).toBe(false)
  })
})

describe('FD6 · lecturas (cada tabla cae en su campo)', () => {
  it('leerFicha360 trae las tareas de su tabla, con el responsable, y todo filtrado por cuenta', async () => {
    pedidas.length = 0
    const d = await leerFicha360('cta', 'p1')
    expect(d.tareas[0]).toMatchObject({ id: 't1', responsable_id: 'u1' })
    expect(d.fuentes.map((f) => f.tipo)).toEqual(['company', 'deal'])
    expect(d.party?.name).toBe('Cliente Prueba, S.L.')
    expect(d.notas[0].id).toBe('n1')
    expect(pedidas.find((p) => p.t === 'conta_crm_tarea')?.sel).toContain('responsable_id')
    for (const p of pedidas) expect(p.filtros, p.t).toContain('eq:account_id')
  })
  it('leerUltimoCambioBitrix devuelve el cambio de SUS fichas vivas, no el de otras', async () => {
    pedidas.length = 0
    const v = await leerUltimoCambioBitrix('cta', [{ tipo: 'company', externo_id: '412', borrado_externo_at: null }])
    expect(v).toBe('2026-09-03T22:30:00Z')
    expect(pedidas.map((p) => p.t)).toEqual(['conta_crm_bitrix_crudo'])
    expect(pedidas[0].filtros).toContain('eq:account_id')
    expect(await leerUltimoCambioBitrix('cta', [{ tipo: 'company', externo_id: '412', borrado_externo_at: '2026-11-01T00:00:00Z' }])).toBeNull()
  })
})

describe('FD6 · regla 40: lo que se lee existe en las migraciones', () => {
  const sql = readdirSync('supabase/migrations').map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n')
  it.each(['conta_crm_tarea', 'conta_crm_fuente', 'conta_crm_bitrix_crudo', 'conta_crm_bitrix_copia'])('tabla %s', (t) => { expect(sql).toMatch(new RegExp(`create table if not exists public\\.${t}\\b`)) })
  it.each(['tipo', 'bitrix_id', 'modificado_bitrix'])('columna conta_crm_bitrix_crudo.%s', (c) => { expect(sql.match(/create table if not exists public\.conta_crm_bitrix_crudo \([\s\S]*?\n\);/)![0]).toContain(`  ${c} `) })
  it('responsable_id y party_id de conta_crm_tarea', () => { expect(sql).toMatch(/conta_crm_tarea[\s\S]*responsable_id uuid/); expect(sql).toMatch(/conta_crm_tarea add column if not exists party_id/) })
  it('no se crea ni se lee la tabla de responsables (FD10)', () => { expect(readFileSync('src/modules/conta/crm/clientes/ficha/LadoFicha.tsx', 'utf8')).not.toContain('conta_crm_cliente_responsable') })
})
