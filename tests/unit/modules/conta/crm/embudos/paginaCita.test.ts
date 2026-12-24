// EMB11 · La página de reservar: los huecos por días, en la hora del despacho.
import { expect, it } from 'vitest'
import { enPalabras, porDias } from '@/publicas/citaPuro'

it('reparte los huecos por días de Madrid, también cerca de medianoche, y en orden', () => {
  const d = porDias(['2027-07-13T22:30:00Z', '2027-01-13T09:40:00Z', '2027-01-13T09:00:00Z'], 'Europe/Madrid')
  expect(d.map((x) => [x.clave, x.huecos.map((h) => h.hora)])).toEqual([['2027-01-13', ['10:00', '10:40']], ['2027-07-14', ['00:30']]])
})
it('dice el día y la hora del despacho', () => {
  expect(enPalabras('2027-01-13T09:00:00Z', 'Europe/Madrid')).toBe('miércoles, 13 de enero a las 10:00')
  expect(enPalabras('2027-01-13T09:00:00Z', 'Atlantic/Canary')).toBe('miércoles, 13 de enero a las 09:00')
})
