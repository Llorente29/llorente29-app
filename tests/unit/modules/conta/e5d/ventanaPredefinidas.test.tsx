// tests/unit/modules/conta/e5d/ventanaPredefinidas.test.tsx
//
// E5d · La pestaña «Facturas predefinidas» de Parámetros (maqueta E5, estado 1), pintada con datos inventados: la lista
// con nueva y borrar, la ficha de la elegida (lo que ya usan las facturas, editable; lo demás, apagado con su porqué) y
// «Así queda el asiento» a la derecha, con lo que pone la predefinida y lo que pone el proveedor.

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { VistaParametros } from '@/modules/conta/nucleo/definiciones/ParametrosEmpresa'
import type { EstadoPredefinidas } from '@/modules/conta/nucleo/definiciones/usePredefinidas'
import { borradorDe as borradorParam, type DatosParametros } from '@/modules/conta/lib/parametrosEmpresa'
import { borradorDe, deSiempre, type Predefinida } from '@/modules/conta/lib/predefinidas'

const DATOS: DatosParametros = { conPerfil: true, criterioCaja: false, sii: false, planPymes: true, digitos: 8, prorrata: null, niveles: null,
  origen: { criterioCaja: 'empresa', sii: 'empresa', prorrata: 'empresa' }, despacho: null }
const nada = () => {}
const REC: Predefinida = { ...deSiempre('recibidas'), id: 'r2', origen: 'empresa' }
const ALQ: Predefinida = { ...deSiempre('recibidas'), id: 'r4', serie: 4, nombre: 'Alquileres', porDefecto: false, subcuenta: '62100000', subcuentaNombre: 'Arrendamientos y cánones', ivaDeducible: true, ivaDeduciblePct: 50, origen: 'empresa' }
const EXP: Predefinida = { ...deSiempre('expedidas'), id: 'e1', origen: 'empresa' }

const estado = (elegida: Predefinida, extra: Partial<EstadoPredefinidas> = {}): EstadoPredefinidas => ({
  lista: [EXP, REC, ALQ],
  plan: { nombres: new Map([['62100000', 'Arrendamientos y cánones'], ['60000000', 'Compras de mercaderías']]), tipos: [{ codigo: 'iva_general', nombre: 'IVA general', pct: 21 }], iva: new Map([['21:soportado', '47200021'], ['21:repercutido', '47700021']]) },
  error: null, elegida, borrador: borradorDe(elegida), hay: false, noSeGuarda: null, aviso: null, guardando: false, porBorrar: null,
  elegir: nada, cambiar: nada, nueva: nada, pedirBorrar: nada, borrar: async () => {}, noBorrar: nada, guardar: async () => true, deshacer: nada,
  ...extra,
})
const pinta = (e: EstadoPredefinidas) => renderToStaticMarkup(
  <MemoryRouter>
    <VistaParametros empresa="EMPRESA DE EJEMPLO S.L." pestana="Facturas predefinidas" alPestana={nada} datos={DATOS} borrador={borradorParam(DATOS)} error={null}
      aviso={null} hay={e.hay} noSeGuarda={null} guardando={false} alCambiar={nada} alGuardar={nada} alDeshacer={nada} predefinidas={e} />
  </MemoryRouter>,
)

describe('E5d · la pestaña «Facturas predefinidas»', () => {
  const html = pinta(estado(REC))

  it('la pestaña ya no sale apagada; ninguna lo está (E5e2 encendió Asignación de cuentas)', () => {
    expect(html).toMatch(/role="tab" aria-selected="true" data-on="si">Facturas predefinidas</)
    expect(html).not.toContain('data-apagada="si"')
    expect(html).not.toContain('<b>Aún no está en Sumied.</b>')
  })
  it('la lista como ERP10: serie, nombre, tipo, por defecto, subcuenta (o la del proveedor) y serie cobro/pago; con nueva y borrar', () => {
    expect(html).toMatch(/<th>Serie<\/th><th>Nombre<\/th><th>Tipo<\/th><th class="e5d-c">Por defecto<\/th><th>Subcuenta<\/th><th>Serie cobro\/pago<\/th>/)
    const filas = [...html.matchAll(/data-predefinida="([^"]+)"/g)].map((m) => m[1])
    expect(filas).toEqual(['Facturas expedidas', 'Facturas recibidas', 'Alquileres'])
    expect(html).toMatch(/data-elegida="si" aria-selected="true"[^>]*data-predefinida="Facturas recibidas"/)
    expect(html).toContain('<span class="e5d-gris">la del proveedor</span>')
    expect(html).toContain('aria-label="Nueva predefinida"')
    expect(html).toContain('title="La por defecto no se borra: marca otra antes."')
  })
  it('la ficha: lo que usan las recibidas se cambia (serie, nombre, por defecto, % deducible, subcuenta); lo demás, apagado con su porqué', () => {
    expect(html).toMatch(/<select aria-label="Serie"(?![^>]*disabled)[^>]*data-campo="serie"/)
    expect(html).toMatch(/aria-label="Subcuenta de gasto"(?![^>]*disabled)[^>]*data-campo="subcuenta"/)
    expect(html).toContain('value="La de la ficha de cada proveedor"')
    expect(html).toMatch(/<input type="checkbox"(?![^>]*disabled)[^>]*data-campo="iva-deducible"/)
    expect(html).toMatch(/data-aun-no="si" title="Aún no está en Sumied: lo guarda, pero las facturas aún no lo usan\."><span class="pl-rotulo e5d-rotulo">Tipo de operación/)
    expect(html).toMatch(/<option value=""[^>]*>— el de cada línea de la factura<\/option>/)
    expect(html).toContain('Fechas')
    expect(html).toMatch(/aria-label="Contable · Factura" disabled="" checked=""/)
  })
  it('«Así queda el asiento» con la de siempre: el gasto del proveedor, la 472 de la empresa y el proveedor, serie 2', () => {
    expect(html).toMatch(/<aside class="e5d-asiento" aria-label="Así queda el asiento"/)
    expect(html).toContain('Factura de ejemplo: 100,00 + IVA 21 %')
    const cuentas = [...html.matchAll(/data-cuenta="([^"]+)"/g)].map((m) => m[1])
    expect(cuentas).toEqual(['6·······', '47200021', '400·····'])
    expect(html).toContain('<caption>Serie 2 · ')
    expect(html).toContain('Concepto: Factura El proveedor · 1234')
  })
  it('con «Alquileres»: su subcuenta (de la predefinida), el 50 % deducible y la serie 4', () => {
    const a = pinta(estado(ALQ))
    expect(a).toMatch(/data-cuenta="62100000"><td class="e5d-cta">62100000<small>Arrendamientos y cánones<i class="e5d-de"> · de la predefinida<\/i>/)
    expect(a).toContain('<td class="e5d-m">110,50</td>')
    expect(a).toContain('IVA soportado 21 % (el 50 % deducible)')
    expect(a).toContain('<caption>Serie 4 · ')
    expect(a).toMatch(/title="Borrar la predefinida"(?![^>]*disabled)/)
  })
  it('expedidas: su ficha dice «cliente» y «ingreso»; lo que las expedidas aún no usan, apagado', () => {
    const e = pinta(estado(EXP))
    expect(e).toMatch(/aria-label="Subcuenta de ingreso"[^>]*disabled=""/)
    expect(e).toContain('Datos del cobro directo')
    expect([...e.matchAll(/data-cuenta="([^"]+)"/g)].map((m) => m[1])).toEqual(['430·····', '70······', '47700021'])
  })
  it('borrar pide el sí, con el nombre', () => {
    const b = pinta(estado(ALQ, { porBorrar: ALQ }))
    expect(b).toContain('¿Borrar «Alquileres»?')
    expect(b).toContain('data-boton="borrar-si"')
  })
})
