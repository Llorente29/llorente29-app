// tests/conta/alt7d/altaBloque.test.ts
// ALT7d · Las reglas puras de la pantalla «Alta en bloque»: candidatos (verdes fuera de Sumied, todos), modalidad por defecto,
// la frase que se confirma, causas en palabras, recuentos, pasos, cuadre y PDF. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import {
  causaEnPalabras, documentosTraidos, fraseDeConfirmacion, hayLoteAbierto, itemsDe, modalidades, modalidadPorDefecto, paraElegir, pasoActual, porMirar, recuentos, resumenDeEleccion,
  textoDelBoton, textoDelCuadre, textoDelFreno, textoDePdf, textoEnPrueba, TOPE_LOTE, type Item, type Lote,
} from '../../../src/modules/conta/despacho/altaBloque'
import type { FilaCalculada } from '../../../src/modules/conta/despacho/semaforo'

const fila = (codigo: string, color: 'verde' | 'ambar' | 'rojo', enSumied = false) =>
  ({ fila: { codigo, leido_en: new Date().toISOString(), error: null, tipo_contabilidad: 1 }, estados: [], v: { color }, enSumied }) as unknown as FilaCalculada
const lote = (estado: Lote['estado']): Lote => ({ id: 'l', estado, n_items: 1, ok_por_nombre: 'Marta de Prueba', ok_en: '2026-12-19T17:40:00Z', ok_texto: 'x', frenado_causa: null, frenado_n: null, frenado_en: null, acabado_en: null, creado_en: '' })
const item = (o: Partial<Item>): Item => ({ id: 'i', lote_id: 'l', codigo: '9001', orden: 1, regimen: 'simplificada', estado: 'pendiente', pasos: null, causa: null, causa_texto: null, company_id: null, cuadre_estado: null, cuadre_diferencias: null, en_salida_en: null, ...o })

describe('ALT7d · candidatos y modalidad', () => {
  it('salen todos los que no están en Sumied, más facturas esperando primero y después por código', () => {
    const l = paraElegir([fila('10', 'verde'), fila('2', 'rojo'), fila('3', 'ambar'), fila('1', 'verde', true)], { '3': 4, '10': 1 })
    expect(l.map((e) => [e.fila.fila.codigo, e.facturas])).toEqual([['3', 4], ['10', 1], ['2', 0]])
    expect(l.every((e) => !e.porQueNo)).toBe(true)
    expect(TOPE_LOTE).toBe(2000)
  })
  it('sin leer y sin tipo se ven, pero no se pueden marcar; módulos y directa normal, sí; la cifra y su desglose suman', () => {
    const con = (codigo: string, o: Record<string, unknown>) => { const f = fila(codigo, 'ambar'); return { ...f, fila: { ...f.fila, ...o } } as FilaCalculada }
    const l = paraElegir([
      con('1', { tipo_contabilidad: 2 }), con('2', { leido_en: null }), con('3', { error: 'x' }), con('4', { tipo_contabilidad: null }),
      con('5', { leido_en: new Date(Date.now() - 31 * 86_400_000).toISOString() }), con('6', {}), con('7', { aplazado_en: new Date().toISOString() }), con('8', { tipo_contabilidad: 3 }),
    ], {})
    expect(l.filter((e) => !e.porQueNo && !e.aplazado).map((e) => e.fila.fila.codigo)).toEqual(['1', '6', '8'])
    expect(l[3].porQueNo).toBe('ERP10 no dice si va en directa o en módulos')
    expect(resumenDeEleccion(l)).toBe('8 fuera de Sumied: 3 se pueden marcar · 4 todavía no · 1 para mirar después')
  })
  it('dice qué mirar del que no está en verde', () => {
    const x = { ...fila('9', 'rojo'), estados: [{ clave: 'caja', color: 'rojo' }, { clave: 'existencias', color: 'ambar' }, { clave: 'prorrata', color: 'verde' }] } as unknown as FilaCalculada
    expect(porMirar(x)).toBe('Sumied aún no lo hace: Criterio de caja; por confirmar: Existencias')
    expect(porMirar(fila('1', 'verde'))).toBe('')
  })
  it('simplificada por defecto; en «Más de 300.000 €» (tramo 6) no hay valor por defecto', () => {
    expect(modalidadPorDefecto(2)).toBe('simplificada')
    expect(modalidadPorDefecto(undefined)).toBe('simplificada')
    expect(modalidadPorDefecto(6)).toBe('')
    expect(modalidadPorDefecto(6, 1)).toBe('')
  })
  it('módulos y directa normal los dice ERP10: una sola modalidad, ya elegida', () => {
    expect(modalidades(1)).toEqual(['simplificada', 'normal'])
    expect([modalidades(2), modalidadPorDefecto(6, 2)]).toEqual([['modulos'], 'modulos'])
    expect([modalidades(3), modalidadPorDefecto(2, 3)]).toEqual([['normal'], 'normal'])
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
    expect(textoDelBoton(12)).toBe('Dar de alta los 12 marcados')
    expect(textoDelBoton(1)).toBe('Dar de alta el marcado')
    expect(textoDelBoton(0)).toBe('Marca a quién dar de alta')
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
