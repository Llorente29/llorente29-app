// EMB10 · A quién llega un envío, qué falta para mandarlo y cuánto tarda.
import { describe, expect, it } from 'vitest'
import { comoVa, conNombre, envioNuevo, faltaEnEnvio, paraMandar, repartir, tarda, type AQuien, type Envio } from '@/modules/conta/crm/embudos/clientes/envios'

const gente: AQuien[] = [
  { registro_id: '1', nombre: 'Ana', contacto: 'ana@example.org', motivo: null }, { registro_id: '2', nombre: 'Beto', contacto: 'beto@example.org', motivo: null },
  { registro_id: '3', nombre: 'Carla', contacto: null, motivo: 'sin_correo' }, { registro_id: '4', nombre: 'Dani', contacto: null, motivo: 'sin_correo' }, { registro_id: '5', nombre: 'Elsa', contacto: 'e@example.org', motivo: 'baja' },
]
const b = { ...envioNuevo('e1', { registros: ['1'] }), nombre: 'Renta', asunto: 'Hola, {nombre}', texto: 'Hola, {nombre}:\n\nEmpieza la campaña.' }
const ahora = new Date('2026-12-24T10:00:00+01:00')

describe('a quién', () => {
  it('separa a los que van de los que no, y dice por qué', () => {
    const r = repartir(gente, ['2'])
    expect(r.van.map((x) => x.nombre)).toEqual(['Ana'])
    expect(r.porques).toEqual(['2 no tienen correo', '1 ha pedido no recibir más'])
  })
})
describe('qué falta', () => {
  it('nombre, asunto, texto, alguien y una hora que no haya pasado', () => {
    expect(faltaEnEnvio(b, 3, ahora)).toBeNull()
    expect(faltaEnEnvio({ ...b, nombre: ' ' }, 3, ahora)).toMatch('nombre')
    expect(faltaEnEnvio({ ...b, asunto: '' }, 3, ahora)).toMatch('asunto')
    expect(faltaEnEnvio({ ...b, texto: envioNuevo('e1', b.a).texto }, 3, ahora)).toBe('Escribe el correo.')
    expect(faltaEnEnvio(b, 0, ahora)).toMatch('No queda nadie')
    expect(faltaEnEnvio({ ...b, cuando: '2020-01-01T10:00' }, 3, ahora)).toMatch('ya ha pasado')
    expect(faltaEnEnvio({ ...b, texto: 'Tu {importe} de este mes' }, 3, ahora)).toMatch('{importe}')
  })
  it('manda cuántos ha visto la persona, para que no salga a otros', () => {
    expect(paraMandar(b, 3, 'https://x.test')).toMatchObject({ id: b.id, cuantos: 3, empieza_at: null, base: 'https://x.test', a: { registros: ['1'] } })
  })
  it('pone el nombre en todos sus sitios', () => expect(conNombre('{nombre} y {nombre}', 'Ana $& B')).toBe('Ana $& B y Ana $& B'))
})
describe('cuánto tarda y cómo va', () => {
  it('cuenta como el reloj del servidor', () => {
    expect([[1, 60], [25, 60], [60, 60], [200, 180], [60, 30], [600, 60]].map(([n, h]) => tarda(n, h))).toEqual(['un minuto', 'unos 25 minutos', 'unos 60 minutos', 'unos 70 minutos', 'unas 2 horas', 'unas 10 horas'])
  })
  it('dice si sale, si espera a su día o si se ha parado solo', () => {
    const e = { estado: 'en_marcha', empieza_at: '2026-12-24T09:00:00+01:00', faltan: 3, porque: null } as Envio
    expect(comoVa(e, ahora).texto).toBe('Enviando')
    expect(comoVa({ ...e, empieza_at: '2027-01-13T09:00:00+01:00' }, ahora).texto).toMatch('Sale el')
    expect(comoVa({ ...e, estado: 'parado', porque: 'Sin correo' }, ahora)).toEqual({ texto: 'Parado, hay que mirarlo', tono: 'duda' })
    expect(comoVa({ ...e, estado: 'terminado' }, ahora).texto).toBe('Saliendo los últimos')
  })
})
