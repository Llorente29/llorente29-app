// CRMP1 · Las plantillas de serie y las respuestas de «/». Datos inventados.
import { describe, it, expect } from 'vitest'
import { AREAS, CATALOGO } from '@/modules/conta/crm/plantillas/catalogo'
import { VISTAS, aTiempo, areasDe, borradorDe, filaDeSerie, fraseAnadidas, porAnadir, usoDe, validar, vistaDe, type TareaDePlantilla } from '@/modules/conta/crm/plantillas/modelo'
import {
  RESPUESTAS_DE_SERIE, buscandoRespuesta, faltaEnRespuesta, filtrarRespuestas, fraseSinEscribir, meterRespuesta, porEscribir, rellenarRespuesta, sinEscribir,
} from '@/modules/conta/crm/plantillas/respuestas'

describe('CRMP1 · de serie', () => {
  it('ninguna se repite y todas pasan las reglas de la base', () => {
    expect(new Set(CATALOGO.map((d) => d.nombre.toLowerCase())).size).toBe(CATALOGO.length)
    for (const d of CATALOGO) {
      const f = filaDeSerie(d), v = validar(borradorDe({ ...f, id: 'x', creado_at: '', archivado_at: null }))
      expect(v.ok, d.nombre).toBe(true)
      expect(f.etiquetas).toEqual([d.area]); expect(f.listas[0].puntos.length).toBeGreaterThan(0); expect(f.dias_vence).toBeNull()
    }
    expect(AREAS).toHaveLength(9)
  })
  it('no deja rastros del catálogo de trabajo: claves, corchetes ni el 037, que ya no existe', () => {
    for (const d of CATALOGO) expect(`${d.nombre} ${d.quien} ${d.plazo} ${d.pasos.join(' ')}`).not.toMatch(/\b[A-Z]\d\d\b|[[\]§]|037|\bFD\d|undefined/)
  })
  it('solo ofrece las que faltan, sin mirar tildes ni mayúsculas', () => {
    const f = porAnadir(CATALOGO, [{ nombre: 'ALTA DE AUTONOMO' }, { nombre: 'Otra' }])
    expect(f).toHaveLength(CATALOGO.length - 1); expect(f.some((d) => d.nombre === 'Alta de autónomo')).toBe(false)
  })
  it('dice cuántas ha añadido', () => {
    expect(fraseAnadidas(0)).toContain('ninguna'); expect(fraseAnadidas(5, 'Laboral')).toContain('Añadidas 5 plantillas de Laboral.')
  })
  it('las áreas, de más a menos', () => {
    expect(areasDe([{ etiquetas: ['B'] }, { etiquetas: ['A'] }, { etiquetas: ['B'] }, { etiquetas: [] }])).toEqual([{ area: 'B', n: 2 }, { area: 'A', n: 1 }])
  })
  it('las vistas: solo lo que existe', () => {
    expect(VISTAS.map((v) => v.id)).toEqual(['biblioteca', 'repite', 'serie', 'respuestas']); expect(vistaDe('mercado').id).toBe('biblioteca')
  })
})

describe('CRMP1 · el uso, de una vez', () => {
  const t = (x: Partial<TareaDePlantilla>): TareaDePlantilla => ({ plantilla_id: 'p', creado_at: '2026-12-01T10:00:00Z', vence_at: null, hecha_at: null, archivado_at: null, ...x })
  const ahora = new Date('2026-12-26T12:00:00Z')
  const ts = [t({ vence_at: '2026-12-20T10:00:00Z' }), t({ creado_at: '2026-12-10T10:00:00Z', vence_at: '2026-12-30T10:00:00Z' }), t({ archivado_at: '2026-12-02T10:00:00Z' }),
    t({ vence_at: '2026-12-10T10:00:00Z', hecha_at: '2026-12-09T10:00:00Z' }), t({ plantilla_id: 'q', vence_at: '2026-12-10T10:00:00Z', hecha_at: '2026-12-11T10:00:00Z' }), t({ plantilla_id: 'q', vence_at: '2026-01-10T10:00:00Z', hecha_at: '2026-01-09T10:00:00Z' })]
  it('cuenta usadas, en curso y pasadas de fecha', () => {
    expect(usoDe(ts, ahora).get('p')).toEqual({ uso: 4, enCurso: 2, vencidas: 1, ultimoUso: '2026-12-10T10:00:00Z' })
  })
  it('a tiempo: de las hechas en 90 días que tenían fecha', () => { expect(aTiempo(ts, ahora)).toEqual({ hechas: 2, bien: 1 }) })
})

describe('CRMP1 · respuestas', () => {
  it('rellena lo que sabe y no deja huecos raros con lo que no', () => {
    expect(rellenarRespuesta('Hola {nombre}: soy {yo}, de {despacho}.', { nombre: 'Bar Imaginario', yo: 'Ana Ejemplo', despacho: 'Gestoría Inventada' })).toBe('Hola Bar Imaginario: soy Ana Ejemplo, de Gestoría Inventada.')
    expect(rellenarRespuesta('Hola {nombre}: ya está.', { nombre: null, yo: null, despacho: null })).toBe('Hola: ya está.')
  })
  it('no deja mandarla sin escribir lo que va entre corchetes, y lo que escribe la persona no cuenta', () => {
    const trajo = porEscribir('Son [importe] antes del [día]. [importe]')
    expect(trajo).toEqual(['[importe]', '[día]'])
    expect(fraseSinEscribir(sinEscribir('Son 50 € antes del [día]', trajo))).toBe('Antes de mandarlo, escribe [día].')
    expect(fraseSinEscribir(sinEscribir('Son 50 € el lunes [ver anexo]', trajo))).toBeNull()
    expect(fraseSinEscribir(['[a1]', '[b1]', '[c1]'])).toBe('Antes de mandarlo, escribe [a1], [b1] y [c1].')
  })
  it('«/» solo abre la lista al principio de una línea', () => {
    expect(buscandoRespuesta('/', 1)).toEqual({ desde: 0, busca: '' }); expect(buscandoRespuesta('Hola\n/', 6)).toEqual({ desde: 5, busca: '' })
    expect(buscandoRespuesta('el 1/', 5)).toBeNull(); expect(buscandoRespuesta('y/o', 2)).toBeNull()
  })
  it('se pone donde estaba el cursor y deja elegido lo primero que hay que escribir', () => {
    const m = meterRespuesta('Antes\n/\nDespués', 6, 7, 'Son [importe].')
    expect(m.texto).toBe('Antes\nSon [importe].\nDespués'); expect(m.texto.slice(m.desde, m.hasta)).toBe('[importe]')
    expect(meterRespuesta('', 0, 0, 'Hola')).toEqual({ texto: 'Hola', desde: 4, hasta: 4 })
  })
  it('busca por palabras sueltas, y primero las que lo llevan en el nombre', () => {
    const l = [{ nombre: 'Uno', area: null, texto: 'nóminas de enero' }, { nombre: 'Nóminas enviadas', area: 'Laboral', texto: 'x' }]
    expect(filtrarRespuestas(l, 'nomina').map((x) => x.nombre)).toEqual(['Nóminas enviadas', 'Uno']); expect(filtrarRespuestas(l, 'nomina enero')).toHaveLength(1); expect(filtrarRespuestas(l, '')).toHaveLength(2)
  })
  it('las de serie se pueden guardar y no se repiten; un hueco inventado, no', () => {
    expect(new Set(RESPUESTAS_DE_SERIE.map((r) => r.nombre.toLowerCase())).size).toBe(RESPUESTAS_DE_SERIE.length)
    for (const r of RESPUESTAS_DE_SERIE) expect(faltaEnRespuesta({ id: null, ...r }), r.nombre).toBeNull()
    expect(faltaEnRespuesta({ id: null, nombre: 'X', area: '', texto: 'Hola {nif}' })).toContain('{nif}'); expect(faltaEnRespuesta({ id: null, nombre: ' ', area: '', texto: 'x' })).toContain('nombre')
  })
})
