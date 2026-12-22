// Ficha v4 · revisión de los expertos (19/12) · Prueba de COMPONENTE de lo contratado con la nota de cargo. useNotaDeCargo,
// simulado: un cliente INVENTADO con nota de dos empresas del despacho el mismo mes, líneas que acaban en « · N trabajadores»
// (como las escribe recibo.ts) y un cobrar_cent distinto de la suma de sus líneas. La sección Contratado tiene que dar UNA cifra
// (la suma de cobrar_cent de las dos notas, la misma que «Al mes»: regla 30) y una línea por servicio.
import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'

const NOTAS = [
  { company_id: 'empresa-1', mes: '2026-12', numero: 'NC-1', estado: 'emitido', total_cent: 30000, cobrar_cent: 28000,
    lineas: [{ texto: 'Gestión laboral · 6 trabajadores', importeCent: 14520, cuenta: '', trabajadores: [1, 2, 3, 4, 5, 6] },
      { texto: 'Servicios Contables - Fiscal', importeCent: 12000, cuenta: '', trabajadores: null }] },
  { company_id: 'empresa-2', mes: '2026-12', numero: 'NC-2', estado: 'emitido', total_cent: 6000, cobrar_cent: 5000,
    lineas: [{ texto: 'Gestión laboral · 2 trabajadores', importeCent: 4840, cuenta: '', trabajadores: [1, 2] }] },
  // De un mes anterior: no cuenta.
  { company_id: 'empresa-1', mes: '2026-11', numero: 'NC-0', estado: 'emitido', total_cent: 99999, cobrar_cent: null, lineas: [] },
]

vi.mock('@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota', () => ({
  useNotaDeCargo: () => ({ data: { notas: NOTAS }, isError: false, isLoading: false }),
}))
vi.mock('@/modules/conta/crm/clientes/ficha/datosCobrosFicha', () => ({
  useCobrosFicha: () => ({ data: { periodos: [], sueltas: [], servicios: new Map() }, isLoading: false, isError: false, error: null }),
}))

const { useNotaDeCargo } = await import('@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota')
const { default: SeccionContratado } = await import('@/modules/conta/crm/clientes/ficha/secciones/SeccionContratado')

function Ficha() {
  const nota = useNotaDeCargo('cuenta-inventada', 'cliente-inventado', '2026-12-19')
  const ctx = {
    cuenta: 'cuenta-inventada', partyId: 'cliente-inventado', ahora: new Date('2026-12-19T10:00:00Z'), nota,
    cobros: { suscripciones: [], lineas: [], servicios: new Map() },
    paga: { data: null, isLoading: false },
  }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return createElement(SeccionContratado, { ctx: ctx as any })
}

describe('Contratado con nota de cargo de dos empresas (componente, useNotaDeCargo simulado)', () => {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(Ficha)))
  it('la cifra es la suma de cobrar_cent de una nota por empresa del último mes, no la de sus líneas', () => {
    expect(html).toContain('330 €/mes')        // 280 € + 50 €; las líneas suman 313,60 €
    expect(html).not.toContain('313,60')
    expect(html).toContain('2 notas de cargo de diciembre · NC-1, NC-2')
  })
  // Revisión 2 (20/12) · Antes daba el descuadre por bueno: 330 € de total con filas que sumaban 313,60 €.
  it('el total es la suma de sus filas: la diferencia sale como «Ajuste de la nota de cargo»', () => {
    expect(html).toContain('Ajuste de la nota de cargo')
    expect(html).toContain('16,40 €')          // 330 € − 313,60 €
    const tabla = html.slice(html.indexOf('Lo contratado'), html.indexOf('Cuotas'))
    const importes = [...tabla.matchAll(/>(-?[\d.]+(?:,\d{1,2})?) €</g)].map((m) => Math.round(Number(m[1].replace(/\./g, '').replace(',', '.')) * 100))
    expect(importes.reduce((t, x) => t + x, 0)).toBe(33000)
  })
  it('una línea por servicio: « · N trabajadores» no parte «Gestión laboral» en dos', () => {
    expect(html.match(/>Gestión laboral</g)).toHaveLength(1)
    expect(html).toContain('193,60 €')        // 145,20 € + 48,40 €
    expect(html).toContain('8 trabajadores')
    expect(html).not.toContain('· 6 trabajadores<')
  })
})
