// tests/unit/modules/conta/e6p/balanceTesoreria.test.tsx
//
// E6b y E6t · «Balance y ratios» y «Tesorería» de Análisis (maqueta E6, estados b y c).
//   · Balance y ratios: con el balance y los ratios que da conta_informe_cliente en PRODUCCIÓN para Llorente29 Food a
//     31/10/2026 (medido en solo lectura el 08/12/2026) puestos sobre la prueba de E6d: lo que la pantalla saca de ellos.
//   · Tesorería: con lo que devuelve conta_tesoreria_prevision para Llorente29 Food a 08/12/2026 (las mismas consultas
//     de la función, medidas en producción en solo lectura): el saldo previsto, el mínimo y lo que viene.

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import octubre from '../e6d/informe_octubre_prueba.json'
import { aInformeCliente, type InformeCliente } from '@/modules/conta/lib/informeCliente'
import { balanceYRatios, enPalabras, filasBalance, filasRatios, puntoRatio, REFERENCIAS_RATIOS, textoRatio } from '@/modules/conta/lib/balanceRatios'
import { aTesoreria, barrasSaldo, fraseMinimo, loQueViene, motivoCorto, prevision, textoSalida } from '@/modules/conta/lib/tesoreria'
import { BalanceYRatios, PantallaTesoreria } from '@/modules/conta/analisis/PestanasBalanceTesoreria'
import { informeFoodint, TESORERIA_FOODINT } from './datosBalanceTesoreria'

const foodint = (): InformeCliente => aInformeCliente(informeFoodint(octubre))

describe('E6b · el balance de la maqueta', () => {
  it('las masas, sus partes con saldo con palabras de la calle, y los dos totales; cuadra', () => {
    const f = filasBalance(foodint())
    expect(f.map((x) => x.texto)).toEqual([
      'Activo no corriente', 'Inmovilizado intangible', 'Inmovilizado material', 'Fianzas e inversiones a largo', 'Impuestos diferidos',
      'Activo corriente', 'Existencias', 'Clientes y deudores', 'Inversiones a corto', 'Bancos y caja', 'Total activo',
      'Patrimonio neto', 'Pasivo no corriente', 'Deudas con bancos a largo', 'Otras deudas a largo',
      'Pasivo corriente', 'Deudas con bancos a corto', 'Otras deudas a corto', 'Proveedores', 'Hacienda, Seguridad Social y otros acreedores', 'Total pasivo y patrimonio',
    ])
    const de = (t: string) => f.find((x) => x.texto === t)!
    expect(de('Total activo').actual).toBe(140780.4)
    expect(de('Total pasivo y patrimonio').actual).toBe(140780.4)
    expect(de('Patrimonio neto').actual).toBe(-37569.17)
    expect(de('Bancos y caja').cuenta).toBe('57')
    // Cada masa es la suma de sus partes.
    for (const masa of ['Activo no corriente', 'Activo corriente', 'Pasivo no corriente', 'Pasivo corriente']) {
      const i = f.findIndex((x) => x.texto === masa)
      let suma = 0
      for (let k = i + 1; k < f.length && f[k].clase === 'parte'; k++) suma += f[k].actual
      expect(Math.round(suma * 100)).toBe(Math.round(de(masa).actual * 100))
    }
  })
})

describe('E6b · los ratios de la maqueta', () => {
  it('con las cifras de Foodint a 31/10/2026: las de la base, y las que se dividen aquí', () => {
    const r = filasRatios(foodint())
    const de = (id: string) => r.find((x) => x.id === id)!
    expect(r.map((x) => x.texto)).toEqual([
      'Liquidez (activo corriente / pasivo corriente)', 'Tesorería inmediata (bancos / pasivo corriente)', 'Fondo de maniobra', 'Endeudamiento (deudas / patrimonio)',
      'Autonomía (patrimonio / activo)', 'Rentabilidad de los fondos propios (ROE)', 'Rentabilidad del activo (ROA)', 'Días de cobro de clientes', 'Días de pago a proveedores',
      'Cobertura de la deuda (deuda bancaria / EBITDA)',
    ])
    expect(de('liquidez').actual.valor).toBe(0.77)
    expect(textoRatio(de('tesoreria').actual.valor!, 'veces')).toBe('0,13')            // 15.426,11 / 120.277,09
    expect(de('fondoManiobra').actual.valor).toBe(-27695.85)
    expect(de('endeudamiento').actual).toEqual({ valor: null, motivo: 'El patrimonio neto es negativo o cero: no tiene sentido.' })
    expect(textoRatio(de('endeudamiento').anterior.valor!, 'veces')).toBe('4,67')      // 71.472,10 / 15.313,97
    expect(textoRatio(de('autonomia').actual.valor!, 'pct', 'autonomia')).toBe('−27 %') // −37.569,17 / 140.780,40
    expect(de('roe').actual.valor).toBeNull()
    expect(textoRatio(de('roa').actual.valor!, 'pct')).toBe('−26,2 %')
    expect(de('diasPago').actual.valor).toBe(92)
    expect(de('cobertura').actual.valor).toBeNull()
    expect(de('cobertura').actual.motivo).toContain('EBITDA es negativo')
  })
  it('el punto: la misma regla que el Resumen (dentro, ámbar por poco, rojo, y el 0 en gris)', () => {
    const R = REFERENCIAS_RATIOS
    expect(puntoRatio(1.78, R.liquidez)).toBe('bien')
    expect(puntoRatio(1.1, R.liquidez)).toBe('vigilar')
    expect(puntoRatio(0.77, R.liquidez)).toBe('corregir')
    expect(puntoRatio(32, R.diasPago)).toBe('bien')
    expect(puntoRatio(27, R.diasPago)).toBe('vigilar')
    expect(puntoRatio(92, R.diasPago)).toBe('corregir')
    expect(puntoRatio(0, R.roe)).toBe('sinDato')
    expect(puntoRatio(null, R.roe)).toBeNull()
    expect(puntoRatio(31540.2, R.fondoManiobra)).toBeNull()
  })
  it('todo junto para el PDF o el Excel: cabecera, balance, ratios y palabras', () => {
    const b = balanceYRatios(foodint())
    expect(b.cabecera).toEqual({ fecha: '2026-10-31', anio: '2026', anioAnterior: '2025' })
    expect(b.balance).toEqual(filasBalance(foodint()))
    expect(b.ratios).toHaveLength(10)
    expect(b.palabras).toMatch(/^En palabras: /)
  })
  it('en palabras, solo con lo que dicen los ratios', () => {
    expect(enPalabras(filasRatios(foodint()))).toBe('En palabras: con lo que tiene, la empresa no llega a pagar todo lo que vence este año, debe más de lo que tiene: el patrimonio neto es negativo y pierde dinero con lo que tiene invertido.')
  })
  it('pintada: cabecera de la maqueta, la cifra de bancos abre el mayor de las 57, el «—» lleva su porqué', () => {
    const h = renderToStaticMarkup(<MemoryRouter><BalanceYRatios inf={foodint()} /></MemoryRouter>)
    expect(h).toContain('<th scope="col">Balance a 31/10</th><th scope="col">2026</th><th scope="col">2025</th>')
    expect(h).toContain('title="Abrir el mayor de bancos y caja (57)">15.426,11</button>')
    expect(h).toContain('<td data-neg="si">−37.569,17</td>')
    expect(h).toMatch(/Liquidez \(activo corriente \/ pasivo corriente\)<\/td><td>0,77<span class="an-sem" data-punto="corregir"/)
    expect(h).toContain('<td title="El patrimonio neto es negativo o cero: no tiene sentido."><span class="an-gris">—</span></td>')
    expect(h).toContain('<td class="an-ref">desde 1,2</td>')
    expect(h).toContain('<td class="an-ref">positivo</td>')
  })
})

describe('E6t · la tesorería', () => {
  const t = () => aTesoreria(structuredClone(TESORERIA_FOODINT))
  it('hoy en los bancos: la suma de los extractos; la cuenta sin extracto, aparte', () => {
    const p = prevision(t())
    expect(p.bancos).toEqual({ saldo: -33.59, conExtracto: 4, sinExtracto: ['Revolut · Cuenta'], desde: '2026-11-30' })
    expect(p.dias).toBe(90)
  })
  it('entra y sale en 90 días: el ritmo por días más lo que sale con fecha; el saldo de cada día cuadra', () => {
    const p = prevision(t())
    expect(p.entra).toBe(Math.round((4451.21 / 7) * 90 * 100) / 100)
    const conFecha = TESORERIA_FOODINT.salidas.reduce((a, s) => a + s.importe, 0)
    expect(p.sale).toBe(Math.round((-(2504.04 / 7) * 90 + conFecha) * 100) / 100)
    expect(p.serie).toHaveLength(90)
    expect(p.serie[0].fecha).toBe('2026-12-09')
    expect(p.serie[89].fecha).toBe('2027-03-08')
    expect(Math.abs(p.serie[89].saldo - (p.bancos.saldo + p.entra + p.sale))).toBeLessThan(0.02)
  })
  it('el punto más bajo y por qué; las barras de cada semana; las 6 salidas más grandes', () => {
    const p = prevision(t())
    // Las salidas con fecha pesan más que lo que deja el ritmo de cada semana: el saldo baja hasta el final.
    expect(p.minimo.fecha).toBe('2027-03-03')
    expect(p.minimo.saldo).toBe(-20701.82)
    expect(p.minimo.porque.map(motivoCorto)).toEqual(['la nómina', 'los seguros sociales', 'el alquiler', 'el préstamo'])
    expect(fraseMinimo(p)).toEqual({ dia: '3 de marzo', resto: ': Nóminas de febrero (7.215 €), seguros sociales de enero y alquiler de Carabanchel (Camichi 4) en la misma semana.' })
    const b = barrasSaldo(p, '2026-12-08')
    expect(b).toHaveLength(13)
    expect(b[0]).toMatchObject({ etiqueta: '8/12', saldo: -33.59 })
    expect(b[12].etiqueta).toBe('2/3')
    expect(b.filter((x) => x.minima).map((x) => x.etiqueta)).toEqual(['2/3'])
    expect(loQueViene(t()).map(textoSalida)).toEqual(['Nóminas de diciembre', 'Nóminas de enero', 'Nóminas de febrero', 'Seguros sociales de noviembre', 'Seguros sociales de diciembre', 'Seguros sociales de enero'])
  })
  it('pintada: las cuatro cifras de la maqueta, el mínimo y lo que viene con su enlace al mayor', () => {
    const h = renderToStaticMarkup(<MemoryRouter><PantallaTesoreria t={t()} /></MemoryRouter>)
    expect(h).toContain('<span>En bancos hoy</span><b>−33,59</b>')
    expect(h).toContain('4 cuentas · extractos hasta 30/11')
    expect(h).toContain('<span>Entra en 90 días</span><b>57.230</b><small>ventas previstas y cobros</small>')
    expect(h).toContain('<span>Mínimo previsto</span>')
    expect(h).toContain('<b>−20.702</b><small>el 03/03, por la nómina y los seguros sociales</small>')
    expect(h).toContain('Lo que viene<small>las 6 salidas más grandes</small>')
    expect(h).toContain('title="Abrir el mayor de 465">−7.215,22</button>')
    expect(h).toContain(' · estimado')
    expect(h).toContain('sin extracto: Revolut · Cuenta')
  })
})
