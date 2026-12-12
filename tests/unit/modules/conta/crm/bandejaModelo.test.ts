// tests/unit/modules/conta/crm/bandejaModelo.test.ts
//
// CW6 · Lo que decide la bandeja: vistas y cuentas, búsqueda, horas, espera, iniciales y el documento del correo.
import { describe, expect, it } from 'vitest'
import {
  colorAvatar, cuentas, documentoCorreo, enVista, espera, filtrar, horaCorta, iniciales, seLlevaFuera, sinCitar, tamano,
} from '@/modules/conta/crm/bandejaModelo'
import type { FilaBandeja } from '@/modules/conta/crm/canal'

const YO = 'u-yo'
function fila(p: Partial<FilaBandeja>): FilaBandeja {
  return {
    id: 'c', canal: 'correo', contacto: 'ana@example.org', nombre: 'Ana Pérez', registro_id: 'r1', responsable: null, estado: 'sin_contestar',
    ultima_entrada_at: '2026-12-11T17:00:00Z', ultima_salida_at: null, avisada_at: null, cliente_nombre: null,
    ultimo_at: '2026-12-11T17:00:00Z', ultimo_direccion: 'entrada', ultimo_asunto: 'Alta de autónomo', ultimo_texto: 'Hola, quiero darme de alta',
    adjuntos: false, etiquetas: [], mensajes: 1, ficha_titulo: 'Ana Pérez', ficha_correo: null, ficha_telefono: null, ficha_paso: 'Primer contacto',
    ficha_responsable: null, ficha_importe: null, ...p,
  }
}

describe('vistas', () => {
  const lista = [
    fila({ id: '1', responsable: YO }),
    fila({ id: '2', ficha_responsable: YO, estado: 'contestada' }),
    fila({ id: '3' }),
    fila({ id: '4', registro_id: null, cliente_nombre: null }),
    fila({ id: '5', registro_id: null, cliente_nombre: 'Cliente S.L.' }),
    fila({ id: '6', estado: 'cerrada', responsable: YO }),
    fila({ id: '7', canal: 'whatsapp', responsable: 'otro' }),
  ]
  it('cada una con lo suyo', () => {
    const ids = (v: Parameters<typeof enVista>[1]) => lista.filter((c) => enVista(c, v, YO)).map((c) => c.id).join('')
    expect(ids('mias')).toBe('12')
    expect(ids('sin_asignar')).toBe('3')
    expect(ids('sin_contestar')).toBe('13457')
    expect(ids('abiertas')).toBe('123457')
    expect(ids('por_clasificar')).toBe('4')
    expect(ids('clientes')).toBe('5')
    expect(ids('cerradas')).toBe('6')
  })
  it('las cuentas, también por canal', () => {
    expect(cuentas(lista, YO, 'todo').abiertas).toBe(6)
    expect(cuentas(lista, YO, 'whatsapp')).toMatchObject({ abiertas: 1, mias: 0, sin_contestar: 1 })
  })
  it('buscar sin tildes, todas las palabras, también en etiquetas', () => {
    const l = [fila({ id: 'a' }), fila({ id: 'b', ultimo_asunto: 'Renta', etiquetas: ['altas@'] })]
    expect(filtrar(l, 'abiertas', YO, 'todo', 'autonomo alta', null).map((c) => c.id)).toEqual(['a'])
    expect(filtrar(l, 'abiertas', YO, 'todo', 'altas@', null).map((c) => c.id)).toEqual(['b'])
    expect(filtrar(l, 'abiertas', YO, 'todo', '', 'altas@').map((c) => c.id)).toEqual(['b'])
  })
})

describe('horas y espera (hora de Madrid)', () => {
  const ahora = new Date('2026-12-11T18:30:00Z') // 19:30 en Madrid
  it('hoy la hora, ayer «ayer», este año el día, otro año con año', () => {
    expect(horaCorta('2026-12-11T17:40:00Z', ahora)).toBe('18:40')
    expect(horaCorta('2026-12-10T22:00:00Z', ahora)).toBe('ayer')
    expect(horaCorta('2026-12-09T10:00:00Z', ahora)).toBe('9 dic')
    expect(horaCorta('2025-12-09T10:00:00Z', ahora)).toBe('9/12/25')
    expect(horaCorta('2026-12-10T23:30:00Z', ahora)).toBe('00:30')
  })
  it('espera: minutos, horas, días; urgente desde 2 h', () => {
    expect(espera({ estado: 'sin_contestar', ultima_entrada_at: '2026-12-11T18:10:00Z' }, ahora)).toEqual({ texto: '20 min', urgente: false })
    expect(espera({ estado: 'sin_contestar', ultima_entrada_at: '2026-12-11T16:00:00Z' }, ahora)).toEqual({ texto: '2 h', urgente: true })
    expect(espera({ estado: 'sin_contestar', ultima_entrada_at: '2026-12-10T10:00:00Z' }, ahora)).toEqual({ texto: '1 día', urgente: true })
    expect(espera({ estado: 'contestada', ultima_entrada_at: '2026-12-10T10:00:00Z' }, ahora)).toBeNull()
  })
})

describe('avatar, tamaños y el correo', () => {
  it('iniciales', () => {
    expect(iniciales('Ana Pérez García', 'x')).toBe('AG')
    expect(iniciales('"Ñandú"', 'x')).toBe('ÑA')
    expect(iniciales(null, 'info@example.org')).toBe('IN')
  })
  it('el color del avatar es estable y entre 1 y 8', () => {
    expect(colorAvatar('ana@example.org')).toBe(colorAvatar('ana@example.org'))
    expect(colorAvatar('x')).toBeGreaterThanOrEqual(1)
    expect(colorAvatar('x')).toBeLessThanOrEqual(8)
  })
  it('tamaños', () => {
    expect(tamano(900)).toBe('900 B')
    expect(tamano(250_000)).toBe('244 KB')
    expect(tamano(3_500_000)).toBe('3,3 MB')
  })
  it('el documento del correo: sin scripts ni on…=, enlaces fuera, y el texto escapado', () => {
    const d = documentoCorreo('<p onclick="x()">Hola</p><script>alert(1)</script><a href="https://example.org">e</a>', null)
    expect(d).not.toMatch(/<script>alert|onclick/)
    expect(d).toContain('<base target="_blank">')
    expect(d).toContain("script-src 'none'")
    expect(documentoCorreo(null, '<b>no</b>')).toContain('&lt;b&gt;no&lt;/b&gt;')
  })
  it('separa lo citado del texto nuevo', () => {
    expect(sinCitar('Vale, gracias\n\nEl jue, 11 dic 2026, 18:00, Ana <ana@example.org> escribió:\n> Hola')).toEqual({
      nuevo: 'Vale, gracias', citado: 'El jue, 11 dic 2026, 18:00, Ana <ana@example.org> escribió:\n> Hola',
    })
    expect(sinCitar('Solo esto').citado).toBeNull()
  })
})

describe('CRM09 · copiadas de Bitrix24', () => {
  const bx = (p: Partial<FilaBandeja>) => fila({ canal: 'whatsapp', externo_crm: 'bitrix24', externo_hasta: '2026-12-11T17:00:00Z', ...p })
  it('se contestan en Bitrix24: ni «Sin contestar» ni espera; «Sin asignar» solo si allí no tienen responsable', () => {
    const lista = [bx({ id: 'a', externo_responsable: 'Trabajadora Inventada' }), bx({ id: 'b', externo_responsable: null }), fila({ id: 'c' })]
    const ids = (v: Parameters<typeof enVista>[1]) => lista.filter((c) => enVista(c, v, YO)).map((c) => c.id).join('')
    expect(ids('sin_contestar')).toBe('c')
    expect(ids('sin_asignar')).toBe('bc')
    expect(ids('abiertas')).toBe('abc')
    expect(espera(lista[0], new Date('2026-12-11T18:30:00Z'))).toBeNull()
  })
  it('si después escribe por el WhatsApp de Sumied, vuelve a contar como cualquier otra', () => {
    const c = bx({ externo_responsable: 'Trabajadora Inventada', ultima_entrada_at: '2026-12-11T18:00:00Z' })
    expect(seLlevaFuera(c)).toBe(false)
    expect(enVista(c, 'sin_contestar', YO)).toBe(true)
    expect(espera(c, new Date('2026-12-11T18:30:00Z'))).toEqual({ texto: '30 min', urgente: false })
    expect(seLlevaFuera(fila({}))).toBe(false)
  })
})
