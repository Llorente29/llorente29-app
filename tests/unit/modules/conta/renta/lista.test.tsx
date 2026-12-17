// tests/unit/modules/conta/renta/lista.test.tsx — Renta · R3 · La lógica de la lista y sus piezas. Nombres y fechas INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ESTADOS } from '@/modules/conta/renta/pantalla/estados'
import {
  contarPorEstado, diaMadrid, filtrar, hayFechasReales, leerFiltro, nuevasEnDias, ordenarPorTrabajo, recortarRitmo, ritmo, tarjetas, textoUltimoCalculo,
  type FilaLista,
} from '@/modules/conta/renta/pantalla/lista'
import { filasDeEjemplos } from '@/modules/conta/renta/pantalla/filasEjemplos'
import { TarjetaCifra } from '@/modules/conta/renta/pantalla/piezas/TarjetaCifra'
import { PestanasEstado } from '@/modules/conta/renta/pantalla/piezas/PestanasEstado'

const fila = (id: string, o: Partial<FilaLista> = {}): FilaLista => ({
  id, quien: ['Persona Inventada'], subtitulo: 'x', tributacion: 'Individual', estado: null, resultadoCents: null, calculadoAt: null, presentadaAt: null, ...o,
})
const AHORA = new Date('2026-04-20T10:00:00Z')

describe('leerFiltro / contarPorEstado / filtrar', () => {
  it('?estado= vale solo con uno de los seis estados; lo demás, todas', () => {
    expect(leerFiltro('calculada')).toBe('calculada')
    expect(leerFiltro('desfasado')).toBe('todas')
    expect(leerFiltro(null)).toBe('todas')
  })
  it('cuenta los seis estados (los que no hay, a 0) y filtra', () => {
    const f = [fila('a', { estado: 'borrador' }), fila('b', { estado: 'calculada' }), fila('c', { estado: 'calculada' }), fila('d')]
    const n = contarPorEstado(f)
    expect(Object.keys(n)).toEqual([...ESTADOS])
    expect(n.calculada).toBe(2)
    expect(n.presentada).toBe(0)
    expect(filtrar(f, 'calculada').map((x) => x.id)).toEqual(['b', 'c'])
    expect(filtrar(f, 'todas')).toHaveLength(4)
  })
  it('ordena lo que pide trabajo primero; sin estado, al final y en su orden', () => {
    const f = [fila('s1'), fila('p', { estado: 'presentada' }), fila('b', { estado: 'borrador' }), fila('s2')]
    expect(ordenarPorTrabajo(f).map((x) => x.id)).toEqual(['b', 'p', 's1', 's2'])
  })
})

describe('tarjetas', () => {
  it('a devolver / a ingresar: total, mayor y n, en céntimos y sin signo', () => {
    const f = [fila('a', { resultadoCents: -100_000 }), fila('b', { resultadoCents: -50_000 }), fila('c', { resultadoCents: 30_000 }), fila('d', { resultadoCents: 0 }), fila('e')]
    const t = tarjetas(f, AHORA)
    expect(t.devolver).toMatchObject({ n: 2, totalCents: 150_000, mayorCents: 100_000 })
    expect(t.ingresar).toMatchObject({ n: 1, totalCents: 30_000, mayorCents: 30_000 })
  })
  it('sin ningún estado (los ejemplos) «Por revisar» y «Presentadas» no son un cero: son null', () => {
    const t = tarjetas([fila('a', { resultadoCents: -1_000 })], AHORA)
    expect(t.porRevisar).toBeNull()
    expect(t.presentadas).toBeNull()
    expect(t.devolver.nuevas7d).toBeNull()
  })
  it('con estados: por revisar, la más parada, presentadas y su porcentaje', () => {
    const f = [
      fila('a', { estado: 'calculada', calculadoAt: '2026-04-17T10:00:00Z' }), fila('b', { estado: 'calculada', calculadoAt: '2026-04-19T10:00:00Z' }),
      fila('c', { estado: 'borrador' }), fila('d', { estado: 'datos_completos' }), fila('e', { estado: 'presentada' }), fila('g', { estado: 'rectificada' }),
    ]
    const t = tarjetas(f, AHORA)
    expect(t.porRevisar).toEqual({ n: 2, masParadaDias: 3, faltanDatos: 1, porCalcular: 1 })
    expect(t.presentadas).toEqual({ n: 1, de: 6, pct: 17, rectificadas: 1 })
  })
  it('por revisar sin fechas no inventa «la más parada»', () => {
    const t = tarjetas([fila('a', { estado: 'calculada' })], AHORA)
    expect(t.porRevisar?.masParadaDias).toBeNull()
  })
})

describe('tendencia', () => {
  it('sin ninguna fecha real, null (no se pinta)', () => {
    expect(nuevasEnDias([fila('a'), fila('b')], AHORA)).toBeNull()
  })
  it('cuenta las de los últimos 7 días', () => {
    const f = [fila('a', { calculadoAt: '2026-04-18T09:00:00Z' }), fila('b', { calculadoAt: '2026-04-05T09:00:00Z' }), fila('c', { calculadoAt: '2026-04-20T09:00:00Z' })]
    expect(nuevasEnDias(f, AHORA)).toBe(2)
  })
})

describe('ritmo de la campaña', () => {
  it('sin fechas reales, vacío: el gráfico no sale', () => {
    expect(ritmo([fila('a')], AHORA)).toEqual([])
    expect(hayFechasReales([fila('a')])).toBe(false)
  })
  it('acumulado por día, sin huecos, hasta hoy', () => {
    const f = [
      fila('a', { calculadoAt: '2026-04-17T08:00:00Z', presentadaAt: '2026-04-19T08:00:00Z' }),
      fila('b', { calculadoAt: '2026-04-19T08:00:00Z' }),
    ]
    const r = ritmo(f, AHORA)
    expect(r.map((p) => p.dia)).toEqual(['2026-04-17', '2026-04-18', '2026-04-19', '2026-04-20'])
    expect(r.map((p) => p.calculadas)).toEqual([1, 1, 2, 2])
    expect(r.map((p) => p.presentadas)).toEqual([0, 0, 1, 1])
    expect(recortarRitmo(r, 2).map((p) => p.dia)).toEqual(['2026-04-19', '2026-04-20'])
    expect(recortarRitmo(r, null)).toHaveLength(4)
  })
  it('el día se cuenta en Europe/Madrid, no en UTC (regla 4)', () => {
    expect(diaMadrid('2026-04-19T22:30:00Z')).toBe('2026-04-20')
    expect(diaMadrid('2026-12-17T22:30:00Z')).toBe('2026-12-17')
  })
})

describe('textoUltimoCalculo', () => {
  it('hora de Madrid; sin fecha, null', () => {
    expect(textoUltimoCalculo('2026-04-12T08:31:00Z')).toBe('12/04/2026 10:31')
    expect(textoUltimoCalculo(null)).toBeNull()
    expect(textoUltimoCalculo('no es fecha')).toBeNull()
  })
})

describe('los ejemplos inventados como filas', () => {
  const f = filasDeEjemplos()
  it('son seis, sin estado ni fechas: nada que pintar de tendencia, último cálculo o ritmo', () => {
    expect(f).toHaveLength(6)
    expect(f.every((x) => x.estado === null && x.calculadoAt === null && x.presentadaAt === null)).toBe(true)
    expect(hayFechasReales(f)).toBe(false)
    expect(ritmo(f, AHORA)).toEqual([])
  })
})

describe('TarjetaCifra', () => {
  it('descripción, insignia, cifra y pie', () => {
    const h = renderToStaticMarkup(<TarjetaCifra descripcion="A devolver" insignia="+2 esta semana" cifra="7.811,53 €" pie={{ principal: 'En 5 declaraciones', apoyo: 'La mayor, 3.897,62 €' }} />)
    expect(h).toContain('A devolver')
    expect(h).toContain('+2 esta semana')
    expect(h).toContain('La mayor, 3.897,62 €')
  })
  it('sin insignia ni avance no los pinta', () => {
    const h = renderToStaticMarkup(<TarjetaCifra descripcion="Por revisar" cifra="—" />)
    expect(h).not.toContain('renta-kpi-insignia')
    expect(h).not.toContain('renta-kpi-avance')
  })
  it('con avance, la barra con su porcentaje', () => {
    const h = renderToStaticMarkup(<TarjetaCifra descripcion="Presentadas" cifra="3" avance={25} />)
    expect(h).toContain('width:25%')
  })
})

describe('PestanasEstado', () => {
  const n = contarPorEstado([fila('a', { estado: 'borrador' }), fila('b', { estado: 'calculada' })])
  const h = renderToStaticMarkup(<PestanasEstado total={2} porEstado={n} activa="calculada" alElegir={() => {}} />)
  it('Todas y los seis estados, con su contador', () => {
    expect((h.match(/role="tab"/g) ?? []).length).toBe(7)
    for (const et of ['Todas', 'Faltan datos', 'Por calcular', 'Por revisar', 'Revisada', 'Presentada', 'Rectificada']) expect(h).toContain(et)
  })
  it('marca la activa y atenúa (sin ocultar) las que están a 0', () => {
    expect(h).toMatch(/aria-selected="true"[^>]*>Por revisar/)
    expect(h).toContain('renta-pest-vacia')
  })
})
