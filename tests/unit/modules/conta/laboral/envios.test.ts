// tests/unit/modules/conta/laboral/envios.test.ts · A1 · La bandeja de envíos laborales: la cuenta, el orden y lo que dice cada uno.
import { describe, expect, it } from 'vitest'
import { frase, fueraDePlazo, nombreDeEstado, ordenar, pestanas, queHacer, valorLegible, type Envio, type Estado } from '@/modules/conta/laboral/envios/envios'

const envio = (id: string, estado: Estado, x: Partial<Envio> = {}): Envio => ({
  id, estado, tramite: 'alta', tramite_nombre: 'Alta de un trabajador', organismo: 'Seguridad Social', titulo: 'Persona Inventada', persona: null, company_id: 'c', empresa: 'Bar Inventado, S.L.',
  texto: null, referencia: null, plazo: null, saliendo: false, abierta: true, cambiado_en: '2027-01-02T10:00:00Z', ...x,
})
const TODOS: Estado[] = ['preparado', 'confirmado', 'no_se_sabe', 'enviado', 'aceptado', 'rechazado', 'anulado']

describe('A1 · la bandeja de envíos', () => {
  it('«Todos» es la suma de las demás pestañas, y las vacías no salen', () => {
    const filas = [...TODOS, 'preparado' as const].map((e, i) => envio(String(i), e))
    const [todos, ...resto] = pestanas(filas)
    expect(todos.n).toBe(8)
    expect(resto.reduce((s, p) => s + p.n, 0)).toBe(8)
    expect(resto).toHaveLength(7)
    expect(pestanas([envio('1', 'enviado')]).map((p) => p.id)).toEqual(['todos', 'enviado'])
  })
  it('primero lo que pide atención; dentro, lo que antes vence', () => {
    const filas = [envio('a', 'aceptado'), envio('b', 'preparado'), envio('c', 'preparado', { plazo: '2027-02-01' }), envio('d', 'preparado', { plazo: '2027-01-08' }), envio('e', 'no_se_sabe'), envio('f', 'rechazado')]
    expect(ordenar(filas).map((f) => f.id)).toEqual(['e', 'f', 'd', 'c', 'b', 'a'])
  })
  it('cada estado dice qué hacer; con la puerta cerrada, que está cerrada; y «no se sabe» no manda repetir', () => {
    for (const e of TODOS) expect(queHacer(envio('1', e)), e).not.toBe('')
    expect(queHacer(envio('1', 'preparado', { abierta: false }))).toContain('cerrados')
    expect(queHacer(envio('1', 'enviado', { abierta: false }))).not.toContain('cerrados')
    expect(queHacer(envio('1', 'no_se_sabe'))).toContain('No lo repitas')
    expect(nombreDeEstado(envio('1', 'no_se_sabe', { saliendo: true }))).toBe('Enviando')
  })
  it('fuera de plazo solo está lo que aún no ha salido', () => {
    expect(fueraDePlazo(envio('1', 'preparado', { plazo: '2027-01-01' }), '2027-01-02')).toBe(true)
    expect(fueraDePlazo(envio('1', 'preparado', { plazo: '2027-01-02' }), '2027-01-02')).toBe(false)
    expect(fueraDePlazo(envio('1', 'aceptado', { plazo: '2027-01-01' }), '2027-01-02')).toBe(false)
  })
  it('las pruebas se dicen aparte, y los datos se leen', () => {
    expect(frase({ hoy: '2027-01-02', puede: true, tramites: [], filas: [envio('1', 'enviado')] }, true)).toBe('1 envío de prueba. No sale de Sumied.')
    expect([valorLegible('2027-01-02'), valorLegible(true), valorLegible(null), valorLegible(5110)]).toEqual(['02/01/2027', 'Sí', '—', '5110'])
  })
})
