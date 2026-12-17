// FD11 · Trámites: el modelo (sin red ni pantalla). Datos inventados (T11). Nombres de tabla y columna entre comillas
// comprobados contra supabase/migrations/20261210T1830_crm01_nucleo.sql (regla 40).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  contarTramites, esTramite, filtrarTramites, fraseTramites, lineaParado, lineaPaso, tramitesDe, type ExtraRegistro, type PasoEmbudo,
} from '@/modules/conta/crm/clientes/ficha/modeloTramites'
import type { FilaRegistro } from '@/modules/conta/crm/clientes/ficha/modelo'

const AHORA = new Date('2026-12-17T10:00:00Z')
const reg = (id: string, ext: string | null, o: Partial<FilaRegistro> = {}): FilaRegistro => ({
  id, externo_id: ext, externo_url: null, titulo: `Trámite ${id}`, importe: null, paso_desde: '2026-12-01T10:00:00Z', creado_at: null, archivado_at: null,
  embudo: { nombre: 'Cierre anual' }, paso: { nombre: 'Preparar', orden: 2, cierre: null }, ...o,
})
const paso = (id: string, orden: number, o: Partial<PasoEmbudo> = {}): PasoEmbudo => ({ id, embudo_id: 'e1', nombre: `Paso ${orden}`, orden, dias_max: null, cierre: null, ...o })
const PASOS = [paso('s1', 1), paso('s2', 2, { dias_max: 10 }), paso('s3', 3), paso('s4', 4, { cierre: 'ganado' })]
const EXTRA: ExtraRegistro[] = [
  { id: 'r1', embudo_id: 'e1', paso_id: 's2', responsable_id: 'u1' },
  { id: 'r2', embudo_id: 'e1', paso_id: 's4', responsable_id: null },
  { id: 'r3', embudo_id: null, paso_id: null, responsable_id: null },
]

describe('FD11 · trámites', () => {
  it('solo reconoce las fichas de proceso «tNNN:id» de Bitrix24', () => {
    expect(esTramite(reg('a', 't1032:55'))).toBe(true)
    expect(esTramite(reg('a', 'deal:7'))).toBe(false)
    expect(esTramite(reg('a', null))).toBe(false)
    expect(tramitesDe([reg('r1', 'deal:1'), reg('r2', null)], EXTRA, PASOS, AHORA)).toEqual([])
  })
  it('paso N de M, parado con el límite del paso y abiertos primero', () => {
    const ts = tramitesDe([reg('r2', 't170:2', { paso_desde: '2026-03-01T10:00:00Z' }), reg('r1', 't1032:1')], EXTRA, PASOS, AHORA)
    expect(ts.map((t) => t.id)).toEqual(['r1', 'r2'])
    const [a, h] = ts
    expect(lineaPaso(a)).toBe('Paso 2 de 4 · Paso 2')
    expect(a.dias).toBe(16)
    expect(a.parado).toBe(true)
    expect(lineaParado(a)).toBe('Parado: 16 días en este paso (límite 10)')
    expect(h.estado).toBe('hecho')
    expect(h.progreso).toBe(1)
    expect(lineaParado(h)).toBeNull()
  })
  it('sin límite de días no se dice parado (regla 5)', () => {
    const [t] = tramitesDe([reg('r3', 't1032:3', { paso: { nombre: 'Entrada', orden: 1, cierre: null } })], [{ id: 'r3', embudo_id: 'e1', paso_id: 's1', responsable_id: null }], PASOS, AHORA)
    expect(t.parado).toBeNull()
    expect(lineaParado(t)).toContain('sin límite definido')
  })
  it('sin embudo leído: solo el nombre del paso, sin «de M»', () => {
    const [t] = tramitesDe([reg('r3', 't1032:3')], EXTRA, [], AHORA)
    expect(t.pasoNum).toBeNull()
    expect(lineaPaso(t)).toBe('Preparar')
    expect(t.progreso).toBeNull()
  })
  it('contar, filtrar y la frase: ninguna fila se pierde', () => {
    const ts = tramitesDe([reg('r1', 't1032:1'), reg('r2', 't170:2')], EXTRA, PASOS, AHORA)
    expect(contarTramites(ts)).toEqual({ abiertos: 1, hechos: 1, parados: 1, todos: 2 })
    expect(filtrarTramites(ts, 'todos')).toHaveLength(2)
    expect(filtrarTramites(ts, 'hechos').map((t) => t.id)).toEqual(['r2'])
    expect(fraseTramites(ts, AHORA)).toBe('1 abierto · 1 hecho, en 2026')
    expect(fraseTramites([], AHORA)).toBeNull()
  })
  it('los pasos archivados no cuentan en la barra, salvo el actual (marcado)', () => {
    const pasos = [paso('s1', 1), paso('s2', 2, { archivado_at: '2026-01-01T00:00:00Z' }), paso('s3', 3), paso('s4', 4, { cierre: 'ganado', archivado_at: '2026-01-01T00:00:00Z' })]
    const [a, b] = tramitesDe([reg('r1', 't1032:1'), reg('r2', 't1032:2')], [
      { id: 'r1', embudo_id: 'e1', paso_id: 's3', responsable_id: null }, { id: 'r2', embudo_id: 'e1', paso_id: 's2', responsable_id: null }], pasos, AHORA)
    const x = [a, b].find((t) => t.id === 'r1')!, y = [a, b].find((t) => t.id === 'r2')!
    expect(x.pasosTotal).toBe(2)
    expect(x.pasos.map((p) => p.nombre)).toEqual(['Paso 1', 'Paso 3'])
    expect(y.pasosTotal).toBe(3)
    expect(y.pasos.filter((p) => p.archivado).map((p) => p.nombre)).toEqual(['Paso 2'])
    expect(y.pasos.find((p) => p.actual)?.nombre).toBe('Paso 2')
  })
  it('la frase del resumen', () => {
    const t = (id: string, ext: string, desde: string) => reg(id, ext, { paso_desde: desde, paso: { nombre: 'x', orden: 5, cierre: 'ganado' } })
    const ts = tramitesDe([t('h1', 't1:1', '2026-02-01T10:00:00Z'), t('h2', 't1:2', '2025-02-01T10:00:00Z'), reg('r1', 't1:3')], [], [], AHORA)
    expect(fraseTramites(ts, AHORA)).toBe('1 abierto · 2 hechos, 1 de ellos en 2026')
  })
  it('las lecturas están filtradas por account_id y usan tablas y columnas que existen (regla 9 y 40)', () => {
    const api = readFileSync('src/modules/conta/crm/clientes/ficha/apiTramites.ts', 'utf8')
    const mig = readFileSync('supabase/migrations/20261210T1830_crm01_nucleo.sql', 'utf8')
    expect((api.match(/\.eq\('account_id', cuenta\)/g) ?? []).length).toBe(2)
    for (const t of ['conta_crm_registro', 'conta_crm_paso']) expect(mig).toContain(`public.${t} (`)
    for (const c of ['paso_id', 'embudo_id', 'responsable_id', 'dias_max', 'cierre', 'orden', 'archivado_at']) expect(mig).toContain(c)
    expect(api).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/)
  })
})
