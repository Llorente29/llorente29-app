import { describe, expect, it } from 'vitest'
import { calcularConceptos, type FilaConcepto } from '../../../supabase/functions/_shared/nomina/conceptos.ts'
import { escribirNumero } from '../../../supabase/functions/_shared/nomina/formulas.ts'

const c = (codigo: string, x: Partial<FilaConcepto> = {}): FilaConcepto => ({
  codigo, propio: false, padre: null, padre_base: null, desde: '2023-01-01', nombre: codigo.replaceAll('_', ' '), clase: 'salarial', cotiza_cc: 'si', cotiza_at: 'si', tributa: 'si',
  exento_clave: null, exento_ambito: null, exento_por: null, hora_extra: null, liquidacion: 'mes', en_extra: false, en_vacaciones: true, en_it: true, proporcional: 'nada', formula: null,
  cra: '0001', cuenta: '640', orden: 10, norma: null, nota: null, por_revisar: false, ...x,
})
const salario = c('salario_base', { proporcional: 'dias' })

describe('el importe de cada concepto', () => {
  it('se reparte por días y se redondea una vez, con su cuenta', () => {
    const r = calcularConceptos([salario], [{ codigo: 'salario_base', importe: 120000 }], { dias: 18, dias_mes: 30 })
    expect(r.lineas).toMatchObject([{ centimos: 72000, cuenta: '1.200,00 × 18 / 30' }])
    expect(calcularConceptos([salario], [{ codigo: 'salario_base', importe: 120000 }], { dias: 30, dias_mes: 30 }).lineas[0]).toMatchObject({ centimos: 120000, cuenta: '1.200,00' })
  })
  it('una fórmula coge el otro concepto del mes entero: no se reparte dos veces', () => {
    const antiguedad = c('antiguedad', { proporcional: 'dias', formula: '[salario_base] * 5 %', orden: 20 })
    const mas = c('mas', { proporcional: 'dias', formula: '[salario_base] + 10', orden: 30 })
    const r = calcularConceptos([mas, antiguedad, salario], [{ codigo: 'mas' }, { codigo: 'antiguedad' }, { codigo: 'salario_base', importe: 120000 }], { dias: 18, dias_mes: 30 })
    expect(r.lineas.map((l) => [l.codigo, l.centimos, l.cuenta])).toEqual([
      ['salario_base', 72000, '1.200,00 × 18 / 30'], ['antiguedad', 3600, '1.200,00 × 5 % × 18 / 30'], ['mas', 72600, '(1.200,00 + 10) × 18 / 30']])
    expect(r.noCalculados).toEqual([])
  })
  it('por horas', () => {
    const r = calcularConceptos([c('x', { proporcional: 'horas' })], [{ codigo: 'x', importe: 100000 }], { horas: '73.5', horas_mes: 147 })
    expect(r.lineas[0]).toMatchObject({ centimos: 50000, cuenta: '1.000,00 × 73,5 / 147' })
  })
  it('las horas extra: unidades por precio, o su total si es lo que viene', () => {
    const extra = c('horas_extra', { formula: 'unidades * precio' })
    expect(calcularConceptos([extra], [{ codigo: 'horas_extra', unidades: '7.5', precio: 1333 }], {}).lineas[0]).toMatchObject({ centimos: 9998, cuenta: '7,5 × 13,33' })
    expect(calcularConceptos([extra], [{ codigo: 'horas_extra', importe: 9999 }], {}).lineas[0]).toMatchObject({ centimos: 9999 })
    expect(calcularConceptos([extra], [{ codigo: 'horas_extra', unidades: 3 }], {}).noCalculados).toMatchObject([{ faltan: ['Falta el precio.'] }])
  })
  it('sin un dato no calcula ese concepto y lo dice; los demás salen', () => {
    const r = calcularConceptos([salario, c('plus')], [{ codigo: 'salario_base' }, { codigo: 'plus', importe: 100 }, { codigo: '999', importe: 1 }], { dias: 30, dias_mes: 30 })
    expect(r.lineas).toHaveLength(1)
    expect(r.noCalculados).toEqual([
      { codigo: 'salario_base', nombre: 'salario base', faltan: ['Falta el importe de «salario base».'] },
      { codigo: '999', nombre: '999', faltan: ['El concepto «999» no existe ese día, o no se ha dicho qué es.'] }])
    expect(calcularConceptos([salario], [{ codigo: 'salario_base', importe: 1 }], {}).noCalculados[0].faltan).toEqual(['Faltan los días.', 'Faltan los días del mes.'])
    expect(calcularConceptos([salario], [{ codigo: 'salario_base', importe: 1 }], { dias: 31, dias_mes: 30 }).noCalculados[0].faltan).toEqual(['Los días o las horas no cuadran con los del mes.'])
  })
  it('lo que le falta a uno lo arrastra el que lo nombra, con su causa', () => {
    const r = calcularConceptos([salario, c('b', { formula: '[salario_base] * 2' })], [{ codigo: 'b' }], {})
    expect(r.noCalculados).toEqual([{ codigo: 'b', nombre: 'b', faltan: ['Falta el importe de «salario base».'] }])
  })
  it('un ciclo que llegue hasta aquí no se queda colgado', () => {
    const r = calcularConceptos([c('a', { formula: '[b]' }), c('b', { formula: '[a]' })], [{ codigo: 'a' }], {})
    expect(r.lineas).toEqual([])
    expect(r.noCalculados[0].faltan[0]).toContain('acaba necesitándose a sí misma')
  })
  it('dice los que nadie ha revisado, también si solo se nombran', () => {
    const r = calcularConceptos([c('a', { por_revisar: true }), c('b', { formula: '[a] * 2' }), c('sin_usar', { por_revisar: true })], [{ codigo: 'a', importe: 100 }, { codigo: 'b' }], {})
    expect(r.porRevisar.map((x) => x.codigo)).toEqual(['a'])
  })
  it('un descuento va en positivo, y una fila no puede venir dos veces', () => {
    const anticipo = c('anticipo', { clase: 'deduccion', cotiza_cc: 'no', cotiza_at: 'no', tributa: 'no' })
    expect(calcularConceptos([anticipo], [{ codigo: 'anticipo', importe: -100 }], {}).noCalculados[0].faltan).toEqual(['Un descuento se escribe en positivo.'])
    expect(() => calcularConceptos([anticipo, anticipo], [], {})).toThrow('dos veces')
  })
  const dieta = c('dieta', { clase: 'no_salarial', cotiza_cc: 'exceso', cotiza_at: 'exceso', tributa: 'exceso', exento_clave: 'exento_dieta', exento_por: 'dia', formula: 'unidades * precio' })
  it('el mismo concepto a dos precios sale en dos líneas, cada una con sus unidades', () => {
    const r = calcularConceptos([dieta], [{ codigo: 'dieta', unidades: 3, precio: 3000 }, { codigo: 'dieta', unidades: 1, precio: 2000 }], {})
    expect(r.lineas.map((l) => [l.centimos, escribirNumero(l.unidades!), l.entrada])).toEqual([[9000, '3', 0], [2000, '1', 1]])
    const suma = calcularConceptos([dieta, c('x', { formula: '[dieta] * 10 %' })], [{ codigo: 'dieta', unidades: 3, precio: 3000 }, { codigo: 'dieta', unidades: 1, precio: 2000 }, { codigo: 'x' }], {})
    expect(suma.lineas.find((l) => l.codigo === 'x')).toMatchObject({ centimos: 1100, cuenta: '110,00 × 10 %' })
  })
  it('repetido sin unidades no se sabe si es el mismo dos veces: no se calcula', () => {
    const r = calcularConceptos([salario], [{ codigo: 'salario_base', importe: 1 }, { codigo: 'salario_base', importe: 1 }], { dias: 30, dias_mes: 30 })
    expect(r.lineas).toEqual([])
    expect(r.noCalculados.map((x) => x.faltan[0])).toEqual(Array(2).fill('«salario base» viene 2 veces y no todas dicen cuántas unidades son.'))
  })
  it('con límite exento por día, hacen falta los días; y el importe, si viene, tiene que cuadrar', () => {
    expect(calcularConceptos([dieta], [{ codigo: 'dieta', importe: 11000 }], {}).noCalculados[0].faltan[0]).toContain('Falta de cuántos días es «dieta»')
    expect(calcularConceptos([dieta], [{ codigo: 'dieta', importe: 11000, unidades: 4 }], {}).lineas[0]).toMatchObject({ centimos: 11000 })
    expect(calcularConceptos([dieta], [{ codigo: 'dieta', importe: 11000, unidades: 4, precio: 1000 }], {}).noCalculados[0].faltan[0]).toContain('no es el de sus unidades por su precio')
  })
  it('un mes en tramos: sumando lo exacto sale el mes entero', () => {
    const tramo = calcularConceptos([salario], [{ codigo: 'salario_base', importe: 100000 }], { dias: 10, dias_mes: 30 }).lineas[0]
    expect(tramo.centimos).toBe(33333)
    expect(tramo.exacto.mas(tramo.exacto).mas(tramo.exacto).aCentimos()).toBe(100000)
  })
  it('un dato que no se puede usar deja sin calcular ese concepto, no los demás', () => {
    const r = calcularConceptos([salario, dieta, c('enorme', { formula: '999999999999 * 999999999999' })],
      [{ codigo: 'salario_base', importe: 100000 }, { codigo: 'dieta', unidades: '1e3', precio: 100 }, { codigo: 'enorme' }], { dias: '30.00000000000000000000', dias_mes: 30 })
    expect(r.lineas.map((l) => l.centimos)).toEqual([100000])
    expect(r.noCalculados.map((x) => x.faltan[0])).toEqual(['No es un número que se pueda usar: 1e3.', 'El importe es demasiado grande.'])
    expect(calcularConceptos([salario], [{ codigo: 'salario_base', importe: 100000 }], { dias: 'x', dias_mes: 30 }).noCalculados[0].faltan).toEqual(['No es un número que se pueda usar: x.'])
  })
  it('una cadena de fórmulas que se multiplican se corta, y pronto', () => {
    const mucho = (de: string) => Array(70).fill(`[${de}]`).join('*')
    const antes = performance.now()
    const r = calcularConceptos([c('a', { formula: '1/3' }), c('b', { formula: mucho('a') }), c('d', { formula: mucho('b') }), c('e', { formula: mucho('d') })], [{ codigo: 'e' }], {})
    expect(r.noCalculados[0].faltan).toEqual(['La cuenta sale con demasiadas cifras.'])
    expect(performance.now() - antes).toBeLessThan(500)
  })
  it('si_hay: lo que vale si lo tiene, y si no, lo otro; si lo tiene y le falta algo, se dice', () => {
    const plus = c('plus', { formula: '([salario_base] + si_hay([antiguedad]; 0)) * 25 %' }), antiguedad = c('antiguedad')
    const mes = { dias: 30, dias_mes: 30 }, s = { codigo: 'salario_base', importe: 100000 }
    expect(calcularConceptos([salario, antiguedad, plus], [s, { codigo: 'plus' }], mes).lineas.find((l) => l.codigo === 'plus')).toMatchObject({ centimos: 25000, cuenta: '(1.000,00 + 0) × 25 %' })
    expect(calcularConceptos([salario, antiguedad, plus], [s, { codigo: 'plus' }, { codigo: 'antiguedad', importe: 10000 }], mes).lineas.find((l) => l.codigo === 'plus')).toMatchObject({ centimos: 27500 })
    expect(calcularConceptos([salario, antiguedad, plus], [s, { codigo: 'plus' }, { codigo: 'antiguedad' }], mes).noCalculados.map((x) => x.codigo)).toEqual(['plus', 'antiguedad'])
  })
  it('la cuenta escrita da lo que sale, también con un concepto que no son céntimos justos', () => {
    const r = calcularConceptos([c('a', { formula: '100 / 3' }), c('b', { formula: '[a] * 30' })], [{ codigo: 'b' }], {})
    expect(r.lineas[0]).toMatchObject({ centimos: 100000, cuenta: '33,3333 × 30' })
  })
})
