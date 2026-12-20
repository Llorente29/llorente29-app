// tests/unit/modules/conta/crm/fichaV4Revision2.test.ts
//
// Ficha v4 con datos reales · segunda revisión de los expertos (20/12). Lo puro de cada punto: los días de un trámite con la
// misma vara en todas las pantallas (a, b), Contratado que suma sus filas (c), la insignia (e), las cifras compactas (g) y el
// aviso de trámite sin la rama muerta (m). Todo inventado (T11).
import { describe, expect, it, vi } from 'vitest'
import { tramitesDe, type ExtraRegistro, type PasoEmbudo } from '@/modules/conta/crm/clientes/ficha/modeloTramites'
import { avisosDeTramites, conDiasDeLaFicha, repartirAtencion, tramiteParado } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'
import { eurV4, filasContratado } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'
import { cifraCompacta, estadoUnico } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'

const ahora = new Date('2026-12-20T10:00:00Z')
const reg = (id: string, extra: Partial<Record<string, unknown>> = {}) => ({
  id, titulo: `Trámite inventado ${id}`, externo_id: `t4000:${id}`, externo_url: null, importe: null, creado_at: '2026-10-01T00:00:00Z', archivado_at: null,
  paso_desde: '2026-12-19T08:00:00Z', paso: { nombre: 'En espera', cierre: null }, embudo: { nombre: 'Trámites' }, ...extra,
})
const extra: ExtraRegistro[] = [{ id: 'r1', embudo_id: 'e1', paso_id: 'p1', responsable_id: null }, { id: 'r2', embudo_id: 'e1', paso_id: 'p1', responsable_id: null }]
const pasos: PasoEmbudo[] = [{ id: 'p1', embudo_id: 'e1', nombre: 'En espera', orden: 1, dias_max: 10, cierre: null }]
// r1 se movió en Bitrix24 hace 25 días (la copia llegó ayer); r2, hace 3.
const movidos = new Map([['r1', '2026-11-25T09:00:00Z'], ['r2', '2026-12-17T09:00:00Z']])

describe('a · los días de un trámite, con la misma vara en la atención, el resumen y Trámites', () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const ts = tramitesDe([reg('r1'), reg('r2')] as any, extra, pasos, ahora, movidos)
  it('desde MOVED_TIME, no desde que llegó la copia', () => {
    expect(ts.find((t) => t.id === 'r1')!.dias).toBe(25)
    expect(ts.find((t) => t.id === 'r2')!.dias).toBe(3)
  })
  it('el aviso de FD9 de una base sin la 0750 dice los días de la ficha, y lo dice en la consola', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fd9 = [{ aviso_id: 'tramite_parado', clave: 'r1', fecha: '2026-12-19', datos: { dias: 1, dias_max: 10 } }, { aviso_id: 'certificado', clave: 'c', fecha: null, datos: { dias: 4 } }]
    const [t, c] = conDiasDeLaFicha(fd9, ts)
    expect(t.datos.dias).toBe(25)
    expect(t.fecha).toBe('2026-11-25')
    expect(c).toBe(fd9[1])
    expect(aviso).toHaveBeenCalledTimes(1)
    aviso.mockRestore()
  })
  it('revisión 3 · si la ficha lo da por al día, el aviso de FD9 sale (salvo el descartado, que es historial)', () => {
    const aviso = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const r2 = { aviso_id: 'tramite_parado', clave: 'r2', fecha: '2026-11-01', datos: { dias: 49, dias_max: 10 } }
    expect(conDiasDeLaFicha([r2], ts)).toEqual([])
    expect(conDiasDeLaFicha([{ ...r2, descarte: { id: 'd' } }], ts)).toHaveLength(1)
    expect(conDiasDeLaFicha([{ ...r2, clave: 'r1', datos: { dias: 25, dias_max: 10 } }], ts)).toHaveLength(1)
    // Revisión 4 · Una vez por trámite y cifras (el mismo r2 descartado no repite), y nada si la base no trae días.
    expect(aviso).toHaveBeenCalledTimes(1)
    conDiasDeLaFicha([r2], ts)
    conDiasDeLaFicha([{ ...r2, clave: 'r1', datos: { dias_max: 10 } }], ts)
    expect(aviso).toHaveBeenCalledTimes(1)
    aviso.mockRestore()
  })
})

describe('b · «Plazo vencido»: con los pasos, dias_max cuenta', () => {
  it('con pasos, parado si pasa de dias_max (10), no de los 30 de reserva', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ts = tramitesDe([reg('r1'), reg('r2')] as any, extra, pasos, ahora, movidos)
    expect(ts.find((t) => t.id === 'r1')).toMatchObject({ parado: true, diasMax: 10 })
    expect(ts.filter(tramiteParado).map((t) => t.id)).toEqual(['r1'])
    const [a] = avisosDeTramites(ts)
    expect(a).toMatchObject({ gravedad: 'revisar', titulo: '«Trámite inventado r1» lleva 25 días en «En espera»' })
    expect(a.texto).toContain('Plazo vencido: su paso da 10 días')
  })
  it('sin pasos (la lectura de antes), 25 días no llegaban a los 30 y no avisaba', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ts = tramitesDe([reg('r1')] as any, [], [], ahora, movidos)
    expect(ts.filter(tramiteParado)).toEqual([])
  })
  it('m · un trámite al día no entra (no hay rama «de aviso»)', () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ts = tramitesDe([reg('r2')] as any, extra, pasos, ahora, movidos)
    expect(avisosDeTramites(ts)).toEqual([])
    expect(repartirAtencion({ fd9: [], vencimientos: [], deuda: null, pospuestos: [], suspendido: false, tramites: ts }).total).toBe(0)
  })
})

describe('c · el total de Contratado es la suma de sus filas', () => {
  const servicios = [{ servicio: 'Gestión laboral', alMesCent: 19360, detalle: null, sinPrecio: false }, { servicio: 'Contabilidad', alMesCent: 12000, detalle: null, sinPrecio: false }]
  it('si la nota cobra otra cosa que sus líneas, una fila de ajuste', () => {
    const f = filasContratado({ origen: 'nota', alMesCent: 33000, servicios })
    expect(f.at(-1)).toMatchObject({ servicio: 'Ajuste de la nota de cargo', alMesCent: 1640 })
    expect(f.reduce((t, x) => t + x.alMesCent, 0)).toBe(33000)
  })
  it('también si cobra menos (ajuste negativo); si cuadra, sin fila de más', () => {
    const f = filasContratado({ origen: 'nota', alMesCent: 30000, servicios })
    expect(f.at(-1)!.alMesCent).toBe(-1360)
    expect(f.reduce((t, x) => t + x.alMesCent, 0)).toBe(30000)
    expect(filasContratado({ origen: 'nota', alMesCent: 31360, servicios })).toHaveLength(2)
    expect(filasContratado({ origen: null, alMesCent: null, servicios: [] })).toEqual([])
  })
})

describe('e · la insignia no dice «al día» con algo en «Necesita atención»', () => {
  it('con trámites parados y nada urgente, «Activo · N por atender»', () => {
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 0, pendientes: 2 }).texto).toBe('Activo · 2 por atender')
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 1, pendientes: 3 }).texto).toBe('Activo · 1 urgente')
    expect(estadoUnico({ suspendido: false, archivado: false, estado: 'activo', urgentes: 0, pendientes: 0 }).texto).toBe('Activo · al día')
  })
})

describe('g · las cifras con céntimos, compactas (el exacto, al title)', () => {
  it('redondea al euro y deja lo demás como está', () => {
    expect(cifraCompacta('309,90 €')).toBe('310 €')
    expect(cifraCompacta(eurV4(125049))).toBe(eurV4(125000))   // con el mismo agrupado que eurV4
    expect(cifraCompacta('24,50 €')).toBe('25 €')
    expect(cifraCompacta('185 €')).toBe('185 €')
    expect(cifraCompacta('Sin plazo')).toBe('Sin plazo')
    expect(cifraCompacta('—')).toBe('—')
  })
})
