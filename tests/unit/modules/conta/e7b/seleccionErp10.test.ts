// tests/unit/modules/conta/e7b/seleccionErp10.test.ts
//
// E7b · «Selección de empresa» con la lista de ERP10 (seleccion/modelo.ts): lo que llega de la base (erp10, la que falta,
// la conexión y la última lectura del despacho), los filtros de ERP10 (Laboral, General/Directa/Módulos, Obligaciones,
// Servicios), «Lista del despacho al día con ERP10 · hace N min» y si la lista trae datos de ERP10. Empresas inventadas.

import { describe, expect, it } from 'vitest'
import {
  FILTROS_DE_FABRICA, conDatosErp10, deLaBase, grupos, haceCuanto, lineaErp10, pasaFiltros, type Despacho, type EmpresaLista, type Erp10Empresa,
} from '@/modules/conta/seleccion/modelo'

const s10 = (o: Partial<Erp10Empresa> = {}): Erp10Empresa => ({
  laboral: false, contabilidad: null, obligaciones: false, renta: false, facturacion: false, facturacionServicios: false, alta: null, baja: null, ...o,
})
const e = (o: Partial<EmpresaLista> & { nombre: string }): EmpresaLista => ({
  registro: null, codigo: null, origen: 'erp10', empresa: null, cuenta: null, cuentaNombre: null, comercial: null, nif: null, poblacion: null,
  provincia: null, activa: true, puedeAbrir: false, contabilidadDesde: null, ejercicioAbierto: null, responsable: null, responsableNombre: null,
  fijada: false, abiertaEn: null, ultimaEn: null, ultimaQuien: null, erp10: null, faltaEnErp10: null, ...o,
})

const LISTA = [
  e({ codigo: '1501', nombre: 'GENERAL CON LABORAL DE PRUEBA SL', empresa: 'c1', erp10: s10({ laboral: true, contabilidad: 'general', obligaciones: true }) }),
  e({ codigo: '1502', nombre: 'DIRECTA DE PRUEBA', erp10: s10({ contabilidad: 'directa', facturacion: true, facturacionServicios: true }) }),
  e({ codigo: '1503', nombre: 'MÓDULOS DE PRUEBA', erp10: s10({ contabilidad: 'modulos', facturacion: true }) }),
  e({ codigo: '1504', nombre: 'SIN NADA DE ERP10 DE PRUEBA SL', empresa: 'c4' }),
]
const codigos = (xs: EmpresaLista[]) => xs.map((x) => x.codigo)

describe('E7b · lo que llega de la base', () => {
  it('lo de ERP10 de cada empresa, la que falta y, en el despacho, la conexión y la última lectura', () => {
    const l = deLaBase({
      despacho: { id: 'd1', nombre: 'Despacho de Prueba', empresas_de: 'erp10', administrador: true, erp10_conexion: true,
        erp10_lectura: { leida_en: '2026-12-09T08:00:00Z', total: 45, nuevas: 39, cambiadas: 6, bajas: 0, faltan: 0, codigo_repetido: ['1559'] } },
      empresas: [
        { registro: 'r1', codigo: '1504', origen: 'erp10', nombre: 'PANADERÍA DE PRUEBA SL', activa: true,
          erp10: { laboral: false, contabilidad: 'general', obligaciones: true, renta: false, facturacion: true, facturacion_servicios: true, alta: '2019-03-14' } },
        { registro: 'r2', codigo: '1599', origen: 'erp10', nombre: 'YA NO ESTÁ DE PRUEBA SL', activa: false, erp10: { contabilidad: 'otra' }, erp10_falta_desde: '2026-12-09T08:00:00Z' },
        { registro: 'r3', codigo: '1000', nombre: 'DE SUMIED DE PRUEBA SL', erp10: null },
      ],
    })
    expect(l.despacho).toMatchObject({ erp10Conexion: true, erp10Lectura: { leidaEn: '2026-12-09T08:00:00Z', total: 45, codigoRepetido: ['1559'] } })
    expect(l.empresas[0].erp10).toEqual(s10({ contabilidad: 'general', obligaciones: true, facturacion: true, facturacionServicios: true, alta: '2019-03-14' }))
    expect(l.empresas[1]).toMatchObject({ activa: false, faltaEnErp10: '2026-12-09T08:00:00Z', erp10: s10() })
    expect(l.empresas[2].erp10).toBeNull()
    expect(conDatosErp10(l.empresas)).toBe(true)
    expect(conDatosErp10([l.empresas[2]])).toBe(false)
  })
  it('un despacho de antes de la E7b (sin los campos nuevos): sin conexión ni lectura', () => {
    expect(deLaBase({ despacho: { id: 'd1', nombre: 'X', empresas_de: 'erp10' }, empresas: [] }).despacho).toMatchObject({ erp10Conexion: false, erp10Lectura: null })
  })
})

describe('E7b · los filtros de ERP10', () => {
  it('apagados, no esconden nada', () => {
    expect(codigos(LISTA.filter((x) => pasaFiltros(x, FILTROS_DE_FABRICA)))).toEqual(['1501', '1502', '1503', '1504'])
  })
  it('Laboral, Obligaciones y Servicios: solo las que lo tienen', () => {
    expect(codigos(LISTA.filter((x) => pasaFiltros(x, { ...FILTROS_DE_FABRICA, laboral: true })))).toEqual(['1501'])
    expect(codigos(LISTA.filter((x) => pasaFiltros(x, { ...FILTROS_DE_FABRICA, obligaciones: true })))).toEqual(['1501'])
    expect(codigos(LISTA.filter((x) => pasaFiltros(x, { ...FILTROS_DE_FABRICA, servicios: true })))).toEqual(['1502'])
  })
  it('Contabilidad: con varias encendidas, cualquiera de ellas', () => {
    expect(codigos(LISTA.filter((x) => pasaFiltros(x, { ...FILTROS_DE_FABRICA, general: true })))).toEqual(['1501'])
    expect(codigos(LISTA.filter((x) => pasaFiltros(x, { ...FILTROS_DE_FABRICA, directa: true, modulos: true })))).toEqual(['1502', '1503'])
  })
  it('y van con los demás (el contador de «Todas» cuenta solo las que pasan)', () => {
    const g = grupos(LISTA, '', { ...FILTROS_DE_FABRICA, directa: true, modulos: true, servicios: true }, true)
    expect(codigos(g.find((x) => x.id === 'todas')!.filas)).toEqual(['1502'])
  })
})

describe('E7b · «al día con ERP10»', () => {
  const d = (o: Partial<Despacho> = {}): Despacho => ({ id: 'd1', nombre: 'Despacho de Prueba', logo: null, empresasDe: 'erp10', administrador: true,
    erp10Conexion: true, erp10Lectura: { leidaEn: '2026-12-09T08:00:00Z', total: 45, nuevas: 0, cambiadas: 0, bajas: 0, faltan: 0, codigoRepetido: [] }, ...o })
  const ahora = new Date('2026-12-09T08:04:30Z')
  it('hace N min, como la maqueta', () => {
    expect(lineaErp10(d(), ahora)).toEqual({ texto: 'Lista del despacho al día con ERP10 · hace 4 min', apagada: false })
    expect(lineaErp10(d(), ahora, false)).toEqual({ texto: 'Al día con ERP10 · hace 4 min', apagada: false })
  })
  it('sin conectar o sin leer, lo dice (apagada); con «se llevan en Sumied» o sin despacho, no sale', () => {
    expect(lineaErp10(d({ erp10Conexion: false }), ahora)).toEqual({ texto: 'Lista del despacho sin conectar con ERP10', apagada: true })
    expect(lineaErp10(d({ erp10Lectura: null }), ahora)).toEqual({ texto: 'Lista del despacho aún sin leer de ERP10', apagada: true })
    expect(lineaErp10(d({ empresasDe: 'sumied' }), ahora)).toBeNull()
    expect(lineaErp10(null, ahora)).toBeNull()
  })
  it('hace un momento, minutos, horas y, de más lejos, el día', () => {
    expect(haceCuanto('2026-12-09T08:04:10Z', ahora)).toBe('hace un momento')
    expect(haceCuanto('2026-12-09T05:00:00Z', ahora)).toBe('hace 3 h')
    expect(haceCuanto('2026-12-08T17:40:00Z', ahora)).toBe('ayer, 18:40')
    expect(haceCuanto(null, ahora)).toBe('')
  })
})
