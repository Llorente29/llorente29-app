// FD12b · La rejilla de Obligaciones y su ciclo: la lógica pura (sin red ni pantalla). Datos inventados (T11).
// Nombres de función y columna entre comillas, contra la migración de FD12a (regla 40).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  armarRejilla, confirmacion, contarCeldas, estadoDe, etiquetaCorta, faltaAlgo, hoyMadrid, pasosDesde, plazoCorto, vencidas, ventanaDelEjercicio,
} from '@/modules/conta/crm/clientes/ficha/modeloRejilla'
import type { FilaModeloCliente, FilaVence } from '@/modules/conta/crm/clientes/ficha/modeloObligaciones'

const MIG = readFileSync('supabase/migrations/20261217T1340_fd12a_obligaciones.sql', 'utf8')
const API = readFileSync('src/modules/conta/crm/clientes/ficha/apiObligaciones.ts', 'utf8')

const modelo = (o: Partial<FilaModeloCliente>): FilaModeloCliente => ({ id: 'm130', form_code: '130', cadence: 'quarterly', valid_from: '2026-01-01', valid_to: null, origen: 'manual', ...o })
const fila = (o: Partial<FilaVence>): FilaVence => ({
  party_id: 'p1', modelo_id: 'm130', form_code: '130', cadence: 'quarterly', ejercicio: 2026, periodo: '1T',
  presentacion: '2026-04-20', domiciliacion: '2026-04-15', inicio: '2026-04-01', estado_plazo: 'confirmado', regla: null, fuente: null,
  estado: 'pendiente', motivo: null, hecho_por_nombre: null, hecho_at: null, registro_id: null, dias: null, atrasada: false, ...o,
})
const HOY = '2026-12-18'

describe('FD12b · el estado de cada celda', () => {
  it('pendiente con el plazo pasado es «fuera de plazo»; con el plazo por delante, «pendiente»', () => {
    expect(estadoDe(fila({ presentacion: '2026-10-20' }), HOY)).toBe('fuera_de_plazo')
    expect(estadoDe(fila({ presentacion: '2027-02-01' }), HOY)).toBe('pendiente')
    expect(estadoDe(fila({ presentacion: HOY }), HOY)).toBe('pendiente')     // el último día aún es plazo
  })
  it('preparada es «en curso», y fuera de plazo si el plazo pasó', () => {
    expect(estadoDe(fila({ estado: 'preparada', presentacion: '2027-02-01' }), HOY)).toBe('en_curso')
    expect(estadoDe(fila({ estado: 'preparada', presentacion: '2026-07-20' }), HOY)).toBe('fuera_de_plazo')
  })
  it('presentada manda sobre el plazo pasado; no procede y sin fila son «no aplica»', () => {
    expect(estadoDe(fila({ estado: 'presentada', presentacion: '2026-04-20' }), HOY)).toBe('presentada')
    expect(estadoDe(fila({ estado: 'no_procede' }), HOY)).toBe('no_aplica')
    expect(estadoDe(null, HOY)).toBe('no_aplica')
  })
  it('sin fecha de plazo no se inventa un «fuera de plazo»: sigue pendiente y lo dice', () => {
    const f = fila({ presentacion: null, estado_plazo: 'por_confirmar' })
    expect(estadoDe(f, HOY)).toBe('pendiente')
    expect(plazoCorto({ fila: f } as never)).toBe('Plazo por confirmar')
  })
})

describe('FD12b · la rejilla y el orden (regla 7)', () => {
  const filas = [
    fila({ periodo: '1T', presentacion: '2026-04-20', estado: 'presentada' }),
    fila({ periodo: '2T', presentacion: '2026-07-20' }),
    fila({ periodo: '3T', presentacion: '2026-10-20', estado: 'preparada' }),
    fila({ periodo: '4T', presentacion: '2027-02-01' }),
    fila({ modelo_id: 'm303', form_code: '303', periodo: '4T', presentacion: '2027-02-01' }),
    fila({ ejercicio: 2025, periodo: '4T', presentacion: '2026-01-30' }),    // de otro ejercicio: no entra
  ]
  const mods = [modelo({ id: 'm303', form_code: '303' }), modelo({}), modelo({ id: 'mx', form_code: '111', valid_to: '2026-06-30' })]
  const r = armarRejilla(mods, filas, 2026, HOY)

  it('una fila por modelo vivo (el cerrado no sale) y una celda por periodo del ejercicio', () => {
    expect(r.map((x) => x.modelo)).toEqual(['130', '303'])               // el 130 tiene vencidas: arriba
    expect(r[0].celdas.map((c) => c.periodo)).toEqual(['1T', '2T', '3T', '4T'])
    expect(r[0].celdas.map((c) => c.estado)).toEqual(['presentada', 'fuera_de_plazo', 'fuera_de_plazo', 'pendiente'])
  })
  it('lo vencido ordena arriba pero nada se esconde: las 4 celdas del 130 y las 4 del 303 están', () => {
    expect(r.flatMap((x) => x.celdas)).toHaveLength(8)
    expect(vencidas(r).map((c) => `${c.modelo} ${c.periodo}`)).toEqual(['130 2T', '130 3T'])
  })
  it('un periodo que el modelo no contaba sale como «no aplica», no desaparece', () => {
    const c303 = r[1].celdas
    expect(c303.map((c) => c.estado)).toEqual(['no_aplica', 'no_aplica', 'no_aplica', 'pendiente'])
  })
  it('cuenta por estado solo lo que tiene fila', () => {
    expect(contarCeldas(r)).toEqual({ pendiente: 2, en_curso: 0, presentada: 1, fuera_de_plazo: 2, no_aplica: 0 })
  })
  it('los días hasta el plazo van en el calendario de Madrid', () => {
    expect(r[0].celdas[3].dias).toBe(45)
    expect(r[0].celdas[1].dias).toBe(-151)
  })
  it('periodos de cada periodicidad y su etiqueta', () => {
    const m = armarRejilla([modelo({ id: 'a', form_code: '111', cadence: 'monthly' }), modelo({ id: 'b', form_code: '200', cadence: 'annual' }), modelo({ id: 'c', form_code: '202', cadence: 'instalments_202' })], [], 2026, HOY)
    expect(m.map((x) => x.celdas.length).sort()).toEqual([1, 12, 3])
    expect(etiquetaCorta('monthly', '04')).toBe('abr')
    expect(etiquetaCorta('annual', '0A')).toBe('Anual')
  })
})

describe('FD12b · el ciclo', () => {
  it('de pendiente se avanza a «en curso»; de en curso, a presentada; lo hecho se deshace', () => {
    expect(pasosDesde('pendiente')[0]).toMatchObject({ a: 'preparada', principal: true })
    expect(pasosDesde('preparada')[0]).toMatchObject({ a: 'presentada', principal: true, pideFecha: true })
    expect(pasosDesde('presentada').map((p) => p.a)).toEqual(['pendiente', 'no_procede'])
    expect(pasosDesde('no_procede').map((p) => p.a)).toEqual(['pendiente'])
  })
  it('«no procede» pide motivo (la base también) y presentada pide un día que no sea futuro', () => {
    const noProcede = pasosDesde('pendiente').find((p) => p.a === 'no_procede')!
    const presentar = pasosDesde('preparada')[0]
    expect(faltaAlgo(noProcede, HOY, '  ', HOY)).toMatch(/por qué no procede/)
    expect(faltaAlgo(noProcede, HOY, 'Sin actividad', HOY)).toBeNull()
    expect(faltaAlgo(presentar, '2027-01-01', '', HOY)).toMatch(/futuro/)
    expect(faltaAlgo(presentar, '', '', HOY)).toMatch(/día/)
    expect(faltaAlgo(presentar, '2026-12-17', '', HOY)).toBeNull()
  })
  it('la confirmación dice qué, qué periodo y cuándo (regla 8), no «Hecho»', () => {
    const c = { modelo: '130', cadencia: 'quarterly' as const, periodo: '3T', ejercicio: 2026 }
    expect(confirmacion(c, 'presentada', '2026-12-17')).toBe('Presentada: 130 · Pago a cuenta del IRPF · 3T 2026, el 17 dic')
    expect(confirmacion(c, 'preparada', null)).toContain('En curso')
    expect(confirmacion(c, 'no_procede', null)).toContain('no procede')
    expect(confirmacion(c, 'pendiente', null)).toContain('pendiente')
  })
})

describe('FD12b · «hoy» y la ventana', () => {
  it('hoy es el día de Madrid: las 23:30 UTC de diciembre ya son el día siguiente (regla 4)', () => {
    expect(hoyMadrid(new Date('2026-12-17T23:30:00Z'))).toBe('2026-12-18')
    expect(hoyMadrid(new Date('2026-07-17T22:30:00Z'))).toBe('2026-07-18')
    expect(hoyMadrid(new Date('2026-12-17T12:00:00Z'))).toBe('2026-12-17')
  })
  it('la ventana cubre el plazo de enero del año siguiente y los anuales que presentan al otro año', () => {
    const v = ventanaDelEjercicio(2026)
    expect(v.desde).toBe('2026-01-01')
    expect(Date.UTC(2026, 0, 1) + v.dias * 86_400_000).toBeGreaterThan(Date.UTC(2027, 1, 5))
  })
})

describe('FD12b · lo que la pantalla llama existe en FD12a (regla 40)', () => {
  it('lee con conta_crm_obligaciones_cliente y escribe con conta_crm_obligacion_marcar, con sus argumentos', () => {
    for (const nombre of ['conta_crm_obligaciones_cliente', 'conta_crm_obligacion_marcar']) {
      expect(MIG).toContain(`function public.${nombre}(`)
      expect(API).toContain(`'${nombre}'`)
    }
    for (const arg of ['p_cuenta', 'p_party', 'p_modelo', 'p_ejercicio', 'p_periodo', 'p_estado', 'p_motivo', 'p_presentada_el', 'p_registro', 'p_dias', 'p_desde']) {
      expect(MIG).toContain(arg)
      expect(API).toContain(arg)
    }
  })
  it('no escribe en tablas: solo por la función, y filtra por account_id', () => {
    expect(API).not.toMatch(/\.(insert|update|delete|upsert)\(/)
    expect(API).toContain(".eq('account_id', cuenta)")
  })
  it('no toca nada de Cobros ni de facturación', () => {
    expect(API).not.toMatch(/cobro|factura|conta_antes_de_cada_peticion|conta_acceso/i)
  })
})
