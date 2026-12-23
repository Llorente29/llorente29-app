// tests/unit/modules/conta/crm/tareas/lista.test.ts
//
// TAR2 / TAR3 · Las cuentas de la lista y la ficha: columnas por plazo, el día que se pone al soltar, las fechas de un clic, los filtros y
// los grupos; y, de la ficha, número de paso, hitos, ruta que existe y resumen.
import { describe, expect, it } from 'vitest'
import {
  agruparPorColumna, columna, COLUMNAS, diaDeColumna, diaMadrid, fechaDeFila, filtrarTareas, gruposDe, hitosDe, NADIE, opcionesDeFecha, opcionesDeRecordatorio, opcionesDeRepetir, pasosNumerados,
  resumenPlazo, rutaExiste, textoRepetir, venceElDia, VISTAS_LISTA, vistaDeDireccion, type FiltroLista, type TareaFila,
} from '@/modules/conta/crm/tareas/modelo'

const AHORA = new Date('2026-12-09T09:00:00Z') // miércoles 9/12 10:00 Madrid

const V = (vence_at: string | null, estado: TareaFila['estado'] = 'pendiente') => ({ estado, vence_at })
const DOMINGO = new Date('2026-12-13T09:00:00Z')

describe('las columnas por plazo', () => {
  it('de Vencidas a Sin fecha, sin columnas vacías y sin perder ninguna', () => {
    const g = agruparPorColumna([
      V('2026-12-08T10:00:00Z'), V('2026-12-09T08:00:00Z'), V('2026-12-09T20:00:00Z'), V('2026-12-10T10:00:00Z'), V('2026-12-11T10:00:00Z'), V('2026-12-13T22:30:00Z'),
      V('2026-12-14T10:00:00Z'), V('2026-12-20T10:00:00Z'), V('2026-12-21T10:00:00Z'), V(null), V(null, 'hecha'),
    ], AHORA)
    expect(g.map((x) => [x.clave, x.tareas.length])).toEqual([
      ['vencidas', 2], ['hoy', 1], ['manana', 1], ['semana', 2], ['proxima', 2], ['despues', 1], ['sin_fecha', 1], ['cerradas', 1]])
  })
  it('en domingo, el lunes es «Mañana» y no «Próxima semana»', () => {
    expect(columna(V('2026-12-14T10:00:00Z'), DOMINGO)).toBe('manana')
    expect(columna(V('2026-12-15T10:00:00Z'), DOMINGO)).toBe('proxima')
  })
})

describe('soltar en una columna', () => {
  it('cualquier día del año, la tarea se queda en la columna donde se suelta', () => {
    for (let d = 0; d < 366; d++) {
      for (const h of ['06:30', '12:00', '21:40']) {
        const ahora = new Date(Date.parse(`2026-01-01T${h}:00Z`) + d * 86_400_000)
        for (const c of COLUMNAS) {
          const dia = diaDeColumna(c.clave, ahora)
          if (dia === undefined) continue
          const vence = dia ? venceElDia('2026-05-05T06:00:00Z', dia, ahora) : null
          expect([ahora.toISOString(), columna(V(vence), ahora)]).toEqual([ahora.toISOString(), c.clave])
        }
      }
    }
  })
  it('en Vencidas y en Cerradas no se suelta; en Sin fecha se quita', () => {
    expect(diaDeColumna('vencidas', AHORA)).toBeUndefined()
    expect(diaDeColumna('cerradas', AHORA)).toBeUndefined()
    expect(diaDeColumna('sin_fecha', AHORA)).toBeNull()
  })
})

describe('las fechas de un clic', () => {
  it('ningún día sale dos veces, sea el día que sea', () => {
    for (let d = 0; d < 14; d++) {
      const dias = opcionesDeFecha(new Date(AHORA.getTime() + d * 86_400_000)).map((o) => o.dia)
      expect(new Set(dias).size).toBe(dias.length)
    }
  })
  it('«Hoy» no la deja vencida: conserva su hora y, si ya pasó, el final del día', () => {
    expect(venceElDia('2026-12-01T19:00:00Z', '2026-12-09', AHORA)).toBe('2026-12-09T19:00:00.000Z')
    expect(venceElDia('2026-12-01T07:00:00Z', '2026-12-09', AHORA)).toBe('2026-12-09T22:59:00.000Z')
    expect(diaMadrid(new Date(venceElDia(null, '2026-12-10', AHORA)))).toBe('2026-12-10')
  })
  it('la fila dice Ayer, Hoy, Mañana, el día o Sin fecha', () => {
    expect(['2026-12-08T10:00:00Z', '2026-12-09T20:00:00Z', '2026-12-10T10:00:00Z', '2026-12-22T10:00:00Z', null].map((x) => fechaDeFila(x, AHORA)))
      .toEqual(['Ayer', 'Hoy', 'Mañana', 'mar 22 dic', 'Sin fecha'])
  })
})

const T = (id: string, x: Partial<TareaFila> = {}) => ({
  id, titulo: id, estado: 'pendiente', vence_at: null, responsable_id: null, registro_id: null, registro_titulo: null, etiquetas: [], sin_leer: 0, ...x,
}) as unknown as TareaFila
const F: FiltroLista = { texto: '', ficha: '', persona: '', vencidas: false, sinLeer: false, cerradas: false }

describe('filtrar y agrupar la lista', () => {
  const tareas = [
    T('Presentar el IVA', { registro_id: 'r1', registro_titulo: 'Óptica Inventada', responsable_id: 'u1', vence_at: '2026-12-01T10:00:00Z', sin_leer: 2 }),
    T('Llamar', { registro_id: 'r2', registro_titulo: 'Bar de Mentira', responsable_id: 'u2', etiquetas: ['renta'] }),
    T('Ordenar', {}), T('Vieja', { estado: 'hecha', responsable_id: 'u1' }),
  ]
  const ids = (f: Partial<FiltroLista>) => filtrarTareas(tareas, { ...F, ...f }, AHORA).map((t) => t.id)
  it('busca por título, cliente o etiqueta, sin tildes y con las palabras en cualquier orden', () => {
    expect(ids({ texto: 'optica iva' })).toEqual(['Presentar el IVA'])
    expect(ids({ texto: 'RENTA' })).toEqual(['Llamar'])
    expect(ids({ texto: 'no está' })).toEqual([])
  })
  it('por cliente, persona, nadie, vencidas y sin leer; las cerradas, solo si se piden', () => {
    expect(ids({ ficha: 'r2' })).toEqual(['Llamar'])
    expect(ids({ persona: 'u1' })).toEqual(['Presentar el IVA'])
    expect(ids({ persona: NADIE })).toEqual(['Ordenar'])
    expect(ids({ vencidas: true })).toEqual(['Presentar el IVA'])
    expect(ids({ sinLeer: true })).toEqual(['Presentar el IVA'])
    expect(ids({})).toHaveLength(3)
    expect(ids({ cerradas: true })).toHaveLength(4)
  })
  it('por cliente, alfabético y «Sin cliente» al final; por persona, «Sin responsable» primero', () => {
    const nombre = (u: string | null) => (u ? { u1: 'Zoe', u2: 'Ana' }[u] ?? '—' : 'Sin responsable')
    expect(gruposDe(tareas, 'cliente', nombre).map((g) => [g.nombre, g.tareas.length])).toEqual([['Bar de Mentira', 1], ['Óptica Inventada', 1], ['Sin cliente', 2]])
    expect(gruposDe(tareas, 'persona', nombre).map((g) => [g.nombre, g.tareas.length])).toEqual([['Sin responsable', 1], ['Ana', 1], ['Zoe', 2]])
  })
})

const P = (lista: string, orden: number, hecho: boolean, vence: string | null) => ({ lista, orden, hecho_at: hecho ? 'x' : null, vence_at: vence })

describe('pasos numerados y hitos', () => {
  const pasos = [P('B', 3, false, '2026-12-29T10:00:00Z'), P('A', 1, true, '2026-12-21T10:00:00Z'), P('A', 2, false, '2026-12-22T10:00:00Z'), P('B', 4, false, null)]
  it('numera por fases y orden', () => {
    expect(pasosNumerados(pasos).map((p) => [p.lista, p.numero])).toEqual([['A', 1], ['A', 2], ['B', 3], ['B', 4]])
  })
  it('el hito de una fase es su último paso con fecha, o ninguno si no tiene', () => {
    expect(hitosDe(pasos)).toEqual([{ fase: 'A', numero: 2, vence_at: '2026-12-22T10:00:00Z', hecho: false }])
  })
})

describe('rutaExiste', () => {
  const mapa = ['crm/tareas', 'despacho/semaforo-autonomos']
  it('sin ruta no se marca; con ruta, solo si el mapa la tiene (con o sin consulta)', () => {
    expect(rutaExiste(null, mapa)).toBe(true)
    expect(rutaExiste('/conta/crm/tareas?vista=todas', mapa)).toBe(true)
    expect(rutaExiste('/conta/crm/tareas/otra', mapa)).toBe(true)
    expect(rutaExiste('/conta/cobros/enero', mapa)).toBe(false)
  })
})

describe('resumenPlazo y vistas', () => {
  it('resume el siguiente paso y cuándo termina', () => {
    expect(resumenPlazo({ numero: 3, vence_at: '2026-12-10T10:00:00Z' }, '2027-01-12T17:00:00Z', AHORA)).toBe('Siguiente: paso 3, mañana · Termina el 12 ene')
    expect(resumenPlazo(null, null, AHORA)).toBe('Todo hecho')
  })
  it('las vistas son las cinco de la maqueta, en su orden', () => {
    expect(VISTAS_LISTA.map((v) => v.clave)).toEqual(['hago', 'encargue', 'ayudo', 'observo', 'sin_asignar', 'todas'])
  })
})

describe('TAR4 · repetir y recordar', () => {
  const ahora = new Date('2026-12-23T10:00:00Z')
  it('dice cada cuánto y conserva lo que trae la tarea aunque no se ofrezca', () => {
    expect([null, { cada: 'semana' as const }, { cada: 'semana' as const, intervalo: 2 }, { cada: 'mes' as const, intervalo: 3 }].map(textoRepetir)).toEqual(['No se repite', 'Cada semana', 'Cada 2 semanas', 'Cada trimestre'])
    expect(textoRepetir({ cada: 'anio', hasta: '2028-01-12' })).toMatch(/^Cada año, hasta el .*12 ene/)
    expect(opcionesDeRepetir({ cada: 'mes', intervalo: 1 })).toHaveLength(7)
    expect(opcionesDeRepetir({ cada: 'dia', intervalo: 10 }).at(-1)).toEqual({ clave: 'dia-10-', nombre: 'Cada 10 días', valor: { cada: 'dia', intervalo: 10 } })
  })
  it('ofrece solo momentos que no han pasado, en hora de Madrid', () => {
    expect(opcionesDeRecordatorio(null, ahora).map((o) => o.nombre)).toEqual(['Dentro de una hora', 'Mañana a las 9:00'])
    expect(opcionesDeRecordatorio('2026-12-29T17:00:00Z', ahora).slice(2)).toEqual([
      { nombre: 'El día antes, a las 9:00', at: '2026-12-28T08:00:00.000Z' }, { nombre: 'Ese día, a las 9:00', at: '2026-12-29T08:00:00.000Z' }, { nombre: 'Una hora antes', at: '2026-12-29T16:00:00.000Z' }])
    // Vence hoy a las 12:00 de Madrid: ni «el día antes» ni «ese día a las 9» ni «una hora antes» valen ya.
    expect(opcionesDeRecordatorio('2026-12-23T11:00:00Z', ahora)).toHaveLength(2)
  })
})

it('TAR5 · la vista que se escribe en la dirección se vuelve a leer', () => {
  for (const v of VISTAS_LISTA) expect(vistaDeDireccion(`?vista=${v.clave}`)).toBe(v.clave)
  expect(vistaDeDireccion('?vista=otra')).toBeNull()
})
