// tests/unit/modules/conta/e5b/ventanaParametros.test.tsx
//
// E5b · La ventana «Parámetros de empresa» (maqueta E5, estados 1 a 3), pintada con datos inventados: la barra, las tres
// pestañas abajo como ERP10, Parametrización con lo que se cambia, lo que viene de otro sitio, lo apagado y la franja; y
// las otras dos, con su forma y apagadas.

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { VistaParametros } from '@/modules/conta/nucleo/definiciones/ParametrosEmpresa'
import { borradorDe, type DatosParametros, type PestanaParametros } from '@/modules/conta/lib/parametrosEmpresa'

const DATOS: DatosParametros = {
  conPerfil: true, criterioCaja: true, sii: false, planPymes: true, digitos: 8, prorrata: 80,
  origen: { criterioCaja: 'empresa', sii: 'empresa', prorrata: 'empresa' }, despacho: null,
  niveles: [
    { eje: 'local', existe: true, activo: true, nombre: 'Local', plural: 'Locales' },
    { eje: 'marca', existe: false, activo: false, nombre: 'Marca', plural: 'Marcas' },
    { eje: 'plataforma', existe: false, activo: false, nombre: 'Plataforma', plural: 'Plataformas' },
  ],
}
const nada = () => {}
const pinta = (pestana: PestanaParametros, extra: Partial<Parameters<typeof VistaParametros>[0]> = {}) => renderToStaticMarkup(
  <MemoryRouter>
    <VistaParametros empresa="EMPRESA DE EJEMPLO S.L." pestana={pestana} alPestana={nada} datos={DATOS} borrador={borradorDe(DATOS)} error={null}
      aviso={null} hay={false} noSeGuarda={null} guardando={false} alCambiar={nada} alGuardar={nada} alDeshacer={nada} {...extra} />
  </MemoryRouter>,
)

describe('E5b · la ventana «Parámetros de empresa»', () => {
  const html = pinta('Parametrización')

  it('las tres pestañas abajo, en el orden de ERP10, con la elegida marcada', () => {
    const tabs = [...html.matchAll(/role="tab" aria-selected="(true|false)"[^>]*>([^<]+)</g)].map((m) => [m[2], m[1]])
    expect(tabs).toEqual([['Facturas predefinidas', 'false'], ['Asignación de cuentas', 'false'], ['Parametrización', 'true']])
  })
  it('la barra: guardar y deshacer apagados sin cambios; Revisar y Cambios apagados (aún no están); sin despacho, ni «Valores del despacho»', () => {
    expect(html).toMatch(/<button[^>]*title="Guardar \(F2\)"[^>]*disabled=""/)
    expect(html).not.toContain('Valores del despacho')
    expect(html).not.toContain('distintos del despacho')
    expect(html).toContain('title="Revisar: Aún no está en Sumied."')
    expect(html).toContain('Definiciones › Parámetros · EMPRESA DE EJEMPLO S.L.')
  })
  it('Parametrización: el criterio de caja y la prorrata (E5c) marcados y editables', () => {
    expect(html).toMatch(/Empresa acogida al criterio de caja <small>· mismo dato que usa el 303<\/small><\/span><input type="checkbox" checked=""\/>/)
    expect(html).toMatch(/Aplicar prorrata I\.V\.A\. <small>[^<]*<\/small><\/span><input type="checkbox" checked=""\/>/)
    expect(html).toMatch(/id="e5p-prorrata-pct"[^>]*value="80"/)
    expect(html).not.toContain('href="/conta/ajustes/empresa/impuestos"')
    expect(html).toMatch(/title="Validar NIF censados: Aún no está en Sumied\."/)
  })
  it('opciones activas: la analítica encendida con sus niveles; el SII apagado; lo de ERP10 que no hay, gris', () => {
    expect(html).toMatch(/role="switch"[^>]*aria-checked="true"[^>]*aria-label="Contabilidad analítica"/)
    expect(html).toMatch(/role="switch"[^>]*aria-checked="false"[^>]*aria-label="S\.I\.I\. \(Suministro Inmediato\)"(?![^>]*data-aun-no)/)
    expect(html).toMatch(/aria-label="Depósito de cuentas"[^>]*data-aun-no="si"/)
    expect(html).toMatch(/aria-label="Nombre del nivel 1"[^>]*value="Local"/)
    expect(html).toContain('Apagado: no se pide ni se enseña; lo guardado se queda.')
  })
  it('el formato, del plan contable, y la franja «Siempre así en Sumied»', () => {
    expect(html).toContain('value="Plan de pymes"')
    expect(html).toContain('Siempre así en Sumied, no se configura:')
    expect(html).toContain('<i>Subcuentas de 8 dígitos</i>')
  })
  it('Facturas predefinidas y Asignación de cuentas: su forma, apagada, con «Aún no está en Sumied»', () => {
    const p = pinta('Facturas predefinidas')
    expect(p).toContain('<b>Aún no está en Sumied.</b>')
    expect(p).toMatch(/<th>Serie<\/th><th>Nombre<\/th><th>Tipo<\/th><th>Por defecto<\/th><th>Subcuenta<\/th><th>Serie cobro\/pago<\/th>/)
    expect(p).toContain('aria-label="Así queda el asiento"')
    const a = pinta('Asignación de cuentas')
    expect(a).toContain('<b>Aún no está en Sumied.</b>')
    for (const t of ['Retención en facturas', 'Declaraciones periódicas', 'Asientos automáticos', 'Subcuentas de IVA']) expect(a).toContain(`aria-label="${t}"`)
  })
  it('con cambios: guardar se enciende y lo que pasa sale a la derecha de la barra', () => {
    const otra = pinta('Parametrización', { hay: true, aviso: { tono: 'bien', texto: 'Guardado: lleva el SII.' } })
    expect(otra).toMatch(/<button[^>]*data-destacado="si"[^>]*title="Guardar \(F2\)"(?![^>]*disabled)/)
    expect(otra).toContain('role="status">Guardado: lleva el SII.')
  })
})
