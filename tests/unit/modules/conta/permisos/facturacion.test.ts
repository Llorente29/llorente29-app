// P01f · El permiso «Facturación y cobros» (Julio, 01/12): lo que se VE. Contra
// las direcciones de verdad de Sumied (CONTA.rutas) y el menú de verdad
// (PRODUCTOS), no contra una lista escrita para la prueba (regla 31).
import { describe, it, expect } from 'vitest'
import { CONTA } from '@/config/navegacion'
import { PRODUCTOS, productosVisibles, pestanasVisibles, type Contexto } from '@/modules/conta/esqueleto/productos'
import {
  ENTRADA_FACTURACION, FRASE_SIN_ACCESO, PERMISOS_AL_INVITAR, ROL_FACTURACION, destinoFacturacion, esFacturacion, nombreDelPermiso,
} from '@/modules/conta/permisos/facturacion'

const ctx = (x: Partial<Contexto> = {}): Contexto => ({
  hosteleria: true, gestoria: true, diez: true, erp10: true, asesoria: true, demo: true, ventasPorDia: true,
  interruptores: new Set(['conta_facturacion', 'conta_laboral', 'conta_impuestos']), ...x,
})

describe('P01f · Facturación y cobros: las direcciones', () => {
  const zona = Object.entries(CONTA.rutas).filter(([, r]) => r === CONTA.rutas.clientesCuotas || r.startsWith(`${CONTA.rutas.clientesCuotas}/`))
  const fuera = Object.entries(CONTA.rutas).filter(([k]) => !zona.some(([z]) => z === k) && k !== 'inicio')

  it('pasan las de «Clientes y cuotas», todas (el mes, clientes, ficha, facturar, facturas, tarifa, datos, cobro)', () => {
    expect(zona.map(([k]) => k).sort()).toEqual(expect.arrayContaining(['clientesCuotas', 'inicioGestoria', 'tarifasGestoria', 'clienteGestoria', 'facturasCuotas', 'facturarMes', 'datosClientes', 'cobroGestoria']))
    for (const [, r] of zona) expect(destinoFacturacion(`/${CONTA.modulo}/${r.replace(/:[a-zA-Z]+/g, 'x')}`)).toBe('pasa')
    expect(destinoFacturacion(`/${CONTA.modulo}/${CONTA.rutas.clienteGestoria}/123?empresa=abc`)).toBe('pasa')
  })
  it('ninguna otra de Sumied: contabilidad, impuestos, laboral, bancos, ajustes… sin acceso', () => {
    expect(fuera.length).toBeGreaterThan(60)
    for (const [k, r] of fuera) expect([k, destinoFacturacion(`/${CONTA.modulo}/${r.replace(/:[a-zA-Z]+/g, 'x')}`)]).toEqual([k, 'sin-acceso'])
  })
  it('ni las de Folvy, ni una que se parece', () => {
    for (const r of ['/kitchen', '/kitchen/recetas', '/personal', '/configuracion/usuarios', '/pendientes', '/_admin', `/${CONTA.modulo}/ventas/clientes-y-cuotas-falsa`, `/${CONTA.modulo}/ventas`])
      expect([r, destinoFacturacion(r)]).toEqual([r, 'sin-acceso'])
  })
  it('por la raíz, por Sumied a secas y por su Inicio entra a «El mes de un vistazo»', () => {
    for (const r of ['/', '', `/${CONTA.modulo}`, `/${CONTA.modulo}/`, `/${CONTA.modulo}/${CONTA.rutas.inicio}`]) expect(destinoFacturacion(r)).toBe('entrada')
    expect(ENTRADA_FACTURACION).toBe(`/${CONTA.modulo}/${CONTA.rutas.inicioGestoria}`)
    expect(destinoFacturacion(ENTRADA_FACTURACION)).toBe('pasa')
  })
  it('la frase, la de Julio', () => {
    expect(FRASE_SIN_ACCESO).toBe('No tienes acceso a esta parte de Sumied. Pídeselo a quien te invitó.')
  })
})

describe('P01f · Facturación y cobros: el menú', () => {
  it('con todo encendido, solo sale «Clientes y cuotas», con sus cinco páginas; sin Ajustes', () => {
    const vistos = productosVisibles(ctx({ soloFacturacion: true }))
    expect(vistos.map((p) => p.id)).toEqual(['clientesCuotas'])
    expect(pestanasVisibles(vistos[0], ctx({ soloFacturacion: true })).map((t) => t.etiqueta)).toEqual(['Inicio', 'Clientes', 'Facturar el mes', 'Facturas del mes', 'Tarifa y paquetes'])
  })
  it('sin el permiso, el menú de siempre (la regla 31: a los dos lados)', () => {
    expect(productosVisibles(ctx()).length).toBe(PRODUCTOS.filter((p) => p.ruta !== null).length)
    expect(productosVisibles(ctx({ soloFacturacion: false })).map((p) => p.id)).toEqual(productosVisibles(ctx()).map((p) => p.id))
  })
  it('en una empresa que no es gestoría, no sale nada (ni un apartado vacío)', () => {
    expect(productosVisibles(ctx({ soloFacturacion: true, gestoria: false }))).toEqual([])
  })
})

describe('P01f · Facturación y cobros: al invitar', () => {
  it('tres permisos, el nuevo con su frase', () => {
    expect(PERMISOS_AL_INVITAR.map((p) => p.texto)).toEqual(['Todo (administrador)', 'Encargado', 'Facturación y cobros'])
    expect(PERMISOS_AL_INVITAR[2].valor).toBe(ROL_FACTURACION)
    expect(PERMISOS_AL_INVITAR[2].frase).toBe('Ve y gestiona la facturación del mes, los clientes y sus cuotas, las facturas y los impagos. No ve contabilidad, impuestos, nóminas ni bancos.')
  })
  it('su nombre en la lista de quién entra', () => {
    expect(nombreDelPermiso('facturacion')).toBe('Facturación y cobros')
    expect(nombreDelPermiso('manager')).toBe('Encargado')
    expect(esFacturacion('facturacion')).toBe(true)
    expect(esFacturacion('admin')).toBe(false)
    expect(esFacturacion(null)).toBe(false)
  })
})
