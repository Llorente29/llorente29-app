// tests/unit/modules/conta/certificados/modelo.test.ts
//
// CRT02 · Las cuentas de Certificados y notificaciones: días en Madrid, «para abrirla», cifras que salen de las mismas
// filas, grupos de caducidad (los caducados no se esconden), el correo del apoderamiento y la guarda de claves.
import { describe, expect, it } from 'vitest'
import {
  cifras, correoApoderamiento, diasHasta, enlaceCorreo, fecha, gruposCaducidad, paraAbrirla, pareceClave, quePasa,
} from '@/modules/conta/certificados/modelo'

// Viernes 11/12/2026 a las 23:30 de Madrid (22:30 UTC): ya es el día 11 en Madrid aunque en UTC falte poco.
const AHORA = new Date('2026-12-11T22:30:00Z')

describe('días en Madrid', () => {
  it('cuenta desde el día de Madrid', () => {
    expect(diasHasta('2026-12-12', AHORA)).toBe(1)
    expect(diasHasta('2026-12-11', AHORA)).toBe(0)
    expect(diasHasta('2026-12-01', AHORA)).toBe(-10)
  })
  it('a las 00:30 de Madrid ya es el día siguiente', () => {
    expect(diasHasta('2026-12-12', new Date('2026-12-11T23:30:00Z'))).toBe(0)
  })
  it('fecha en DD/MM/AAAA', () => {
    expect(fecha('2027-01-18')).toBe('18/01/2027')
    expect(fecha('2026-12-11T23:30:00Z')).toBe('12/12/2026')
    expect(fecha(null)).toBe('—')
  })
})

describe('para abrirla', () => {
  it('sin abrir: quedan días, en rojo a 1 día', () => {
    expect(paraAbrirla({ estado: 'sin_abrir', abrir_hasta: '2026-12-12T10:00:00Z', abierta_at: null, abierta_por: null }, AHORA))
      .toEqual({ texto: 'Caduca mañana', detalle: 'hasta el 12/12/2026', color: 'rojo' })
    expect(paraAbrirla({ estado: 'sin_abrir', abrir_hasta: '2026-12-14T10:00:00Z', abierta_at: null, abierta_por: null }, AHORA).color).toBe('ambar')
    expect(paraAbrirla({ estado: 'sin_abrir', abrir_hasta: '2026-12-20T10:00:00Z', abierta_at: null, abierta_por: null }, AHORA).texto).toBe('Quedan 9 días')
  })
  it('caducada sin abrir: se dio por notificada', () => {
    expect(paraAbrirla({ estado: 'caducada', abrir_hasta: '2026-12-01T10:00:00Z', abierta_at: null, abierta_por: null }, AHORA).detalle).toBe('se dio por notificada')
  })
})

describe('cifras de la bandeja', () => {
  it('salen de las mismas filas', () => {
    const filas = [
      { estado: 'sin_abrir' as const, abrir_hasta: '2026-12-12T10:00:00Z' },
      { estado: 'sin_abrir' as const, abrir_hasta: '2026-12-20T10:00:00Z' },
      { estado: 'abierta' as const, abrir_hasta: '2026-12-01T10:00:00Z' },
      { estado: 'caducada' as const, abrir_hasta: '2026-11-01T10:00:00Z' },
    ]
    expect(cifras(filas, AHORA)).toEqual({ sin_abrir: 2, urgentes: 1, abierta: 1, contestada: 0, caducada: 1, todas: 4 })
  })
})

describe('caducidades y apoderamientos', () => {
  it('los caducados salen en su grupo, primero', () => {
    const g = gruposCaducidad([{ quedan: -200 }, { quedan: 20 }, { quedan: 60 }])
    expect(g.map((x) => [x.titulo, x.filas.length])).toEqual([['Ya caducados', 1], ['En los próximos 30 días', 1], ['Más adelante', 1]])
    expect(gruposCaducidad([{ quedan: 45 }]).map((x) => x.titulo)).toEqual(['Más adelante'])
  })
  it('qué pasa, en palabras', () => {
    expect(quePasa('nunca')).toBe('Nunca lo ha dado')
    expect(quePasa('pedido')).toBe('Pedido y sin firmar')
    expect(quePasa('caduco:30/11/2026')).toBe('Caducó el 30/11/2026')
  })
})

describe('correo del apoderamiento', () => {
  it('lleva GENERALNOT y el NIF del despacho', () => {
    const c = correoApoderamiento({ cliente: 'Cliente Inventado, S.L.', despacho: 'Despacho de Prueba', nifDespacho: 'B00000000' })
    expect(c.cuerpo).toContain('GENERALNOT')
    expect(c.cuerpo).toContain('B00000000')
    expect(enlaceCorreo('cliente@example.com', c)).toMatch(/^mailto:cliente%40example\.com\?subject=Necesitamos/)
  })
  it('sin NIF del despacho no se inventa uno', () => {
    expect(correoApoderamiento({ cliente: 'X', despacho: 'Y', nifDespacho: null }).cuerpo).toContain('el NIF del despacho')
  })
})

describe('nunca una clave', () => {
  it('reconoce un bloque PEM', () => {
    expect(pareceClave('-----BEGIN ' + 'PRIV' + 'ATE KEY----- abc')).toBe(true)
    expect(pareceClave('La contraseña la tiene el cliente')).toBe(false)
  })
})
