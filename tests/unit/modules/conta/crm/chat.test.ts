// tests/unit/modules/conta/crm/chat.test.ts
//
// CRM20 · El chat interno: la lista por secciones, las cifras, los mensajes seguidos, los días y los enlaces.
import { describe, expect, it } from 'vitest'
import {
  cifras, enlacesDe, enPiezas, etiquetaDia, horaDeLista, seccionar, tituloDeTarea, vistaPrevia, type ChatFila,
} from '@/modules/conta/crm/chat/modelo'
import type { Comentario } from '@/modules/conta/crm/tareas/modelo'

const chat = (o: Partial<ChatFila>): ChatFila => ({
  id: 'c', tipo: 'grupo', nombre: 'Grupo', descripcion: null, departamento_id: null, registro_id: null, registro_titulo: null,
  tarea_id: null, tarea_titulo: null, otro_id: null, gente: [], soy_admin: false, ultimo_at: '2026-12-14T10:00:00Z', ultimo_texto: null,
  ultimo_autor_id: null, sin_leer: 0, menciones: 0, fijado: false, silenciado: false, archivado_at: null, creado_por: null, ...o,
})
const nombres: Record<string, string> = { u1: 'Ana Ruiz', u2: 'Pablo Vega' }
const nombreDe = (u: string) => nombres[u] ?? null

describe('seccionar', () => {
  const lista = [
    chat({ id: 'f', tipo: 'departamento', nombre: 'Contabilidad', fijado: true }),
    chat({ id: 'd', tipo: 'departamento', nombre: 'Laboral', sin_leer: 3 }),
    chat({ id: 'g', tipo: 'grupo', nombre: 'Renta', menciones: 1, sin_leer: 1 }),
    chat({ id: 'x', tipo: 'directo', nombre: null, otro_id: 'u1', gente: ['u1', 'u9'] }),
    chat({ id: 'a', tipo: 'grupo', nombre: 'Viejo', archivado_at: '2026-12-01T00:00:00Z' }),
  ]
  it('separa en Fijados, Departamentos, Grupos, Directos y Archivados (a la vista, regla 7)', () => {
    expect(seccionar(lista, 'todos', '', nombreDe).map((s) => [s.clave, s.chats.map((c) => c.id)])).toEqual([
      ['fijados', ['f']], ['departamento', ['d']], ['grupo', ['g']], ['directo', ['x']], ['archivados', ['a']],
    ])
  })
  it('filtra sin leer y menciones, y busca por el nombre de quien está dentro, sin tildes', () => {
    expect(seccionar(lista, 'sin_leer', '', nombreDe).flatMap((s) => s.chats.map((c) => c.id))).toEqual(['d', 'g'])
    expect(seccionar(lista, 'menciones', '', nombreDe).flatMap((s) => s.chats.map((c) => c.id))).toEqual(['g'])
    expect(seccionar(lista, 'todos', 'ruíz', nombreDe).flatMap((s) => s.chats.map((c) => c.id))).toEqual(['x'])
  })
  it('las cifras no cuentan lo archivado; el menú cuenta solo menciones de lo silenciado', () => {
    expect(cifras([...lista, chat({ id: 's', silenciado: true, sin_leer: 5, menciones: 1 })])).toEqual({ sinLeer: 3, menciones: 2, mensajes: 5 })
  })
})

describe('mensajes', () => {
  const ahora = new Date('2026-12-14T12:00:00Z')
  const m = (id: string, autor: string, at: string, o: Partial<Comentario> = {}) => ({
    id, tipo: 'mensaje', autor_id: autor, autor: nombres[autor] ?? autor, texto: id, menciones: [], menciona_equipos: [], respuesta_a: null,
    reacciones: {}, datos: {}, editado_at: null, borrado_at: null, creado_at: at, ...o,
  }) as Comentario
  it('junta los seguidos de la misma persona en menos de 5 minutos y pone la raya de cada día', () => {
    const p = enPiezas([
      m('1', 'u1', '2026-12-13T09:00:00Z'), m('2', 'u1', '2026-12-14T09:00:00Z'), m('3', 'u1', '2026-12-14T09:03:00Z'),
      m('4', 'u1', '2026-12-14T09:20:00Z'), m('5', 'u2', '2026-12-14T09:21:00Z'), m('6', 'u2', '2026-12-14T09:22:00Z', { respuesta_a: '1' }),
    ], ahora)
    expect(p.map((x) => [x.dia, x.seguido])).toEqual([['Ayer', false], ['Hoy', false], [null, true], [null, false], [null, false], [null, false]])
  })
  it('días y horas de la lista, en hora de Madrid', () => {
    expect(etiquetaDia('2026-12-10T10:00:00Z', ahora)).toBe('Jueves, 10 de diciembre')
    expect(horaDeLista('2026-12-14T09:42:00Z', ahora)).toBe('10:42')
    expect(horaDeLista('2026-12-13T09:42:00Z', ahora)).toBe('ayer')
    expect(horaDeLista('2026-11-02T09:42:00Z', ahora)).toBe('02/11')
  })
  it('los enlaces del mensaje: solo fichas y tareas bien formadas', () => {
    expect(enlacesDe({ enlaces: [{ tipo: 'tarea', id: 't', titulo: 'T' }, { tipo: 'otra', id: 'x', titulo: 'X' }, null] })).toEqual([{ tipo: 'tarea', id: 't', titulo: 'T' }])
    expect(enlacesDe({})).toEqual([])
  })
  it('el título de una tarea hecha de un mensaje: la primera línea, como mucho 120', () => {
    expect(tituloDeTarea('\n  Revisar el 303 de Panadería Sol \nmás cosas')).toBe('Revisar el 303 de Panadería Sol')
    expect(tituloDeTarea('x'.repeat(200))).toHaveLength(118)
    expect(tituloDeTarea('   ')).toBe('Tarea del chat')
  })
  it('la vista previa: «Tú», el nombre de pila en grupos y nada en un directo', () => {
    expect(vistaPrevia(chat({ ultimo_texto: 'hola', ultimo_autor_id: 'u1' }), 'u1', nombreDe)).toBe('Tú: hola')
    expect(vistaPrevia(chat({ ultimo_texto: 'hola', ultimo_autor_id: 'u2' }), 'u1', nombreDe)).toBe('Pablo: hola')
    expect(vistaPrevia(chat({ tipo: 'directo', ultimo_texto: 'hola', ultimo_autor_id: 'u2' }), 'u1', nombreDe)).toBe('hola')
  })
})
