// tests/unit/conta/lineasDeSuLiquidacionSinEmpresas.test.tsx
//
// La ficha del proveedor también se abre desde Cocina (/kitchen/proveedores/:id),
// donde no hay EmpresasProveedor. «Lo que sé de las líneas de su liquidación»
// (#633) pedía la empresa activa con useEmpresas(), que lanza fuera del
// proveedor: la pantalla entera caía con «useEmpresas fuera de
// EmpresasProveedor». Aquí: sin empresas, esa parte no sale y la ficha sigue.

import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { FichaContext, type ContextoFicha } from '@/modules/conta/proveedor/contexto'
import { EmpresasContexto, useEmpresas, useEmpresasSiHay, type EstadoEmpresas } from '@/modules/conta/empresa/contexto'
import { LineasDeSuLiquidacion } from '@/modules/conta/proveedor/LineasDeSuLiquidacion'

const ficha = { datos: { ficha: { id: 'prov-1' } } } as unknown as ContextoFicha

const empresas: EstadoEmpresas = {
  cargando: false, error: null, empresas: [],
  activa: { id: 'emp-1', nombre: 'Taberna', razonSocial: null, nif: null, completa: true, pasoAlta: null, tieneDireccion: true },
  elegir: () => {}, recargar: () => {},
}

function enFicha(hijo: React.ReactNode) {
  return createElement(FichaContext.Provider, { value: ficha }, hijo)
}

describe('LineasDeSuLiquidacion · ficha abierta desde Cocina (sin EmpresasProveedor)', () => {
  it('no rompe la pantalla: no lanza y no pinta nada', () => {
    expect(() => renderToStaticMarkup(enFicha(createElement(LineasDeSuLiquidacion)))).not.toThrow()
    expect(renderToStaticMarkup(enFicha(createElement(LineasDeSuLiquidacion)))).toBe('')
  })

  it('dentro de contabilidad (con EmpresasProveedor) sigue montando igual', () => {
    const html = renderToStaticMarkup(
      createElement(EmpresasContexto.Provider, { value: empresas }, enFicha(createElement(LineasDeSuLiquidacion))),
    )
    // Hasta saber si liquida cada mes (lo dice la base, después de montar), no sale.
    expect(html).toBe('')
  })
})

describe('useEmpresasSiHay · para las piezas que también usa Cocina', () => {
  function Mira({ alVer }: { alVer: (v: EstadoEmpresas | null) => void }) {
    alVer(useEmpresasSiHay())
    return null
  }

  it('fuera de EmpresasProveedor da null, sin lanzar', () => {
    let visto: EstadoEmpresas | null | undefined
    renderToStaticMarkup(createElement(Mira, { alVer: (v) => { visto = v } }))
    expect(visto).toBeNull()
  })

  it('dentro, da lo mismo que useEmpresas', () => {
    let visto: EstadoEmpresas | null | undefined
    renderToStaticMarkup(createElement(EmpresasContexto.Provider, { value: empresas }, createElement(Mira, { alVer: (v) => { visto = v } })))
    expect(visto?.activa?.id).toBe('emp-1')
  })

  it('useEmpresas sigue lanzando fuera (las pantallas solo de contabilidad lo necesitan dentro)', () => {
    function Exige() { useEmpresas(); return null }
    expect(() => renderToStaticMarkup(createElement(Exige))).toThrow('useEmpresas fuera de EmpresasProveedor')
  })
})
