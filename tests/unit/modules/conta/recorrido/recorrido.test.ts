// tests/unit/modules/conta/recorrido/recorrido.test.ts
//
// REC1 · «Qué falta por llegar»: lo que no se comprueba nunca sale como cero ni como «Al día», los filtros y el porqué de cada documento. Todo inventado.
import { describe, expect, it } from 'vitest'
import { celda, enlaceSeguro, entradas, filasDe, grupoDelCliente, leFalta, regla, noCaben, porqueDe, sinMirar, totalDelPaso } from '@/modules/conta/recorrido/recorrido'
import type { ClienteRecorrido, DocRecorrido, Recorrido } from '@/modules/conta/services/recorridoService'

const cliente = (x: Partial<ClienteRecorrido>): ClienteRecorrido => ({ clave: x.nombre ?? 'x', nombre: 'x', nif: null, company_id: null, party_id: null, contabilidad: 'aqui', docs: [], sin: {}, falta: null, filtrado: null, ...x })
const R: Recorrido = {
  leido_at: '2027-01-02T07:00:00Z', fuentes: { correo: 'Está apagado.', personales: 'No se miran.' }, sueltos: 0,
  clientes: [
    cliente({ nombre: 'Álamo', docs: [[1, 'drive', 'falta', 2], [1, 'drive', 'aparte', 50], [2, 'correo', 'falta', 1]] }),
    cliente({ nombre: 'Brezo', sin: { 1: 'No tiene carpeta.', 3: 'Cegid apagado.' } }),
    cliente({ nombre: 'Cedro', docs: [[3, 'sumied', 'falta', 9], [1, 'drive', 'curso', 4]] }),
    cliente({ nombre: 'Dalia', contabilidad: 'ninguna' }),
    cliente({ nombre: 'Encina', contabilidad: 'otra_cuenta' }),
    cliente({ clave: 'sin', nombre: 'Sin cliente conocido', contabilidad: 'nadie', docs: [[1, 'facturas', 'falta', 1]] }),
  ],
}
const de = (n: string) => R.clientes.find((c) => c.nombre === n)!

describe('las celdas', () => {
  it('lo que no se comprueba lleva su porqué, y no es un cero comprobado', () => {
    expect(celda(R, de('Brezo'), 1, null)).toEqual({ faltan: 0, curso: 0, guardados: 0, sin: 'No tiene carpeta.' })
    expect(celda(R, de('Brezo'), 2, null).sin).toBeNull()
    expect(celda(R, de('Encina'), 3, null).sin).toMatch(/otra cuenta/)
  })
  it('lo apartado no cuenta como que falta', () => { expect(celda(R, de('Álamo'), 1, null).faltan).toBe(2) })
  it('quien no lleva la contabilidad aquí no sale «Al día» en lo que no le toca', () => {
    expect(celda(R, de('Dalia'), 3, null).noToca).toBe(true)
    expect(celda(R, de('Dalia'), 1, null).sin).toMatch(/No lleva la contabilidad/)
  })
  it('la falta de carpeta de Drive no tapa las demás entradas, y una entrada sin mirar lo está para todos', () => {
    expect(celda(R, de('Brezo'), 1, 'portal').sin).toBeNull()
    expect(celda(R, de('Brezo'), 1, 'drive').sin).toBe('No tiene carpeta.')
    expect(celda(R, de('Cedro'), 1, 'correo').sin).toBe('Está apagado.')
    expect(sinMirar(R).map((f) => f.id)).toEqual(['correo', 'personales'])
    expect(sinMirar({ fuentes: {} })).toEqual([])
  })
  it('lo guardado en una carpeta que no se lee se ve con su número y no cuenta como que falta', () => {
    const d = cliente({ nombre: 'Fresno', contabilidad: 'ninguna', docs: [[1, 'correo', 'guardado', 6]] })
    expect(celda(R, d, 1, null)).toMatchObject({ faltan: 0, guardados: 6 })
    expect(filasDe({ ...R, clientes: [de('Dalia'), d] }, { paso: 1, fuente: null, busca: '' }).map((x) => x.cliente.nombre)).toEqual(['Fresno', 'Dalia'])
  })
  it('el total del paso, con los que no se comprueban aparte', () => {
    expect(totalDelPaso(R, 1, null)).toEqual({ faltan: 3, curso: 4, sin: 3 })
    expect(totalDelPaso(R, 3, null)).toEqual({ faltan: 9, curso: 0, sin: 2 })
  })
})
describe('la lista', () => {
  const nombres = (f: Partial<Parameters<typeof filasDe>[1]>) => filasDe(R, { paso: null, fuente: null, busca: '', ...f }).map((x) => x.cliente.nombre)
  it('sin filtro salen todos, lo que no tiene dueño primero y luego quien más tiene', () => {
    expect(nombres({})).toEqual(['Sin cliente conocido', 'Cedro', 'Álamo', 'Brezo', 'Dalia', 'Encina'])
  })
  it('por paso: también los que no se comprueban en él', () => { expect(nombres({ paso: 3 })).toEqual(['Cedro', 'Brezo', 'Encina']) })
  it('por entrada y por nombre, sin tildes', () => {
    expect(nombres({ fuente: 'drive' })).toEqual(['Álamo', 'Cedro'])
    expect(nombres({ busca: 'alamo' })).toEqual(['Álamo'])
  })
})
describe('la regla: activo con cuota = carpeta, Sumied y Cegid', () => {
  const activos = { ...R, clientes: [cliente({ nombre: 'Completo', falta: [] }), cliente({ nombre: 'Sin nada', falta: ['empresa', 'carpeta', 'cegid'] }), cliente({ nombre: 'Sin Cegid', falta: ['cegid'] }),
    cliente({ nombre: 'De fuera' }), cliente({ nombre: 'Descartado', filtrado: { por: 'Jefa', en: '2027-01-02T07:00:00Z' } }), cliente({ clave: 'sin', nombre: 'Sin cliente conocido', contabilidad: 'nadie' })] }
  it('cuenta a cuántos les falta algo, y qué', () => { expect(regla(activos)).toEqual({ activos: 3, incompletos: 2, por: { empresa: 1, carpeta: 1, cegid: 2 } }) })
  it('cada cliente está en un grupo, y ninguno se queda sin él', () => {
    expect(activos.clientes.map(grupoDelCliente)).toEqual(['activos', 'activos', 'activos', 'resto', 'filtrados', 'activos'])
  })
  it('un activo que se filtró antes vuelve a salir', () => { expect(grupoDelCliente(cliente({ falta: [], filtrado: { por: null, en: '' } }))).toBe('activos') })
  it('dice lo que falta, y solo si falta', () => {
    expect(leFalta(activos.clientes[1])).toBe('Le falta: empresa en Sumied, carpeta en lectura, Cegid')
    expect(leFalta(activos.clientes[0])).toBeNull()
    expect(filasDe(activos, { paso: null, fuente: null, busca: '', grupo: 'activos', soloIncompletos: true }).map((x) => x.cliente.nombre)).toEqual(['Sin Cegid', 'Sin nada'])
  })
})
describe('las entradas', () => {
  it('la que no se comprueba lo dice aunque tenga algo; las de siempre salen aunque estén a cero', () => {
    const e = entradas(R)
    expect(e.find((x) => x.id === 'correo')).toMatchObject({ faltan: 1, sin: 'Está apagado.' })
    expect(e.find((x) => x.id === 'whatsapp')).toMatchObject({ faltan: 0, sin: null })
    expect(e.some((x) => x.id === 'personales')).toBe(true)
    expect(e.some((x) => x.id === 'bitrix')).toBe(false)
  })
  it('una entrada nueva de la base no se calla', () => {
    expect(entradas({ ...R, clientes: [cliente({ docs: [[1, 'nueva', 'falta', 1]] })] }).some((x) => x.id === 'nueva' && x.faltan === 1)).toBe(true)
  })
})
describe('cada documento', () => {
  it('siempre tiene un porqué', () => {
    expect(porqueDe({ motivo: 'correo:sin_cliente', grupo: 'falta' })).not.toMatch(/correo:/)
    expect(porqueDe({ motivo: 'correo:', grupo: 'curso' })).toBe('Se está copiando a su carpeta.')
    expect(porqueDe({ motivo: 'adjunto:xx', grupo: 'falta' })).toBe('No se ha podido guardar.')
    expect(porqueDe({ motivo: null, grupo: 'falta' })).toBe('Sin motivo apuntado.')
  })
  it('solo abre direcciones https', () => {
    expect(enlaceSeguro('https://ejemplo.example/f.pdf')).toBe('https://ejemplo.example/f.pdf')
    expect(enlaceSeguro('javascript:alert(1)')).toBeNull()
  })
  it('la lista cortada dice cuántos no caben', () => {
    expect(noCaben([{ total: 12 }, { total: 12 }] as DocRecorrido[])).toBe(10)
    expect(noCaben([])).toBe(0)
  })
})
