// MSJ2 · Las cifras de «Mensajes» suman y la de lo elegido es la de la lista.
import { describe, expect, it } from 'vitest'
import { lleva, NOMBRE_SECCION, PENDIENTES, repasar, seccionDe, tramos, type Filtro, type Seccion } from '@/modules/conta/crm/bandejaSecciones'
import type { FilaBandeja } from '@/modules/conta/crm/canal'

const ahora = new Date('2027-01-01T20:00:00Z')
const hace = (d: number) => new Date(ahora.getTime() - d * 86_400_000).toISOString()
const c = (id: string, x: Partial<FilaBandeja> = {}) => ({
  id, canal: 'correo', contacto: `${id}@ejemplo.test`, nombre: id, estado: 'sin_contestar', ultima_entrada_at: hace(1), ultimo_at: hace(1), responsable: null, ficha_responsable: null,
  registro_id: 'r', cliente_nombre: null, ficha_titulo: null, ultimo_asunto: null, ultimo_texto: null, etiquetas: [], adjuntos: false, ...x,
}) as FilaBandeja
const lista = [
  c('a', { responsable: 'u1', ultima_entrada_at: hace(20) }), c('b', { ultima_entrada_at: hace(3) }), c('doc', { responsable: 'u1', adjuntos: true }),
  c('viejo', { canal: 'whatsapp', ultima_entrada_at: '2024-11-05T10:00:00Z' }), c('hecha', { estado: 'contestada', responsable: 'u2' }),
  c('bx1', { canal: 'whatsapp', externo_crm: 'bitrix24', externo_hasta: hace(1), responsable: 'u1' }), c('bx2', { canal: 'whatsapp', estado: 'contestada', externo_crm: 'bitrix24', externo_hasta: hace(1) }),
  c('fin', { estado: 'cerrada', registro_id: null }),
]
const grupos = new Map([['doc', 'documentos' as const]])
const todo: Filtro = { seccion: 'espera', quien: 'todos', canal: 'todo', busca: '', sinLeer: false, adjuntos: false, sinFicha: false, etiqueta: null, cola: null }
const ver = (f: Partial<Filtro> = {}) => repasar(lista, { ...todo, ...f }, { grupos, noLeida: () => false, colaDe: () => null, ahora })

describe('bandejaSecciones', () => {
  it('cada conversación, en una sección; lo de Bitrix, en la suya y con la misma cifra en las personas', () => {
    expect(lista.map((x) => seccionDe(x, grupos, ahora))).toEqual(['espera', 'espera', 'documentos', 'antiguos', 'contestadas', 'bitrix', 'bitrix', 'cerradas'])
    expect(lleva(lista[5])).toBe('bitrix')
    const r = ver({ seccion: 'abiertas' })
    expect(r.personas.get('bitrix')).toBe(r.secciones.bitrix)
  })
  it('las secciones suman lo abierto y las personas suman lo elegido', () => {
    const r = ver()
    expect(PENDIENTES.reduce((n, k) => n + r.secciones[k], 0)).toBe(r.sinContestar)
    expect(r.sinContestar + r.secciones.contestadas + r.secciones.bitrix).toBe(r.secciones.abiertas)
    const { todos, ...otros } = Object.fromEntries(r.personas)
    expect(Object.values(otros).reduce((a, b) => a + b, 0)).toBe(todos)
  })
  it('la cifra de cada sección, persona y canal es la de su lista, con cualquier filtro puesto', () => {
    for (const f of [{}, { quien: 'u1' }, { canal: 'whatsapp' as const }, { busca: 'a' }, { adjuntos: true }, { sinFicha: true }]) {
      for (const seccion of Object.keys(NOMBRE_SECCION) as Seccion[]) {
        const r = ver({ ...f, seccion })
        expect(r.filas.length).toBe(r.secciones[seccion])
        for (const [q, n] of r.personas) expect(ver({ ...f, seccion, quien: q }).filas.length).toBe(n)
        for (const k of ['todo', 'correo', 'whatsapp'] as const) expect(ver({ ...f, seccion, canal: k }).filas.length).toBe(r.canales[k])
      }
    }
  })
  it('lo que más espera, primero, y por tramos; lo antiguo, por mes', () => {
    expect(tramos(ver().filas, 'espera', ahora).map((t) => [t.nombre, t.filas.map((x) => x.id)])).toEqual([['Más de 7 días', ['a']], ['De 1 a 7 días', ['b']]])
    expect(tramos(ver({ seccion: 'antiguos' }).filas, 'antiguos', ahora)[0].nombre).toBe('Noviembre 2024')
  })
})
