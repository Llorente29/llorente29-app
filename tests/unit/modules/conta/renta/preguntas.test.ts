// REN14 · Lo que contesta el cliente en el enlace de su renta, en el servidor: cómo se limpia, qué falta y qué ficheros valen.
import { describe, expect, it } from 'vitest'
import { COMUNIDADES } from '@/modules/conta/renta/mesa/comunidades'
import { APARTADOS } from '@/modules/conta/renta/prerenta/ingresos'
import { COMUNIDADES_RENTA, leerRespuestas, loQueFalta, PREGUNTAS, tipoDe, tipoPorDentro } from '../../../../../supabase/functions/_shared/renta/papeles.ts'

const todoNo = Object.fromEntries(PREGUNTAS.map((p) => [p.clave, { quien: 'no', detalle: '' }]))
const bien = { nacimiento: '1980-05-01', comunidad: 'madrid', vivienda: 'propia', civil: 'soltero', hijos: [], mayores: [], discapacidad: '', apartados: todoNo, aparte: '' }

describe('REN14 · lo que llega', () => {
  it('las preguntas y las comunidades son las de la renta', () => {
    expect(PREGUNTAS.map((p) => p.clave)).toEqual(APARTADOS.map((a) => a.clave))
    expect(COMUNIDADES_RENTA.filter((c) => c.clave !== 'foral')).toEqual(COMUNIDADES)
  })
  it('se queda solo con lo que se pregunta y con su forma', () => {
    expect(leerRespuestas(null)).toEqual({ hijos: [], mayores: [], discapacidad: '', apartados: {}, aparte: '' })
    const r = leerRespuestas({ ...bien, nacimiento: '1980-02-31', comunidad: 'marte', otra: 1, hijos: [{ nombre: 'A\u0000B', nacimiento: 'x', mas: 2 }], apartados: { trabajo: { quien: 'dos', detalle: 5 }, casas: { quien: 'quizas' }, raro: { quien: 'no' } } })
    expect(r).toEqual({ vivienda: 'propia', civil: 'soltero', hijos: [{ nombre: 'A B', nacimiento: '' }], mayores: [], discapacidad: '', apartados: { trabajo: { quien: 'yo', detalle: '' } }, aparte: '' })
    expect(leerRespuestas({ hijos: Array(50).fill({}) }).hijos).toHaveLength(12)
  })
  it('dice lo primero que falta', () => {
    expect(loQueFalta(leerRespuestas(bien), 2026)).toBeNull()
    expect(loQueFalta(leerRespuestas({ ...bien, civil: 'casado' }), 2026)?.donde).toBe('conyuge')
    expect(loQueFalta(leerRespuestas({ ...bien, hijos: [{ nombre: 'Leo', nacimiento: '2027-01-01' }] }), 2026)?.donde).toBe('hijos-0')
    expect(loQueFalta(leerRespuestas({ ...bien, apartados: { ...todoNo, casas: undefined } }), 2026)?.donde).toBe('casas')
  })
  it('los ficheros: por su tipo, por su nombre y por dentro', () => {
    expect([tipoDe('a.pdf', 'application/pdf'), tipoDe('IMG.HEIC', ''), tipoDe('a.html', 'text/html'), tipoDe('a.pdf', 'text/html'), tipoDe('a.exe', '')]).toEqual(['application/pdf', 'image/heic', null, null, null])
    const b = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
    expect([b('%PDF-1.7'), b('\xff\xd8\xff\xe0'), b('\x89PNG\r\n'), b('RIFF0000WEBP'), b('0000ftypheic'), b('0000ftypmif1'), b('0000ftypisom'), b('<html>'), b('')].map(tipoPorDentro))
      .toEqual(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', null, null, null])
  })
})
