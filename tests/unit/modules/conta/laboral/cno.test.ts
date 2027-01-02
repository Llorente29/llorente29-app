// CNO1 · La propuesta de código por puesto (nunca dudosa como «clara») y el recuento que suma.
import { describe, expect, it } from 'vitest'
import { buscarOcupaciones, cuentas, filtrar, paraImprimir, proponer, siguiente, type FilaCno } from '@/modules/conta/laboral/cno/cno'

const fila = (n: number, puesto: string | null, extra: Partial<FilaCno> = {}): FilaCno => ({
  employee_id: `e${n}`, persona: `Persona Inventada ${n}`, documento: null, naf: null, company_id: 'c1', empresa: 'Bar Inventado, S.L.',
  cuenta_cotizacion: null, centro: null, puesto, categoria: null, alta: null, cno: null, cno_nombre: null, cno_valido: false, confirmado: null, ...extra,
})
const p = (puesto: string | null) => proponer(fila(1, puesto), [])

describe('propuesta por puesto', () => {
  it('lo que no admite otra lectura', () => {
    expect(p('Cocinera').codigos).toEqual(['5110'])
    expect(p('AYUDANTE DE COCINA').codigos).toEqual(['9310'])
    expect(p('Camarero/a').codigos).toEqual(['5120'])
    expect(p('Camarera de pisos').codigos).toEqual(['9210'])
    for (const t of ['Cocinera', 'AYUDANTE DE COCINA', 'Camarero/a']) expect(p(t).clase).toBe('clara')
  })
  it('lo dudoso se elige, no se propone uno', () => {
    for (const t of ['Administrador', 'Conductor', 'Peón', 'Limpieza', 'Administrativo', 'Jefe de cocina', 'Repartidor', 'Vendedor de seguros', 'Repartidor y ayudante de cocina']) expect(p(t).clase, t).not.toBe('clara')
    expect(p('Ayudante de camarera de pisos').codigos).toEqual(['9210'])
    // Con puesto, la categoría no cuenta; sin él, nunca sale marcada.
    expect(proponer(fila(1, 'Jefe de sala', { categoria: 'Camarero' }), []).clase).toBe('ninguna')
    expect(proponer(fila(1, null, { categoria: 'Camarero' }), [])).toMatchObject({ clase: 'varias', codigos: ['5120'] })
    // Un compañero sin confirmar no basta.
    expect(proponer(fila(1, 'Conductor'), [fila(2, 'Conductor', { cno: '8412', cno_valido: true })]).clase).toBe('varias')
  })
  it('lo que no se sabe, sin propuesta', () => {
    expect(p('Encargado de cocina')).toMatchObject({ clase: 'ninguna', codigos: [] })
    expect(p(null)).toMatchObject({ clase: 'ninguna', porque: 'No tiene puesto en Sumied' })
  })
  it('los compañeros de la misma empresa con el mismo puesto', () => {
    const otros = [fila(2, 'Encargado', { cno: '5210', cno_valido: true, confirmado: { por: 'Gestora', en: '2027-01-02' } }), fila(3, 'Encargado', { cno: '1421', cno_valido: true, company_id: 'c2' })]
    expect(proponer(fila(1, 'encargado'), otros)).toMatchObject({ clase: 'clara', codigos: ['5210'] })
    expect(proponer(fila(1, 'encargado'), [...otros, fila(4, 'Encargado', { cno: '1432', cno_valido: true })]).clase).toBe('varias')
    // Si el compañero contradice lo que dice el puesto, se elige.
    expect(proponer(fila(1, 'Cocinero'), [fila(2, 'Cocinero', { cno: '9310', cno_valido: true })])).toMatchObject({ clase: 'varias', codigos: ['9310', '5110'] })
    expect(proponer(fila(1, 'Cocinero'), [fila(2, 'Cocinero', { cno: '5110', cno_valido: true })]).clase).toBe('clara')
  })
})

describe('la lista', () => {
  const filas = [fila(1, 'Cocinero'), fila(2, 'Camarera', { cno: '5120', cno_valido: true }), fila(3, null, { cno: '0000' }), fila(4, null, { company_id: 'c2', empresa: 'Taller Inventado' })]
  it('las pestañas suman el total, y un código que no está en la tabla cuenta como sin código', () => {
    expect(cuentas(filas, '')).toEqual({ todos: 4, sin: 3, con: 1 })
    expect(cuentas(filas, 'c1')).toEqual({ todos: 3, sin: 2, con: 1 })
    expect(filtrar(filas, { vista: 'sin', empresa: 'c1' }).map((f) => f.employee_id)).toEqual(['e1', 'e3'])
  })
  it('seguir con el siguiente sin código', () => {
    expect(siguiente(filas, 'e1')).toBe('e3')
    expect(siguiente(filas, 'e4')).toBe('e1')
    expect(siguiente([filas[0]], 'e1')).toBeNull()
  })
  it('se busca por nombre o número, y se imprime por empresa', () => {
    const o: [string, string][] = [['5110', 'Cocineros asalariados'], ['9310', 'Ayudantes de cocina']]
    expect(buscarOcupaciones(o, 'cocin ayud')).toEqual([o[1]])
    expect(buscarOcupaciones(o, '5110')).toEqual([o[0]])
    expect(paraImprimir(filas).map((g) => [g.empresa, g.filas.length])).toEqual([['Bar Inventado, S.L.', 3], ['Taller Inventado', 1]])
  })
})
