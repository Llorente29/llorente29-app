// tests/unit/modules/conta/e5c/prorrataUnDato.test.tsx
//
// E5c · La prorrata en un solo dato, como ERP10 (Julio, 08/12): la casilla «Aplicar prorrata I.V.A.» de Parametrización
// y, marcada, su % (lo añade Sumied), guardados juntos en company_tax_profile (vat_prorata y vat_prorata_pct), el mismo
// dato que leen las recibidas y el 303. «Tu empresa › Tus impuestos» ya no la guarda.

import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { VistaParametros } from '@/modules/conta/nucleo/definiciones/ParametrosEmpresa'
import {
  borradorDe, cuantosCambios, hayCambios, leerPctProrrata, perfilAGuardar, porQueNoSeGuarda, textoGuardado, type Borrador, type DatosParametros,
} from '@/modules/conta/lib/parametrosEmpresa'

const SIN: DatosParametros = {
  conPerfil: true, criterioCaja: false, sii: false, planPymes: true, digitos: 8, prorrata: null,
  origen: { criterioCaja: 'empresa', sii: 'empresa', prorrata: 'empresa' }, despacho: null,
  niveles: [
    { eje: 'local', existe: true, activo: true, nombre: 'Local', plural: 'Locales' },
    { eje: 'marca', existe: false, activo: false, nombre: 'Marca', plural: 'Marcas' },
    { eje: 'plataforma', existe: false, activo: false, nombre: 'Plataforma', plural: 'Plataformas' },
  ],
}
const CON: DatosParametros = { ...SIN, prorrata: 80 }
const con = (d: DatosParametros, cambio: Partial<Borrador>): Borrador => ({ ...borradorDe(d), ...cambio })

describe('E5c · el % de prorrata escrito', () => {
  it('como en España: «80», «33,5», «80 %», «0»', () => {
    expect(leerPctProrrata('80')).toEqual({ pct: 80 })
    expect(leerPctProrrata(' 33,5 ')).toEqual({ pct: 33.5 })
    expect(leerPctProrrata('80 %')).toEqual({ pct: 80 })
    expect(leerPctProrrata('0')).toEqual({ pct: 0 })
    expect(leerPctProrrata('99,99')).toEqual({ pct: 99.99 })
  })
  it('lo que no vale, con su porqué', () => {
    expect(leerPctProrrata('')).toEqual({ fallo: expect.stringMatching(/^Escribe el % de prorrata/) })
    expect(leerPctProrrata('100')).toEqual({ fallo: 'Con el 100 % no hay prorrata: desmarca «Aplicar prorrata I.V.A.».' })
    expect(leerPctProrrata('120')).toEqual({ fallo: 'Con el 100 % no hay prorrata: desmarca «Aplicar prorrata I.V.A.».' })
    expect(leerPctProrrata('8,123')).toEqual({ fallo: 'El % de prorrata es un número de 0 a 99,99 (has escrito «8,123»).' })
    expect(leerPctProrrata('-5')).toEqual({ fallo: 'El % de prorrata es un número de 0 a 99,99 (has escrito «-5»).' })
    expect(leerPctProrrata('ochenta')).toEqual({ fallo: expect.stringMatching(/«ochenta»/) })
  })
})

describe('E5c · lo que se guarda (un solo dato: la casilla y su %, juntos)', () => {
  it('leído: la casilla y el % como estaban, sin cambios', () => {
    expect(borradorDe(SIN)).toMatchObject({ prorrata: false, prorrataPct: '' })
    expect(borradorDe({ ...SIN, prorrata: 33.5 })).toMatchObject({ prorrata: true, prorrataPct: '33,5' })
    expect(hayCambios(CON, borradorDe(CON))).toBe(false)
  })
  it('marcarla con su %: las dos columnas, y lo dice', () => {
    const b = con(SIN, { prorrata: true, prorrataPct: '80' })
    expect(porQueNoSeGuarda(b)).toBeNull()
    expect(perfilAGuardar(SIN, b)).toEqual({ vat_prorata: true, vat_prorata_pct: 80 })
    expect(cuantosCambios(SIN, b)).toBe(1)
    expect(textoGuardado(SIN, b)).toBe('Guardado: aplica prorrata del 80 %: las recibidas con «Prorrata I.V.A.» marcada deducen ese % de su IVA y lo demás va a su cuenta de gasto. Las recibidas ya contabilizadas no cambian.')
  })
  it('cambiar el %: las dos columnas; el de antes en la frase', () => {
    const b = con(CON, { prorrataPct: '75,5' })
    expect(perfilAGuardar(CON, b)).toEqual({ vat_prorata: true, vat_prorata_pct: 75.5 })
    expect(textoGuardado(CON, b)).toBe('Guardado: la prorrata es del 75,5 % (antes 80 %). Las recibidas ya contabilizadas no cambian.')
  })
  it('desmarcarla: sin prorrata y sin %, aunque quede escrito', () => {
    const b = con(CON, { prorrata: false })
    expect(perfilAGuardar(CON, b)).toEqual({ vat_prorata: false, vat_prorata_pct: null })
    expect(textoGuardado(CON, b)).toBe('Guardado: ya no aplica prorrata: sus recibidas deducen todo su IVA. Las recibidas ya contabilizadas no cambian.')
  })
  it('marcada sin % o con uno que no vale: hay cambios, pero no se guarda (y nada de la prorrata va a la base)', () => {
    const b = con(SIN, { prorrata: true })
    expect(hayCambios(SIN, b)).toBe(true)
    expect(porQueNoSeGuarda(b)).toMatch(/^Escribe el % de prorrata/)
    expect(perfilAGuardar(SIN, b)).toBeNull()
    const c = con(SIN, { prorrata: true, prorrataPct: '100', criterioCaja: true })
    expect(porQueNoSeGuarda(c)).toBe('Con el 100 % no hay prorrata: desmarca «Aplicar prorrata I.V.A.».')
    expect(perfilAGuardar(SIN, c)).toEqual({ vat_cash_basis: true })
  })
  it('con el criterio de caja a la vez: un solo envío con lo cambiado', () => {
    const b = con(SIN, { prorrata: true, prorrataPct: '60', criterioCaja: true })
    expect(perfilAGuardar(SIN, b)).toEqual({ vat_cash_basis: true, vat_prorata: true, vat_prorata_pct: 60 })
    expect(cuantosCambios(SIN, b)).toBe(2)
  })
})

describe('E5c · la ventana: la casilla y, marcada, el %', () => {
  const pinta = (d: DatosParametros, b: Borrador) => renderToStaticMarkup(
    <MemoryRouter>
      <VistaParametros empresa="EMPRESA DE EJEMPLO S.L." pestana="Parametrización" alPestana={() => {}} datos={d} borrador={b} error={null}
        aviso={null} hay={false} noSeGuarda={null} guardando={false} alCambiar={() => {}} alGuardar={() => {}} alDeshacer={() => {}} />
    </MemoryRouter>,
  )
  it('sin marcar: la casilla, sin el %', () => {
    const html = pinta(SIN, borradorDe(SIN))
    expect(html).toMatch(/Aplicar prorrata I\.V\.A\. <small>· mismo dato que usan las recibidas y el 303<\/small><\/span><input type="checkbox"\/>/)
    expect(html).not.toContain('e5p-prorrata-pct')
  })
  it('marcada: el %, la marca «lo añade Sumied» y para qué sirve', () => {
    const html = pinta(CON, borradorDe(CON))
    expect(html).toMatch(/role="group" aria-label="% de prorrata"/)
    expect(html).toMatch(/id="e5p-prorrata-pct"[^>]*value="80"/)
    expect(html).toContain('lo añade Sumied')
    expect(html).toContain('Lo aplican las recibidas con «Prorrata I.V.A.» marcada')
  })
  it('marcada con un % que no vale: el porqué, en rojo, al lado', () => {
    const html = pinta(SIN, con(SIN, { prorrata: true, prorrataPct: '100' }))
    expect(html).toMatch(/aria-invalid="true"/)
    expect(html).toMatch(/data-tono="mal">Con el 100 % no hay prorrata/)
  })
})

describe('E5c · nadie más lee ni guarda la prorrata vieja (company.vat_prorrata_pct)', () => {
  const lee = (r: string) => readFileSync(r, 'utf8')
  it('las recibidas, la ficha y Parámetros leen la prorrata efectiva', () => {
    for (const f of ['src/modules/conta/services/prorrataService.ts', 'src/modules/conta/services/propuestasLibroService.ts', 'src/modules/conta/services/parametrosEmpresaService.ts']) {
      expect(lee(f)).not.toMatch(/select\('vat_prorrata_pct'\)|tabla\('company'\)\.select\('vat_prorrata/)
    }
    // E5b2: la de la empresa, la efectiva (la suya o la del despacho), de un solo sitio.
    expect(lee('src/modules/conta/services/prorrataService.ts')).toContain('leerParametrosEfectivos(companyId)')
    expect(lee('src/modules/conta/services/prorrataService.ts')).not.toContain('conta_empresa_prorrata')
  })
  it('«Tus impuestos» ya no la guarda: la enseña y lleva a Parámetros', () => {
    expect(lee('src/modules/conta/services/empresaDatosService.ts')).not.toMatch(/vat_prorata(_pct)?:/)
    expect(lee('src/modules/conta/pages/AjustesPage.tsx')).not.toContain('ApartadoProrrata')
    expect(lee('src/modules/conta/empresa/ApartadosEmpresa.tsx')).toContain('El SII y la prorrata se cambian en')
  })
})
