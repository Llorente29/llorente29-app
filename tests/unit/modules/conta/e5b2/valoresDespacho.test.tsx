// tests/unit/modules/conta/e5b2/valoresDespacho.test.tsx
//
// E5b2 · Valores del despacho que heredan las empresas (regla 3 de Julio, 07/12): lo que se guarda (propio, hereda, ↺),
// «N distintos del despacho», lo que se ve con y sin despacho, y la lectura del valor efectivo de la base.

import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { VistaParametros } from '@/modules/conta/nucleo/definiciones/ParametrosEmpresa'
import {
  borradorDe, borradorDespachoDe, despachoAGuardar, distintosDelDespacho, hayCambios, perfilAGuardar, ponerPropio, textoGuardado,
  volverAlDespacho, type DatosParametros,
} from '@/modules/conta/lib/parametrosEmpresa'
import { aEfectivos, aEfectivosSinDespacho, faltaLaFuncion } from '@/modules/conta/services/parametrosEfectivosService'

const DESPACHO = { criterioCaja: false, sii: true, prorrata: 70 }
// Hereda el SII y la prorrata; el criterio de caja es suyo (sí, distinto del despacho).
const DATOS: DatosParametros = {
  conPerfil: true, criterioCaja: true, sii: true, planPymes: true, digitos: 8, prorrata: 70, niveles: null,
  origen: { criterioCaja: 'empresa', sii: 'despacho', prorrata: 'despacho' }, despacho: DESPACHO,
}
const SIN_DESPACHO: DatosParametros = { ...DATOS, origen: { criterioCaja: 'empresa', sii: 'serie', prorrata: 'serie' }, despacho: null, sii: false, prorrata: null }

describe('E5b2 · lo que se guarda', () => {
  it('leído: sin cambios; propios los suyos, heredados los del despacho', () => {
    const b = borradorDe(DATOS)
    expect(b.propios).toEqual({ criterioCaja: true, sii: false, prorrata: false })
    expect(hayCambios(DATOS, b)).toBe(false)
    expect(perfilAGuardar(DATOS, b)).toBeNull()
  })
  it('tocar un heredado lo hace propio y se guarda su valor (aunque sea igual que el del despacho)', () => {
    const b = ponerPropio(borradorDe(DATOS), 'sii', { sii: true })
    expect(perfilAGuardar(DATOS, b)).toEqual({ sii: true })
  })
  it('↺ vuelve al del despacho: se guarda vacío y la frase lo dice', () => {
    const b = volverAlDespacho(borradorDe(DATOS), 'criterioCaja', DESPACHO)
    expect(b.criterioCaja).toBe(false)
    expect(perfilAGuardar(DATOS, b)).toEqual({ vat_cash_basis: null })
    expect(textoGuardado(DATOS, b)).toContain('el criterio de caja vuelve al del despacho (no)')
  })
  it('la prorrata: propia con su %, o vuelta al despacho con las dos columnas vacías', () => {
    const propia = ponerPropio(borradorDe(DATOS), 'prorrata', { prorrata: true, prorrataPct: '40' })
    expect(perfilAGuardar(DATOS, propia)).toEqual({ vat_prorata: true, vat_prorata_pct: 40 })
    const d2: DatosParametros = { ...DATOS, prorrata: 40, origen: { ...DATOS.origen, prorrata: 'empresa' } }
    expect(perfilAGuardar(d2, volverAlDespacho(borradorDe(d2), 'prorrata', DESPACHO))).toEqual({ vat_prorata: null, vat_prorata_pct: null })
  })
  it('«N distintos del despacho»: solo los propios con otro valor', () => {
    expect(distintosDelDespacho(borradorDe(DATOS), DESPACHO)).toEqual(['criterioCaja'])
    expect(distintosDelDespacho(ponerPropio(borradorDe(DATOS), 'sii', { sii: true }), DESPACHO)).toEqual(['criterioCaja'])
    expect(distintosDelDespacho(ponerPropio(borradorDe(DATOS), 'sii', { sii: false }), DESPACHO)).toEqual(['criterioCaja', 'sii'])
    expect(distintosDelDespacho(borradorDe(SIN_DESPACHO), null)).toEqual([])
  })
  it('valores del despacho: solo lo cambiado; la prorrata con su %', () => {
    const b = { ...borradorDespachoDe(DESPACHO), criterioCaja: true, prorrataPct: '75,5' }
    expect(despachoAGuardar(DESPACHO, b)).toEqual({ vat_cash_basis: true, vat_prorata: true, vat_prorata_pct: 75.5 })
    expect(despachoAGuardar(DESPACHO, borradorDespachoDe(DESPACHO))).toBeNull()
  })
})

describe('E5b2 · el valor efectivo, de la base', () => {
  it('conta_parametros_efectivos en limpio', () => {
    const e = aEfectivos({ despacho: true, vat_cash_basis: false, vat_cash_basis_origen: 'despacho', sii: true, sii_origen: 'empresa',
      vat_prorata: true, vat_prorata_pct: '70', vat_prorata_origen: 'despacho', despacho_vat_cash_basis: false, despacho_sii: false,
      despacho_vat_prorata: true, despacho_vat_prorata_pct: 70 })
    expect(e).toEqual({ despacho: true, criterioCaja: false, sii: true, prorrata: 70,
      origen: { criterioCaja: 'despacho', sii: 'empresa', prorrata: 'despacho' }, delDespacho: { criterioCaja: false, sii: false, prorrata: 70 } })
    expect(aEfectivos(undefined)).toMatchObject({ despacho: false, criterioCaja: false, prorrata: null, delDespacho: null })
  })

  it('sin la 1610 en la base (PGRST202 / 42883), lo propio es el efectivo y no hay capa del despacho', () => {
    expect(faltaLaFuncion({ code: 'PGRST202', message: 'Could not find the function public.conta_parametros_efectivos' })).toBe(true)
    expect(faltaLaFuncion({ code: '42883', message: 'function public.conta_parametros_efectivos(uuid) does not exist' })).toBe(true)
    expect(faltaLaFuncion({ code: '42501', message: 'permission denied' })).toBe(false)
    expect(aEfectivosSinDespacho({ vat_cash_basis: true, sii: false, vat_prorata: true, vat_prorata_pct: '80' })).toEqual({ despacho: false,
      criterioCaja: true, sii: false, prorrata: 80, origen: { criterioCaja: 'empresa', sii: 'empresa', prorrata: 'empresa' }, delDespacho: null })
    expect(aEfectivosSinDespacho(null)).toMatchObject({ despacho: false, criterioCaja: false, sii: false, prorrata: null, origen: { sii: 'serie' } })
  })
})

const nada = () => {}
const pinta = (d: DatosParametros, extra: Partial<Parameters<typeof VistaParametros>[0]> = {}) => renderToStaticMarkup(
  <MemoryRouter>
    <VistaParametros empresa="EMPRESA DE EJEMPLO S.L." pestana="Parametrización" alPestana={nada} datos={d} borrador={borradorDe(d)} error={null}
      aviso={null} hay={false} noSeGuarda={null} guardando={false} alCambiar={nada} alGuardar={nada} alDeshacer={nada}
      borradorDespacho={d.despacho ? borradorDespachoDe(d.despacho) : null} alCambiarDespacho={nada} {...extra} />
  </MemoryRouter>,
)

describe('E5b2 · lo que se ve', () => {
  it('con despacho: «Esta empresa | Valores del despacho», «1 distinto del despacho» y las marcas', () => {
    const html = pinta(DATOS)
    expect(html).toMatch(/aria-pressed="true"[^>]*>Esta empresa</)
    expect(html).toMatch(/>Valores del despacho</)
    expect(html).toMatch(/<b>1<\/b> distinto del despacho/)
    expect(html).toContain('ver solo esos')
    expect(html.match(/data-de="despacho"[^>]*>despacho</g)).toHaveLength(2)
    expect(html).toMatch(/data-de="empresa"[^>]*>esta empresa<button[^>]*aria-label="Volver al valor del despacho \(criterio de caja\)"[^>]*>↺</)
  })
  it('«ver solo esos»: solo los distintos, con el suyo y el del despacho', () => {
    const html = pinta(DATOS, { soloDistintos: true })
    expect(html).toContain('Distintos del despacho')
    expect(html).toContain('Empresa acogida al criterio de caja')
    expect(html).not.toContain('Contabilidad analítica')
  })
  it('«Valores del despacho»: la misma ventana con los comunes, sin marcas', () => {
    const html = pinta(DATOS, { modo: 'despacho' })
    expect(html).toContain('Estos valores los heredan todas las empresas del despacho')
    expect(html).not.toContain('data-de=')
    expect(html).not.toContain('distintos del despacho')
    expect(html).toMatch(/aria-label="% de prorrata del despacho"/)
    expect(html).toContain('Definiciones › Parámetros · Valores del despacho')
  })
  it('sin despacho: no sale la capa del despacho', () => {
    const html = pinta(SIN_DESPACHO)
    expect(html).not.toContain('Valores del despacho')
    expect(html).not.toContain('data-de=')
  })
})
