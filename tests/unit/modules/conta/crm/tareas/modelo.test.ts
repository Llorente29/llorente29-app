// tests/unit/modules/conta/crm/tareas/modelo.test.ts
//
// CRM05 · Las cuentas de la pantalla de tareas: el grupo de «Mis tareas» en Madrid, el progreso, el tiempo, la ruta de
// un archivo y la raya «Nuevos mensajes».
import { describe, expect, it } from 'vitest'
import {
  agruparPorPlazo, diaMadrid, plazo, primeroSinLeer, progreso, rutaArchivo, tiempo, type Comentario,
} from '@/modules/conta/crm/tareas/modelo'
import * as m from '@/modules/conta/crm/tareas/modelo'

// Miércoles 9/12/2026 a las 10:00 de Madrid (09:00 UTC).
const AHORA = new Date('2026-12-09T09:00:00Z')

describe('plazo', () => {
  it('vencida es la que pasó su hora; hoy, la de más tarde hoy en Madrid', () => {
    expect(plazo({ estado: 'pendiente', vence_at: '2026-12-09T08:59:00Z' }, AHORA)).toBe('vencidas')
    expect(plazo({ estado: 'pendiente', vence_at: '2026-12-09T22:30:00Z' }, AHORA)).toBe('hoy') // 23:30 en Madrid
    expect(plazo({ estado: 'pendiente', vence_at: '2026-12-09T23:30:00Z' }, AHORA)).toBe('semana') // ya jueves en Madrid
  })
  it('esta semana acaba el domingo', () => {
    expect(plazo({ estado: 'en_curso', vence_at: '2026-12-13T20:00:00Z' }, AHORA)).toBe('semana')
    expect(plazo({ estado: 'en_curso', vence_at: '2026-12-14T08:00:00Z' }, AHORA)).toBe('despues')
  })
  it('un domingo, «esta semana» es solo el domingo', () => {
    const domingo = new Date('2026-12-13T09:00:00Z')
    expect(plazo({ estado: 'pendiente', vence_at: '2026-12-14T09:00:00Z' }, domingo)).toBe('despues')
  })
  it('sin fecha y cerradas', () => {
    expect(plazo({ estado: 'esperando', vence_at: null }, AHORA)).toBe('sin_fecha')
    expect(plazo({ estado: 'hecha', vence_at: '2026-12-01T09:00:00Z' }, AHORA)).toBe('cerradas')
    expect(plazo({ estado: 'cancelada', vence_at: null }, AHORA)).toBe('cerradas')
  })
})

describe('agruparPorPlazo', () => {
  it('en el orden de siempre, sin grupos vacíos y sin perder ninguna', () => {
    const t = [
      { id: 'a', estado: 'pendiente' as const, vence_at: null },
      { id: 'b', estado: 'pendiente' as const, vence_at: '2026-12-01T09:00:00Z' },
      { id: 'c', estado: 'hecha' as const, vence_at: null },
      { id: 'd', estado: 'pendiente' as const, vence_at: '2026-12-09T15:00:00Z' },
    ]
    const g = agruparPorPlazo(t, AHORA)
    expect(g.map((x) => x.clave)).toEqual(['vencidas', 'hoy', 'sin_fecha', 'cerradas'])
    expect(g.flatMap((x) => x.tareas).length).toBe(t.length)
  })
})

describe('textos', () => {
  it('progreso, tiempo y día en Madrid', () => {
    expect(progreso(5, 14)).toEqual({ texto: '5 de 14', porcentaje: 36 })
    expect(progreso(0, 0)).toEqual({ texto: '', porcentaje: 0 })
    expect(tiempo(85)).toBe('1 h 25 min')
    expect(tiempo(120)).toBe('2 h')
    expect(tiempo(0)).toBe('0 min')
    expect(diaMadrid(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
  })
  it('la ruta del archivo empieza por la cuenta (la política del bucket lo mira) y limpia el nombre', () => {
    const r = rutaArchivo('c01a0000-0000-4000-8000-00000000000a', 'tarea', 't1', 'Modelo 303 1.º trimestre (copia).pdf', 'u1')
    expect(r).toBe('c01a0000-0000-4000-8000-00000000000a/tarea/t1/u1-Modelo_303_1._trimestre_copia_.pdf')
    expect(rutaArchivo('c', 'conversacion', 'x', '###', 'u')).toBe('c/conversacion/x/u-archivo')
  })
})

describe('primeroSinLeer', () => {
  const c = (id: string, autor: string, at: string, extra: Partial<Comentario> = {}): Comentario => ({
    id, tipo: 'mensaje', autor_id: autor, autor: autor, texto: id, menciones: [], menciona_equipos: [], respuesta_a: null,
    reacciones: {}, datos: {}, editado_at: null, borrado_at: null, creado_at: at, archivos: [], objeto: 'tarea', objeto_id: 't',
    leido_hasta: '2026-12-09T09:00:00Z', ...extra,
  })
  it('el más antiguo de otros después de lo leído; lo mío y lo de sistema no cuentan', () => {
    const lista = [ // del más nuevo al más antiguo, como la base
      c('4', 'otro', '2026-12-09T09:30:00Z'),
      c('3', 'yo', '2026-12-09T09:20:00Z'),
      c('2', 'otro', '2026-12-09T09:10:00Z'),
      c('s', 'otro', '2026-12-09T09:05:00Z', { tipo: 'sistema' }),
      c('1', 'otro', '2026-12-09T08:00:00Z'),
    ]
    expect(primeroSinLeer(lista, 'yo')).toBe('2')
    expect(primeroSinLeer(lista.map((x) => ({ ...x, leido_hasta: '2026-12-09T10:00:00Z' })), 'yo')).toBeNull()
  })
})

describe('entrega 2 · menciones y calendario', () => {
  it('detecta la mención que se escribe y la vigente', () => {
    expect(m.mencionEnCurso('Hola @an', 8)).toEqual({ desde: 5, busca: 'an' })
    expect(m.mencionEnCurso('correo@x', 8)).toBeNull()
    expect(m.mencionEnCurso('@', 1)).toEqual({ desde: 0, busca: '' })
    const p = [{ user_id: 'u1', nombre: 'Ana Pérez', correo: 'ana@x.es' }, { user_id: 'u2', nombre: 'Luis Gil', correo: 'lg@x.es' }]
    expect(m.candidatas(p, 'per').map((x) => x.user_id)).toEqual(['u1'])
    expect(m.candidatas(p, 'lg').map((x) => x.user_id)).toEqual(['u2'])
    expect(m.mencionesVigentes('ok @Ana Pérez', p)).toEqual(['u1'])
    expect(m.trozosConMenciones('ok @Ana Pérez y @Luis Gil.', ['Ana Pérez', 'Luis Gil']).filter((t) => t.mencion).map((t) => t.texto))
      .toEqual(['@Ana Pérez', '@Luis Gil'])
  })
  it('arma el mes de lunes a domingo', () => {
    const d = m.diasDelMes(2026, 12)
    expect(d[0]).toEqual({ dia: '2026-11-30', delMes: false })
    expect(d.length % 7).toBe(0)
    expect(d.filter((x) => x.delMes).length).toBe(31)
  })
  it('convierte la hora de Madrid en invierno y en verano', () => {
    expect(m.instanteMadrid('2026-12-14', '18:00')).toBe('2026-12-14T17:00:00.000Z')
    expect(m.instanteMadrid('2026-07-14', '18:00')).toBe('2026-07-14T16:00:00.000Z')
    expect(m.moverAlDia('2026-12-10T08:30:00Z', '2026-12-15')).toBe('2026-12-15T08:30:00.000Z')
    expect(m.aCampoFecha('2026-12-14T17:00:00Z')).toBe('2026-12-14T18:00')
    expect(m.deCampoFecha('2026-12-14T18:00')).toBe('2026-12-14T17:00:00.000Z')
  })
})

describe('TAR1 · pasos como datos', () => {
  const paso = (orden: number, lista: string, hecho: boolean) => ({ lista, orden, hecho_at: hecho ? '2026-12-20T10:00:00Z' : null })
  it('agrupa por fase en el orden de los pasos, con sus hechos', () => {
    const f = m.agruparPorFase([paso(3, 'Cobrar', false), paso(1, 'Preparar', true), paso(2, 'Preparar', false), paso(4, 'Cobrar', false)])
    expect(f.map((x) => [x.nombre, x.puntos.map((p) => p.orden), x.hechos])).toEqual([['Preparar', [1, 2], 1], ['Cobrar', [3, 4], 0]])
  })
  it('el siguiente paso es el primero sin hacer; con todos hechos, ninguno', () => {
    expect(m.siguientePaso([paso(2, 'A', false), paso(1, 'A', true), paso(3, 'B', false)])?.orden).toBe(2)
    expect(m.siguientePaso([paso(1, 'A', true)])).toBeNull()
    expect(m.siguientePaso([])).toBeNull()
  })
  it('relativoDias cuenta días de Madrid: hoy, mañana, en N días, hace N días', () => {
    expect(m.relativoDias('2026-12-09T22:30:00Z', AHORA)).toBe('hoy') // 23:30 en Madrid
    expect(m.relativoDias('2026-12-09T23:30:00Z', AHORA)).toBe('mañana') // ya jueves
    expect(m.relativoDias('2026-12-10T09:00:00Z', AHORA)).toBe('mañana')
    expect(m.relativoDias('2026-12-14T09:00:00Z', AHORA)).toBe('en 5 días')
    expect(m.relativoDias('2026-12-08T09:00:00Z', AHORA)).toBe('ayer')
    expect(m.relativoDias('2026-12-05T09:00:00Z', AHORA)).toBe('hace 4 días')
    expect(m.relativoDias(null, AHORA)).toBe('')
  })
})
