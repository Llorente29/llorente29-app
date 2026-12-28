// tests/unit/modules/conta/despacho/porConfirmar.test.ts
//
// AUT3 · Lo que la ficha de un autónomo no dice y los libros de ERP10 sí. Todo inventado (T11).
import { describe, expect, it } from 'vitest'
import { avisoDePlazo, cuentaPorMotivo, porConfirmar, type FichaImpuestos } from '@/modules/conta/despacho/porConfirmar'
import type { Evidencia, FilaAutonomo, Marca, SituacionMarcable } from '@/modules/conta/despacho/semaforo'

const fila = (codigo: string, evidencias: Partial<Record<SituacionMarcable, Evidencia>> = {}, x: Partial<FilaAutonomo> = {}, tramo = 1): FilaAutonomo => ({
  codigo, nombre: `AUTÓNOMO INVENTADO ${codigo}`, nif: null, origen: 'pegado', tipo_contabilidad: 1, leido_en: '2026-12-20T00:00:00Z', error: null, quitado_en: null, quitado_motivo: null,
  lectura: { evidencias, actividad: { ejercicio: 2026, tramo, movimientos: 1 } }, ...x,
})
const ficha = (id: string, x: Partial<FichaImpuestos> = {}): FichaImpuestos => ({ id, nif: null, activa: true, regimen: 'directa_simplificada', modelos: ['303', '390', '130'], caja: false, prorrata: false, recargo: false, ...x })
const en2026 = (n: number): Evidencia => ({ n, por_ejercicio: { 2026: n } })
const ver = (filas: FilaAutonomo[], fichas: FichaImpuestos[], marcas: Marca[] = []) => porConfirmar(filas, fichas, Object.fromEntries(fichas.map((f) => [f.id.slice(1), f.id])), marcas, 2026)
const dice = (r: ReturnType<typeof ver>) => r.lista.map((x) => `${x.codigo}: ${x.motivos.map((m) => m.clave).join(', ')}`)

describe('AUT3 · por confirmar', () => {
  it('primero el alquiler sin 115, aunque otro mueva más; después lo demás', () => {
    const r = ver([fila('1', { recargo: { n: 3 } }, {}, 6), fila('2', { alquiler_paga: en2026(4), ue_compras: en2026(1) }), fila('3')], [ficha('e1'), ficha('e2'), ficha('e3')])
    expect(dice(r)).toEqual(['2: 115, 349-compras', '1: recargo'])
    expect(r.lista[0].motivos[0].detalle).toBe('4 documentos en ERP10 en 2026')
    expect(cuentaPorMotivo(r.lista)).toEqual([{ texto: 'Alquiler sin modelo 115', n: 1 }, { texto: 'Compras en la UE sin modelo 349', n: 1 }, { texto: 'Recargo de equivalencia', n: 1 }])
  })
  it('si la ficha ya lo dice, o el alquiler es de otro año, o la empresa no está activa o no está en Sumied, no sale', () => {
    const alquiler = { alquiler_paga: en2026(2) }
    expect(dice(ver([fila('1', alquiler), fila('2', { alquiler_paga: { n: 2, por_ejercicio: { 2025: 2 } } }), fila('3', alquiler), fila('4', alquiler)],
      [ficha('e1', { modelos: ['115'] }), ficha('e2'), ficha('e3', { activa: false })]))).toEqual([])
  })
  it('un proveedor suyo en criterio de caja no lo pone a él', () => {
    expect(dice(ver([fila('1', { caja: { n: 2, solo_proveedor: true } }), fila('2', { caja: { n: 2 } })], [ficha('e1'), ficha('e2')]))).toEqual(['2: caja'])
  })
  it('lo que una persona ya miró sigue a la vista, al final, y no cuenta', () => {
    const marca: Marca = { codigo: '1', situacion: 'alquiler_paga', valor: 'no', nota: null, marcado_por: 'u', marcado_en: '2026-12-26T00:00:00Z' }
    const r = ver([fila('1', { alquiler_paga: en2026(1) }), fila('2', { caja: { n: 1 } })], [ficha('e1'), ficha('e2')], [marca])
    expect(dice(r)).toEqual(['2: caja', '1: 115'])
    expect(cuentaPorMotivo(r.lista)).toEqual([{ texto: 'Criterio de caja', n: 1 }])
  })
  it('se casa por NIF si la lista del despacho no la tiene, y la simplificada se ordena por lo que mueve', () => {
    const r = porConfirmar([fila('1', {}, { nif: '00000000-t' }, 2), fila('2', {}, { nif: '00000001R' }, 6)], [ficha('a', { nif: '00000000T' }), ficha('b', { nif: '00000001R' })], {}, [], 2026)
    expect(r.simplificada.map((x) => `${x.codigo} ${x.empresa}`)).toEqual(['2 b', '1 a'])
  })
  it('el plazo, solo cuando está cerca', () => {
    expect(avisoDePlazo(new Date('2026-12-27T10:00:00Z'))).toBe('El 115 del trimestre se presenta hasta el 20/01/2027.')
    expect(avisoDePlazo(new Date('2027-01-20T10:00:00Z'))).toContain('20/01/2027')
    expect(avisoDePlazo(new Date('2027-01-21T10:00:00Z'))).toBeNull()
  })
})
