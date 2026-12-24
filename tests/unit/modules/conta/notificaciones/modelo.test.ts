// tests/unit/modules/conta/notificaciones/modelo.test.ts
//
// NOT1 · Lo que decide el buzón sin leer nada: qué fecha manda, cuánto queda (en Madrid), el orden, las pestañas y los filtros. Datos inventados.
import { describe, expect, it } from 'vitest'
import { clienteDe, diasDeAviso, direccionMsNotifica, enPestana, ordenar, pestanaDe, pestanas, plazo, salen, viaDe, type Estado, type Notificacion } from '@/modules/conta/notificaciones/modelo'

// 23:30 en Madrid del 11/12/2026: en UTC falta poco para el 12.
const AHORA = new Date('2026-12-11T22:30:00Z')
const n = (id: string, estado: Estado, x: Partial<Notificacion> = {}): Notificacion => ({
  id, party_id: 'p', cliente: 'Bar Inventado SL', nif: 'B00000000', notificado: null, organismo: 'Agencia Tributaria', via: 'dehu', tipo: 'requerimiento', asunto: 'Asunto inventado',
  detalle: null, referencia: null, puesta_at: '2026-12-01T08:00:00Z', abrir_hasta: '2026-12-13T22:59:00Z', estado, estado_origen: null, abierta_at: null, abierta_por: null,
  plazo_hasta: null, contestada_at: null, responsable_id: null, responsable: null, tarea_id: null, origen: 'manual', creado_at: '2026-12-01T08:00:00Z', documentos: 0, ...x,
})

describe('el plazo', () => {
  it('sin abrir manda la fecha para abrirla; abierta, la de contestar', () => {
    expect(plazo(n('a', 'sin_abrir'), AHORA)).toEqual({ texto: 'Quedan 2 días', detalle: 'para abrirla, 13/12/2026', prisa: 'duda' })
    expect(plazo(n('a', 'abierta', { plazo_hasta: '2026-12-12' }), AHORA)).toEqual({ texto: 'Mañana', detalle: 'para contestar, 12/12/2026', prisa: 'falta' })
    expect(plazo(n('a', 'abierta', { plazo_hasta: '2026-12-11' }), AHORA).texto).toBe('Hoy')
    expect(plazo(n('a', 'abierta', { plazo_hasta: '2026-12-10' }), AHORA).texto).toBe('Venció hace 1 día')
    expect(plazo(n('a', 'abierta', { plazo_hasta: '2027-01-20' }), AHORA).prisa).toBe('normal')
    expect(plazo(n('a', 'abierta'), AHORA).texto).toBe('Sin plazo')
  })
  it('la que ya está recogida y sin plazo, y la que se pasó, en rojo', () => {
    expect(plazo(n('a', 'por_revisar'), AHORA).prisa).toBe('falta')
    expect(plazo(n('a', 'caducada'), AHORA)).toMatchObject({ texto: 'Pasó el 13/12/2026', prisa: 'falta' })
  })
})

describe('la lista', () => {
  const filas = [n('cerrada', 'contestada'), n('lejos', 'abierta', { plazo_hasta: '2027-01-20' }), n('sin', 'abierta'), n('abrir', 'sin_abrir'), n('pasada', 'caducada'),
    n('revisar', 'por_revisar', { cliente: null, notificado: 'PÉREZ INVENTADA', puesta_at: '2026-12-05T08:00:00Z' }), n('vencida', 'abierta', { plazo_hasta: '2026-12-01', responsable_id: 'u1' })]
  it('primero lo que ya corre, después por el día que manda, al final lo que no tiene plazo y lo cerrado', () => {
    expect(ordenar(filas).map((f) => f.id)).toEqual(['revisar', 'pasada', 'vencida', 'abrir', 'lejos', 'sin', 'cerrada'])
  })
  it('las pestañas de lo pendiente suman lo pendiente, y con lo cerrado, todas', () => {
    const p = Object.fromEntries(pestanas(filas).map((x) => [x.id, x.n]))
    expect(p).toEqual({ pendientes: 6, revisar: 1, abrir: 2, contestar: 3, cerradas: 1 })
    expect(filas.every((f) => enPestana(f, 'pendientes') || enPestana(f, 'cerradas'))).toBe(true)
    expect(pestanaDe('contestar')).toBe('contestar'); expect(pestanaDe('lo que sea')).toBe('pendientes')
  })
  it('busca sin tildes, también a quién va dirigida, y por quien la lleva', () => {
    expect(salen(filas, 'pendientes', 'perez', '').map((f) => f.id)).toEqual(['revisar'])
    expect(salen(filas, 'pendientes', '', 'u1').map((f) => f.id)).toEqual(['vencida'])
    expect(salen(filas, 'pendientes', '', 'nadie')).toHaveLength(5)
  })
})

describe('los formularios', () => {
  it('los días de aviso', () => {
    expect(diasDeAviso('1, 5 y 2')).toEqual([5, 2, 1]); expect(diasDeAviso('5,5')).toEqual([5])
    for (const mal of ['', '0', 'a', '2.5', '90']) expect(diasDeAviso(mal)).toBeNull()
  })
  it('el cliente, por su nombre entero o su NIF; con dos iguales, ninguno', () => {
    const c = [{ party_id: '1', nombre: 'Bar Inventado', nif: 'B00000000' }, { party_id: '2', nombre: 'Doble', nif: null }, { party_id: '3', nombre: 'Doble', nif: null }]
    expect(clienteDe(c, 'bar inventado · b00000000')?.party_id).toBe('1'); expect(clienteDe(c, 'B00000000')?.party_id).toBe('1')
    expect(clienteDe(c, 'Bar')).toBeNull(); expect(clienteDe(c, 'Doble')).toBeNull(); expect(clienteDe(c, '')).toBeNull()
  })
  it('por dónde llega y la dirección de MsNotifica', () => {
    expect(viaDe('Seguridad Social (TGSS)')).toBe('seg_social'); expect(viaDe('Agencia Tributaria')).toBe('dehu')
    expect(direccionMsNotifica('https://x.supabase.co/', 'abc')).toBe('https://x.supabase.co/functions/v1/conta-msnotifica?k=abc')
  })
})
