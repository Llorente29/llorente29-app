// tests/unit/modules/conta/renta/piezas.test.tsx — Renta · R2 · Las piezas Importe, ChipEstado y Avatar y su lógica pura.
// Nombres INVENTADOS (T11). Importes en céntimos.
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { partesEuros } from '@/modules/conta/renta/pantalla/formato'
import { ESTADOS, INFO_ESTADO, esEstado } from '@/modules/conta/renta/pantalla/estados'
import { iniciales, tonoDe } from '@/modules/conta/renta/pantalla/avatar'
import { Importe } from '@/modules/conta/renta/pantalla/piezas/Importe'
import { ChipEstado } from '@/modules/conta/renta/pantalla/piezas/ChipEstado'
import { Avatar } from '@/modules/conta/renta/pantalla/piezas/Avatar'

describe('partesEuros', () => {
  it('pone el punto de los miles también en cuatro cifras y separa los céntimos', () => {
    expect(partesEuros(541_456)).toEqual({ entero: '5.414', centimos: '56', negativo: false })
    expect(partesEuros(123_456_789)).toEqual({ entero: '1.234.567', centimos: '89', negativo: false })
  })
  it('sin signo en el texto; el negativo se dice aparte', () => {
    expect(partesEuros(-41_628)).toEqual({ entero: '416', centimos: '28', negativo: true })
  })
  it('céntimos con cero delante, y el cero', () => {
    expect(partesEuros(601)).toEqual({ entero: '6', centimos: '01', negativo: false })
    expect(partesEuros(0)).toEqual({ entero: '0', centimos: '00', negativo: false })
  })
})

describe('estados de la declaración', () => {
  it('son los seis del check de la base, en el orden de «lo que pide trabajo»', () => {
    expect([...ESTADOS]).toEqual(['borrador', 'datos_completos', 'calculada', 'revisada', 'presentada', 'rectificada'])
    expect(ESTADOS.map((e) => INFO_ESTADO[e].orden)).toEqual([1, 2, 3, 4, 5, 6])
  })
  it('las etiquetas de la pantalla', () => {
    expect(ESTADOS.map((e) => INFO_ESTADO[e].etiqueta)).toEqual(['Faltan datos', 'Por calcular', 'Por revisar', 'Revisada', 'Presentada', 'Rectificada'])
  })
  it('solo revisada y presentada son «acabados» (llevan ✓)', () => {
    expect(ESTADOS.filter((e) => INFO_ESTADO[e].acabado)).toEqual(['revisada', 'presentada'])
  })
  it('«desfasado» no es un estado (es derivado)', () => {
    expect(esEstado('desfasado')).toBe(false)
    expect(esEstado('calculada')).toBe(true)
  })
})

describe('iniciales y tono', () => {
  it('primera y última palabra', () => {
    expect(iniciales('Ana Prueba Uno')).toBe('AU')
    expect(iniciales('  carla   prueba ')).toBe('CP')
    expect(iniciales('Óscar')).toBe('Ó')
  })
  it('sin nombre no hay iniciales (regla 30: nada que parezca un nombre)', () => {
    expect(iniciales('')).toBeNull()
    expect(iniciales('   ')).toBeNull()
    expect(iniciales(null)).toBeNull()
  })
  it('el tono es estable y está entre 0 y 359', () => {
    expect(tonoDe('Ana Prueba Uno')).toBe(tonoDe('Ana Prueba Uno'))
    for (const n of ['Ana Prueba Uno', 'Bruno Ejemplo Dos', 'Gema Ejemplo Seis']) {
      expect(tonoDe(n)).toBeGreaterThanOrEqual(0)
      expect(tonoDe(n)).toBeLessThan(360)
    }
  })
})

describe('piezas', () => {
  it('Importe: el lector oye el valor final entero; color por sentido; céntimos en <small>', () => {
    const h = renderToStaticMarkup(<Importe cents={-41_628} talla="heroe" />)
    expect(h).toContain('aria-label="416,28 €"')
    expect(h).toContain('renta-imp-heroe')
    expect(h).toContain('renta-imp-devolver')
    expect(h).toContain('416<small>,28</small>')
    expect(renderToStaticMarkup(<Importe cents={222_272} />)).toContain('renta-imp-ingresar')
    expect(renderToStaticMarkup(<Importe cents={222_272} color={false} />)).not.toContain('renta-imp-ingresar')
  })
  it('ChipEstado: etiqueta y punto; los acabados sin punto', () => {
    const porRevisar = renderToStaticMarkup(<ChipEstado estado="calculada" />)
    expect(porRevisar).toContain('Por revisar')
    expect(porRevisar).toContain('renta-estado-punto')
    const presentada = renderToStaticMarkup(<ChipEstado estado="presentada" />)
    expect(presentada).toContain('Presentada')
    expect(presentada).not.toContain('renta-estado-punto')
  })
  it('Avatar: iniciales, pareja y «?» sin nombre', () => {
    expect(renderToStaticMarkup(<Avatar nombres={['Ana Prueba Uno']} />)).toContain('>AU<')
    const par = renderToStaticMarkup(<Avatar nombres={['Carla Prueba', 'Dani Prueba']} />)
    expect(par).toContain('renta-ava-par')
    expect(par).toContain('>CP<')
    expect(par).toContain('>DP<')
    expect(renderToStaticMarkup(<Avatar nombres={[null]} />)).toContain('renta-ava-anon')
  })
})
