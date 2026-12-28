// ASP7 · Lo puro de Laboral › «Convenios». Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  buscarCategorias, frase, fraseComparacion, numeroDe, porCategoria, sinSitio, textoImporte, type Comparacion, type Importe, type Version,
} from '@/modules/conta/laboral/convenios/convenios'

const v = (x: Partial<Version>): Version => ({
  id: 'v', account_id: 'c', convenio_codigo: '103', codigo_oficial: null, nombre: 'Convenio inventado', desde: '2025-01-01', desde_supuesto: false,
  hasta: null, estado: 'vigente', origen: 'cegid', boletin: null, enlace: null, nota: null, categorias: 1, ...x,
})
const i = (x: Partial<Importe>): Importe => ({
  version_id: 'v', categoria: 'III C', categoria_nombre: 'Camarero', grupo_profesional: null, grupo_cotizacion: null, concepto_codigo: 'salario_base', concepto_nombre: 'Salario base',
  importe: 1200, unidad: 'mes', cada_mes: true, meses: 12, modo_pago: null, pagina: null, duda: null, ...x,
})

describe('ASP7 · convenios', () => {
  it('la cuenta de la lista suma el total', () => {
    const t = frase([v({}), v({ estado: 'borrador' }), v({ account_id: null, estado: 'borrador' }), v({ account_id: null, estado: 'borrador' })])
    expect(t).toContain('4 tablas de convenio: 1 en vigor, 1 borrador, 2 en la biblioteca, sin copiar.')
  })
  it('lo de «*» vale para todas, salvo que la categoría diga otra cosa', () => {
    const { categorias, comunes } = porCategoria([
      i({}), i({ categoria: 'II B', categoria_nombre: 'Cocinero' }),
      i({ categoria: '*', categoria_nombre: null, concepto_codigo: 'plus', concepto_nombre: 'PLUS CONVENIO', importe: 100 }),
      i({ categoria: 'II B', concepto_codigo: 'plus', importe: 150 }),
    ])
    expect(categorias.map((c) => [c.categoria, c.base?.importe, c.fijo.map((f) => f.importe)])).toEqual([['II B', 1200, [150]], ['III C', 1200, [100]]])
    expect(comunes).toHaveLength(1)
    expect(buscarCategorias(categorias, 'cociñ'.replace('ñ', 'n')).map((c) => c.categoria)).toEqual(['II B'])
  })
  it('el sueldo base de Cegid se reconoce por su nombre', () => {
    expect(porCategoria([i({ concepto_codigo: '1', concepto_nombre: 'SALARIO BASE' })]).categorias[0].base?.importe).toBe(1200)
  })
  it('los importes y lo que se teclea', () => {
    expect(textoImporte(i({ importe: 191.22, meses: 11 }))).toContain('al mes, 11 meses')
    expect(textoImporte(i({ importe: null }))).toBe('sin importe')
    expect([numeroDe(''), numeroDe('2,5 %'), numeroDe('1.415,47'), numeroDe('dos')]).toEqual([0, 2.5, 1415.47, null])
  })
  it('no se activa si alguien se quedaría sin sueldo de tabla', () => {
    const c: Comparacion = {
      personas: 2, suben: 0, bajan: 0, igual: 0, por_mirar: 2, sube_al_anio: 0, atrasos_desde: null, antes: 'a', dudas: [],
      filas: [
        { employee_id: '1', nombre: 'Persona Inventada Uno', categoria: '208', categoria_nombre: null, jornada: 1, antes: 18000, luego: null, cobra: null, sube: null, absorbe: null, falta: 'categoria_desconocida' },
        { employee_id: '2', nombre: 'Persona Inventada Dos', categoria: '999', categoria_nombre: null, jornada: 1, antes: null, luego: null, cobra: null, sube: null, absorbe: null, falta: 'categoria_desconocida' },
      ],
    }
    expect(sinSitio(c).map((f) => f.employee_id)).toEqual(['1'])
    expect(fraseComparacion(c)).toContain('2 personas con este convenio: 2 por mirar.')
  })
})
