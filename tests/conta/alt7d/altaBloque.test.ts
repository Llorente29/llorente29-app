// tests/conta/alt7d/altaBloque.test.ts
// ALT7d · Las reglas puras de la pantalla «Alta en bloque»: candidatos (verdes fuera de Sumied, todos), modalidad por defecto,
// la frase que se confirma, causas en palabras, recuentos, pasos, cuadre y PDF. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import {
  candidatosDelLote, causaEnPalabras, documentosTraidos, fraseDeConfirmacion, hayLoteAbierto, itemsDe, modalidadPorDefecto, pasoActual, porMirar, recuentos,
  textoDelBoton, textoDelCuadre, textoDelFreno, textoDePdf, textoEnPrueba, TOPE_LOTE, type Item, type Lote,
} from '../../../src/modules/conta/despacho/altaBloque'
import type { FilaCalculada } from '../../../src/modules/conta/despacho/semaforo'

const fila = (codigo: string, color: 'verde' | 'ambar' | 'rojo', enSumied = false) =>
  ({ fila: { codigo, leido_en: new Date().toISOString(), error: null, tipo_contabilidad: 1 }, estados: [], v: { color }, enSumied }) as unknown as FilaCalculada
const lote = (estado: Lote['estado']): Lote => ({ id: 'l', estado, n_items: 1, ok_por_nombre: 'Marta de Prueba', ok_en: '2026-12-19T17:40:00Z', ok_texto: 'x', frenado_causa: null, frenado_n: null, frenado_en: null, acabado_en: null, creado_en: '' })
const item = (o: Partial<Item>): Item => ({ id: 'i', lote_id: 'l', codigo: '9001', orden: 1, regimen: 'simplificada', estado: 'pendiente', pasos: null, causa: null, causa_texto: null, company_id: null, cuadre_estado: null, cuadre_diferencias: null, en_salida_en: null, ...o })

describe('ALT7d · candidatos y modalidad', () => {
  it('todos los leídos que no están en Sumied, del color que sean (Julio 23/12), sin tope de 30, en el orden del semáforo', () => {
    const activos = [fila('1', 'verde', true), fila('2', 'rojo'), fila('3', 'ambar'), ...Array.from({ length: 35 }, (_, k) => fila(String(100 + k), 'verde'))]
    const c = candidatosDelLote(activos)
    expect(c).toHaveLength(37)
    expect(TOPE_LOTE).toBe(2000)
    expect(c.map((x) => x.fila.codigo).slice(0, 3)).toEqual(['2', '3', '100'])
    expect(c.every((x) => !x.enSumied)).toBe(true)
  })
  it('no entran: sin leer, con error, de otro tipo ni leídos hace 30 días o más; en módulos, sí', () => {
    const con = (o: Record<string, unknown>) => { const f = fila('9', 'ambar'); return { ...f, fila: { ...f.fila, ...o } } as FilaCalculada }
    for (const o of [{ leido_en: null }, { error: 'x' }, { tipo_contabilidad: 0 }, { tipo_contabilidad: null }, { leido_en: new Date(Date.now() - 31 * 86_400_000).toISOString() }]) expect(candidatosDelLote([con(o)])).toHaveLength(0)
    expect(candidatosDelLote([con({ tipo_contabilidad: 2 })])).toHaveLength(1)
  })
  it('dice qué mirar después del que no está en verde', () => {
    const x = { ...fila('9', 'rojo'), estados: [{ clave: 'caja', color: 'rojo' }, { clave: 'existencias', color: 'ambar' }, { clave: 'prorrata', color: 'verde' }] } as unknown as FilaCalculada
    expect(porMirar(x)).toBe('Sumied aún no lo hace: Criterio de caja; por confirmar: Existencias')
    expect(porMirar(fila('1', 'verde'))).toBe('')
  })
  it('simplificada por defecto; en «Más de 300.000 €» (tramo 6) no hay valor por defecto', () => {
    expect(modalidadPorDefecto(2)).toBe('simplificada')
    expect(modalidadPorDefecto(undefined)).toBe('simplificada')
    expect(modalidadPorDefecto(6)).toBe('')
    expect(modalidadPorDefecto(6, 2)).toBe('modulos')
  })
  it('un lote abierto es esperando, en marcha o frenado', () => {
    expect(hayLoteAbierto([lote('acabado'), lote('anulado')])).toBe(false)
    for (const e of ['esperando', 'en_marcha', 'frenado'] as const) expect(hayLoteAbierto([lote('acabado'), lote(e)])).toBe(true)
  })
})

describe('ALT7d · textos', () => {
  it('la frase que se confirma es la de la especificación, con el número', () => {
    const t = fraseDeConfirmacion(12)
    expect(t).toContain('Se darán de alta 12 autónomos en prueba, empezando enseguida (de 07:30 a 02:45; los que no quepan siguen los días siguientes)')
    expect(t).toContain('no sale nada a ERP10')
    expect(t).toContain('A las 03:00 se cuadran')
    expect(t).toContain('no se enciende sola')
    expect(t).toContain('más de 3 (o más del 10 %)')
    expect(fraseDeConfirmacion(1)).toContain('1 autónomo en prueba')
  })
  it('el botón', () => {
    expect(textoDelBoton(12)).toBe('Dar de alta los 12 que pueden pasar')
    expect(textoDelBoton(1)).toBe('Dar de alta el 1 que puede pasar')
  })
  it('causas del catálogo en palabras, y las familias con sufijo sin enseñar nada técnico', () => {
    expect(causaEnPalabras('erp10_tarde')).toBe('ERP10 tardó más de 90 s')
    expect(causaEnPalabras('traer_recibidas_ab12c')).toBe('no se pudieron traer las recibidas')
    expect(causaEnPalabras('alta_ab12c')).toBe('el alta falló (ref. ab12c)')
    expect(causaEnPalabras('cuadre_no_se_pudo')).toBe('el cuadre de la noche no se pudo hacer')
    expect(causaEnPalabras(null)).toBe('')
  })
  it('el freno: «Parado: 4 fallaron por “ERP10 tardó más de 90 s”»', () => {
    expect(textoDelFreno({ frenado_causa: 'erp10_tarde', frenado_n: 4 })).toBe('Parado: 4 fallaron por “ERP10 tardó más de 90 s”')
  })
  it('recuentos por estado, sin ocultar ninguno con algo', () => {
    expect(recuentos([{ estado: 'en_prueba' }, { estado: 'en_prueba' }, { estado: 'fallo' }])).toBe('2 en prueba · 1 falló')
    expect(recuentos([])).toBe('Sin ítems')
  })
  it('el paso en el que está y los documentos traídos (solo recuentos)', () => {
    expect(pasoActual(item({ estado: 'pendiente' }))).toBe('Aún no ha empezado')
    expect(pasoActual(item({ estado: 'en_curso', pasos: { alta: { ok: true, n: 1 } } }))).toBe('Trayendo las recibidas')
    expect(pasoActual(item({ estado: 'fallo', pasos: { alta: { ok: true, n: 1 }, recibidas: { ok: true, n: 9 } } }))).toBe('Falta las emitidas y otros ingresos')
    expect(documentosTraidos({ alta: { ok: true, n: 1 }, recibidas: { ok: true, n: 964 }, bienes: { ok: true, n: 1 } })).toBe('recibidas 964 · bienes 1')
    expect(documentosTraidos(null)).toBe('Nada traído aún')
  })
  it('cuadre de la primera noche y PDF «n de m»', () => {
    expect(textoDelCuadre({ cuadre_estado: 'cuadra', cuadre_diferencias: 0 })).toBe('Cuadra al céntimo')
    expect(textoDelCuadre({ cuadre_estado: 'no_cuadra', cuadre_diferencias: 3 })).toBe('3 diferencias')
    expect(textoDelCuadre({ cuadre_estado: 'no_cuadra', cuadre_diferencias: 1 })).toBe('1 diferencia')
    expect(textoDelCuadre({ cuadre_estado: 'no_se_pudo', cuadre_diferencias: null })).toBe('No se pudo cuadrar')
    expect(textoDelCuadre({ cuadre_estado: null, cuadre_diferencias: null })).toBe('Aún sin cuadrar')
    expect(textoDePdf({ total: 14, resueltos: 12, sinPdf: 2 })).toBe('PDF 12 de 14 (2 sin PDF en ERP10)')
    expect(textoDePdf({ total: 0, resueltos: 0, sinPdf: 0 })).toBe('Sin PDF que traer')
  })
  it('el aviso de Ajustes › Salida a ERP10 y el orden de los ítems de un lote', () => {
    expect(textoEnPrueba('20/12')).toBe('En prueba (alta en bloque del 20/12): no sale nada a ERP10 hasta que cuadre al céntimo.')
    const r = itemsDe([item({ id: 'b', orden: 2 }), item({ id: 'a', orden: 1 }), item({ id: 'x', lote_id: 'otro' })], 'l')
    expect(r.map((i) => i.id)).toEqual(['a', 'b'])
  })
})
