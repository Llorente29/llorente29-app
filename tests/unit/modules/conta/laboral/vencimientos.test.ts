// LAB9a · Los textos, el recuento que suma, los filtros, las columnas, la lista vacía y el Excel de los vencimientos.
import { describe, expect, it } from 'vitest'
import { totalDePartes } from '@/modules/conta/laboral/piezas/piezas'
import {
  MIOS, SIN_ASIGNAR, SIN_FILTROS, claseVista, columnas, diasEntre, excelDeVencimientos, filtrar, partes, personas, queHacer, urgentes, vacia, type Vencimiento,
} from '@/modules/conta/laboral/vencimientos/vencimientos'

const v = (x: Partial<Vencimiento>): Vencimiento => ({
  clave: 'fin_contrato:1', clase: 'fin_contrato', fecha: '2027-03-31', limite: null, orden: '2027-03-31', employee_id: 'e1', persona: 'Persona Inventada',
  company_id: 'c1', empresa: 'Empresa Inventada', numero: '1', centro_id: null, centro: null, contrato_clave: '402', responsable_id: null, responsable: null,
  sin_contrastar: false, detalle: {}, visto: null, ...x,
})
const HOY = '2026-12-27'

describe('LAB9a · vencimientos', () => {
  it('cuenta días de calendario, también con el cambio de hora', () => {
    expect(diasEntre('2027-03-27', '2027-03-29')).toBe(2)
    expect(diasEntre('2027-02-01', '2027-01-31')).toBe(-1)
  })
  it('las partes de la barra suman las filas; el fin con plazo abierto es «avisar»', () => {
    const filas = [v({}), v({ limite: '2027-03-16' }), v({ clase: 'terminado', employee_id: 'e2' })]
    expect(claseVista(filas[1], HOY)).toBe('avisar')
    expect(claseVista(filas[1], '2027-03-20')).toBe('fin_contrato')
    expect(totalDePartes(partes(filas, HOY))).toBe(3)
    expect(personas(filas)).toBe(2)
  })
  it('urgente: sin ver, pasado o a 7 días por la fecha que manda', () => {
    expect(urgentes({ hoy: HOY, filas: [
      v({ orden: '2026-12-01' }), v({ orden: '2027-01-03' }), v({ orden: '2027-01-04' }),
      v({ orden: HOY, visto: { nota: null, por: null, en: HOY } }),
    ] })).toBe(2)
  })
  it('dice qué hacer, con el plazo de avisar y la baja prevista', () => {
    expect(queHacer(v({ limite: '2027-03-16' }), HOY)).toContain('Avisar por escrito antes del 16/03/2027')
    expect(queHacer(v({ limite: '2027-03-16' }), '2027-03-20')).toContain('El plazo para avisar pasó el 16/03/2027')
    expect(queHacer(v({ detalle: { es_maximo: true } }), HOY)).toContain('no admite prórroga')
    expect(queHacer(v({ clase: 'duracion_maxima', detalle: { max_dias: 90 } }), HOY)).toContain('90 días al año')
    expect(queHacer(v({ detalle: { baja_prevista: '2027-03-31' } }), HOY)).toContain('ya tiene baja el 31/03/2027')
    expect(queHacer(v({ clase: 'alta_incompleta', detalle: { falta: [{ nombre: 'Ocupación' }] } }), HOY)).toBe('Completar: ocupación.')
  })
  it('filtra por empresa, centro, clase, fechas y quién lo lleva', () => {
    const filas = [v({ responsable_id: 'yo', centro_id: 'z' }), v({ company_id: 'c2', clase: 'prueba', orden: '2027-01-05' })]
    expect(filtrar(filas, { ...SIN_FILTROS, quien: MIOS }, 'yo', HOY)).toHaveLength(1)
    expect(filtrar(filas, { ...SIN_FILTROS, quien: SIN_ASIGNAR }, 'yo', HOY)).toHaveLength(1)
    expect(filtrar(filas, { ...SIN_FILTROS, empresa: 'c2', clase: 'prueba' }, 'yo', HOY)).toHaveLength(1)
    expect(filtrar(filas, { ...SIN_FILTROS, centro: 'z' }, 'yo', HOY)).toHaveLength(1)
    expect(filtrar(filas, { ...SIN_FILTROS, desde: '2027-02-01' }, 'yo', HOY)).toHaveLength(1)
    expect(filtrar(filas, { ...SIN_FILTROS, hasta: '2027-02-01' }, 'yo', HOY)).toHaveLength(1)
    expect(filtrar(filas, SIN_FILTROS, null, HOY)).toHaveLength(2)
  })
  it('las columnas reparten cada fila una vez y lo visto va abajo', () => {
    const filas = [
      v({ persona: 'A', orden: '2026-12-20', visto: { nota: null, por: null, en: HOY } }), v({ persona: 'B', orden: '2027-01-03' }),
      v({ persona: 'C', orden: '2027-01-05' }), v({ persona: 'D', orden: '2027-01-20' }), v({ persona: 'E', orden: '2027-02-10' }),
    ]
    const c = columnas(filas, HOY, 'fecha', 'fecha')
    expect(c.map((x) => x.titulo)).toEqual(['Ahora', 'Primeros de enero', 'Finales de enero', 'Desde febrero'])
    expect(c.map((x) => x.filas.map((f) => f.persona).join(''))).toEqual(['BA', 'C', 'D', 'E'])
    expect(columnas(filas, HOY, 'empresa', 'persona').flatMap((x) => x.filas)).toHaveLength(5)
  })
  it('vacía, dice por qué', () => {
    expect(vacia({ contratos: 0, temporales: 0, temporales_sin_fin: 0 }).titulo).toBe('Aún no hay contratos en Sumied')
    const sinFechas = vacia({ contratos: 31, temporales: 0, temporales_sin_fin: 0 })
    expect(sinFechas.porque).toContain('Hay 31 contratos en Sumied y ninguno tiene fecha de fin.')
    expect(sinFechas.faltaFecha).toBe(true)
    expect(vacia({ contratos: 14, temporales: 3, temporales_sin_fin: 0 }).porque).toBe('Hay 14 contratos en Sumied, 3 temporales.')
  })
  it('el Excel lleva fechas de verdad y sin columna de empresa si solo hay una', () => {
    const l = excelDeVencimientos([v({ limite: '2027-03-16' })], HOY, false)
    expect(l.columnas).not.toContain('Empresa')
    expect(l.columnas).toContain('Centro')
    expect(l.filas[0][0]).toEqual({ dia: '2027-03-31' })
    expect(l.filas[0]).toHaveLength(l.columnas.length)
  })
})
