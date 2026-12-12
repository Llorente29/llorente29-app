// tests/unit/modules/conta/mfc/marcaDeApunte.test.tsx
//
// MFC · Una marca con varias subcuentas de ventas: la marca de un apunte (la suya; si no, la de su subcuenta; si no,
// ninguna), lo que viene de la base y la ficha de la marca en Definiciones › Analítica. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { deLaBase, mapaSubcuentaMarca, marcaDeApunte, nombresComerciales, ordenSubcuentas, papelDeCodigo, porQueNoSeAnade, totalMarca } from '@/modules/conta/lib/marcaDeApunte'
import { FichaMarca } from '@/modules/conta/analitica/MarcasSubcuentas'

const base = {
  desde: '2026-01-01', puede: true,
  marcas: [
    { id: 'L', nombre: 'Marca L', activa: true, subcuentas: [
      { cuenta_id: 'c12', cuenta: '70000012', nombre: 'Ventas otro nombre', papel: 'ventas', principal: false, nombre_comercial: 'Nombre comercial X', apuntes: 5, importe: 5594.59 },
      { cuenta_id: 'c811', cuenta: '70800011', nombre: 'Devoluciones L', papel: 'devoluciones', principal: true, nombre_comercial: null, apuntes: 2, importe: -205.87 },
      { cuenta_id: 'c11', cuenta: '70000011', nombre: 'Ventas L', papel: 'ventas', principal: true, nombre_comercial: null, apuntes: 91, importe: 12436.97 },
      { cuenta_id: 'c812', cuenta: '70800012', nombre: 'Devoluciones otro nombre', papel: 'devoluciones', principal: false, nombre_comercial: 'Nombre comercial X', apuntes: 3, importe: -79.87 },
    ] },
    { id: 'M', nombre: 'Marca M', activa: true, subcuentas: [{ cuenta_id: 'c21', cuenta: '70000021', nombre: 'Ventas M', papel: 'ventas', principal: true, nombre_comercial: null, apuntes: 1, importe: 10 }] },
  ],
  libres: [{ cuenta_id: 'c99', cuenta: '70000099', nombre: 'Ventas sin marca', papel: 'ventas' }],
}

describe('MFC · la marca de un apunte', () => {
  const d = deLaBase(base)
  const mapa = mapaSubcuentaMarca(d.marcas)
  it('la suya manda; sin marca, la de su subcuenta (principal o de un nombre comercial); si no, ninguna', () => {
    expect(marcaDeApunte({ brandId: 'M', companyAccountId: 'c12' }, mapa)).toBe('M')
    expect(marcaDeApunte({ brandId: null, companyAccountId: 'c12' }, mapa)).toBe('L')
    expect(marcaDeApunte({ companyAccountId: 'c812' }, mapa)).toBe('L')
    expect(marcaDeApunte({ brandId: null, companyAccountId: 'c11' }, mapa)).toBe('L')
    expect(marcaDeApunte({ brandId: null, companyAccountId: 'c99' }, mapa)).toBeNull()
  })
  it('si una subcuenta saliera en dos marcas, manda la principal (como la vista de la base)', () => {
    const raro = mapaSubcuentaMarca([
      { id: 'A', nombre: 'A', activa: true, subcuentas: [{ cuentaId: 'x', cuenta: '70000001', nombre: '', papel: 'ventas', principal: false, nombreComercial: 'n', apuntes: 0, importe: 0 }] },
      { id: 'B', nombre: 'B', activa: true, subcuentas: [{ cuentaId: 'x', cuenta: '70000001', nombre: '', papel: 'ventas', principal: true, nombreComercial: null, apuntes: 0, importe: 0 }] },
    ])
    expect(raro.get('x')).toBe('B')
  })
  it('de la base: orden (la principal primero, ventas antes que devoluciones), nombres comerciales y total', () => {
    expect(d.marcas[0].subcuentas.map((s) => s.cuenta)).toEqual(['70000011', '70800011', '70000012', '70800012'])
    expect(ordenSubcuentas(d.marcas[0].subcuentas)).toEqual(d.marcas[0].subcuentas)
    expect(nombresComerciales(d.marcas[0])).toEqual(['Nombre comercial X'])
    expect(totalMarca(d.marcas[0])).toBe(17745.82)
    expect(d.libres[0]).toEqual({ cuentaId: 'c99', cuenta: '70000099', nombre: 'Ventas sin marca', papel: 'ventas' })
    expect(deLaBase(null)).toEqual({ desde: '', puede: false, marcas: [], libres: [] })
  })
  it('el papel por el código y por qué no se añade aún', () => {
    expect([papelDeCodigo('70000012'), papelDeCodigo('70800012'), papelDeCodigo('70500001'), papelDeCodigo('57000000')]).toEqual(['ventas', 'devoluciones', 'ventas', null])
    expect(porQueNoSeAnade(null, 'X')).toBe('Elige la subcuenta.')
    expect(porQueNoSeAnade('c99', '   ')).toMatch(/nombre comercial/)
    expect(porQueNoSeAnade('c99', 'x'.repeat(121))).toMatch(/120/)
    expect(porQueNoSeAnade('c99', 'Nombre comercial X')).toBeNull()
  })
})

describe('MFC · la ficha de la marca', () => {
  const d = deLaBase(base)
  const nada = () => undefined
  it('sus cuatro subcuentas, la principal con «La de cada día», quitar solo en las adicionales, y añadir apagado hasta que hay subcuenta y nombre', () => {
    const h = renderToStaticMarkup(<FichaMarca marca={d.marcas[0]} datos={d} companyId="e" quien={null} aviso={null} alCambiar={nada} />)
    for (const c of ['70000011', '70800011', '70000012', '70800012']) expect(h).toContain(c)
    expect((h.match(/La de cada día/g) ?? []).length).toBe(2)
    expect((h.match(/aria-label="Quitar la /g) ?? []).length).toBe(2)
    expect(h).toContain('Quitar la 70000012 de Marca L')
    expect(h).not.toContain('Quitar la 70000011')
    expect(h).toContain('17.745,82')
    expect(h).toContain('70000099 · Ventas sin marca')
    expect(h).toMatch(/disabled=""[^>]*title="Elige la subcuenta\."|title="Elige la subcuenta\."[^>]*disabled=""/)
    expect(h).toContain('Devoluciones')
    const texto = h.replace(/<[^>]*>/g, ' ')
    for (const jerga of ['conta_', 'brand', 'principal']) expect(texto).not.toContain(jerga)
  })
  it('sin permiso: se ve, sin quitar ni añadir, y dice quién puede', () => {
    const h = renderToStaticMarkup(<FichaMarca marca={d.marcas[0]} datos={{ ...d, puede: false }} companyId="e" quien={null} aviso={null} alCambiar={nada} />)
    expect(h).not.toContain('Quitar la ')
    expect(h).not.toContain('Añadir una subcuenta')
    expect(h).toContain('Solo un administrador o un encargado')
  })
  it('sin subcuentas libres: lo dice, sin el formulario', () => {
    const h = renderToStaticMarkup(<FichaMarca marca={d.marcas[0]} datos={{ ...d, libres: [] }} companyId="e" quien={null} aviso={null} alCambiar={nada} />)
    expect(h).toContain('No queda ninguna subcuenta del grupo 70 sin marca')
    expect(h).not.toContain('Añadir una subcuenta')
    expect((h.match(/aria-label="Quitar la /g) ?? []).length).toBe(2)
  })
  it('el aviso de lo que ha pasado (regla 8)', () => {
    const h = renderToStaticMarkup(<FichaMarca marca={d.marcas[0]} datos={d} companyId="e" quien={null} aviso={{ tono: 'bien', texto: 'Guardado: la 70000099 cuenta ahora como ventas de Marca L.' }} alCambiar={nada} />)
    expect(h).toMatch(/role="status"[^>]*><p class="ms-aviso" data-tono="bien">Guardado: la 70000099/)
  })
})
