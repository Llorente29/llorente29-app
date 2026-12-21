// tests/unit/modules/conta/fichaCliente/fichaCliente.test.ts
//
// Sumied (21/12) · La ficha del cliente, pura (src/modules/conta/fichaCliente/fichaCliente.ts): cuenta con la misma vara
// que la Bandeja y Hoy, «Aprobar N» solo lleva lo listo, no esconde lo que no ha podido leer, y la pantalla solo sale
// detrás de la cinta o la barra clara. Datos inventados.

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Pendientes } from '@/modules/conta/lib/cifrasLibro'
import type { BandejaEmpresa, ItemBandeja } from '@/modules/conta/bandeja/bandeja'
import {
  PESTANAS_CLIENTE, contadorPestana, estadoCliente, filasDelCliente, impuestosQueVienen, inicialesCliente, porAprobar, vencenYa,
  type LeidoCliente,
} from '@/modules/conta/fichaCliente/fichaCliente'

const P = (o: Partial<Pendientes> = {}): Pendientes => ({
  comprasDecidir: 0, facturasParaMirar: 0, facturasPorAclarar: 0, asientosPorValidar: 0, bancosConfirmar: 0, bancosAclarar: 0, ...o,
})
const item = (tipo: ItemBandeja['tipo'], id: string, deConfianza: boolean): ItemBandeja => ({
  clave: `${tipo}:${id}`, tipo, id, empresaId: 'e1', empresaNombre: 'Carpintería Inventada S.L.', titulo: `Cosa ${id}`, detalle: '',
  importe: null, fecha: '2026-12-10', deConfianza, porQueNo: deConfianza ? null : 'Míralo tú', porque: null,
  fuente: {} as ItemBandeja['fuente'],
})
const bandeja = (items: Partial<BandejaEmpresa['items']> = {}): BandejaEmpresa =>
  ({ id: 'e1', nombre: 'Carpintería Inventada S.L.', items: { recibidas: [], libros: [], bancosConfirmar: [], ...items }, fallos: {} })
const L = (o: Partial<LeidoCliente> = {}): LeidoCliente => ({ pendientes: P(), hecho: null, avisos: [], bandeja: bandeja(), ...o })

describe('Ficha del cliente · lo que espera tu sí', () => {
  it('lo que se aprueba sale de la Bandeja; «Aprobar N» lleva solo lo listo', () => {
    const { filas } = filasDelCliente(L({ bandeja: bandeja({ recibidas: [item('recibidas', '1', true), item('recibidas', '2', true), item('recibidas', '3', false)] }) }))
    expect(filas).toHaveLength(1)
    expect(filas[0]).toMatchObject({ clave: 'recibidas', numero: 3, titulo: '3 facturas recibidas para revisar', tono: 'accion', tipo: 'recibidas' })
    expect(filas[0].listas.map((x) => x.id)).toEqual(['1', '2'])
    expect(filas[0].quien).toBe('2 listas para aprobar; 1 factura para mirar tú')
  })
  it('lo ya aprobado en la pantalla (fuera) deja de contarse', () => {
    const l = L({ bandeja: bandeja({ libros: [item('libros', 'a', true), item('libros', 'b', true)] }) })
    expect(filasDelCliente(l, new Set(['libros:a'])).filas[0].numero).toBe(1)
    expect(filasDelCliente(l, new Set(['libros:a', 'libros:b'])).filas).toEqual([])
  })
  it('sin nada listo: se ve igual (regla 7) y sin «Aprobar»', () => {
    const { filas } = filasDelCliente(L({ bandeja: bandeja({ bancosConfirmar: [item('bancosConfirmar', 'm', false)] }) }))
    expect(filas[0]).toMatchObject({ numero: 1, tono: 'duda', listas: [] })
  })
  it('lo que necesita a la persona sale de conta_pendientes, y las compras dicen que son de toda la cuenta', () => {
    const { filas } = filasDelCliente(L({ pendientes: P({ facturasPorAclarar: 2, comprasDecidir: 5 }) }))
    expect(filas.map((f) => f.clave)).toEqual(['compras', 'aclarar'])
    expect(filas[0].quien).toContain('de toda la cuenta')
    expect(filas.every((f) => f.tipo === null && f.listas.length === 0)).toBe(true)
  })
  it('lo que no se ha podido leer no se esconde: se nombra', () => {
    const r = filasDelCliente(L({ pendientes: null, bandeja: bandeja({ libros: null }) }))
    expect(r.filas).toEqual([])
    expect(r.sinLeer).toContain('asientos propuestos')
    expect(r.sinLeer).toContain('facturas por aclarar')
  })
  it('el número de Contabilidad es lo de la Bandeja, no lo que necesita a la persona', () => {
    const { filas } = filasDelCliente(L({ pendientes: P({ facturasPorAclarar: 9 }), bandeja: bandeja({ libros: [item('libros', 'a', true)] }) }))
    expect(porAprobar(filas)).toBe(1)
  })
})

describe('Ficha del cliente · la cabecera y las pestañas', () => {
  it('el estado: en orden, lo que espera, o que no se ha podido leer todo', () => {
    expect(estadoCliente([], 0)).toEqual({ texto: 'En orden', tono: 'ok' })
    expect(estadoCliente([], 2).tono).toBe('neutro')
    const { filas } = filasDelCliente(L({ pendientes: P({ facturasPorAclarar: 1 }) }))
    expect(estadoCliente(filas, 0)).toEqual({ texto: '1 cosa espera de ti', tono: 'accion' })
  })
  it('las pestañas del lienzo, en su orden; las que aún no hay, sin destino', () => {
    expect(PESTANAS_CLIENTE.map((p) => p.nombre)).toEqual(['Resumen', 'Contabilidad', 'Fiscal', 'Laboral', 'Mercantil', 'Tesorería', 'Documentos', 'Relación'])
    expect(PESTANAS_CLIENTE.filter((p) => p.destino === null).map((p) => p.id)).toEqual(['mercantil', 'relacion'])
  })
  it('los números: Contabilidad en azul, Fiscal en rojo; sin nada, ninguno', () => {
    expect(contadorPestana('contabilidad', 4, 1)).toEqual({ n: 4, tono: 'accion' })
    expect(contadorPestana('fiscal', 4, 1)).toEqual({ n: 1, tono: 'falta' })
    expect(contadorPestana('fiscal', 4, 0)).toBeNull()
    expect(contadorPestana('laboral', 4, 1)).toBeNull()
  })
  it('las iniciales saltan la forma jurídica y las palabras de enlace', () => {
    expect(inicialesCliente('Carpintería Inventada S.L.')).toBe('CI')
    expect(inicialesCliente('La Espiga de Prueba')).toBe('EP')
    expect(inicialesCliente('Talleres Inventados, S.L.')).toBe('TI')
  })
})

describe('Ficha del cliente · impuestos que vienen', () => {
  it('del más cercano al más lejano, en rojo a dos días o menos', () => {
    const xs = impuestosQueVienen([
      { modelo: '303', que: 'IVA del 4.º trimestre de 2026', desde: '2027-01-01', hasta: '2027-01-30', domiciliado: '2027-01-25' },
      { modelo: '111', que: 'Retenciones del 4.º trimestre de 2026', desde: '2026-12-01', hasta: '2026-12-22', domiciliado: null },
    ], '2026-12-21')
    expect(xs.map((x) => x.modelo)).toEqual(['111', '303'])
    expect(xs[0].chip).toEqual({ texto: 'Vence mañana', tono: 'falta' })
    expect(vencenYa(xs)).toBe(1)
  })
})

describe('Ficha del cliente · detrás de las marcas', () => {
  const txt = readFileSync('src/modules/conta/fichaCliente/FichaClientePage.tsx', 'utf8')
  it('sin la cinta ni la barra clara lleva a Despacho › Empresas, como hasta hoy', () => {
    expect(txt).toContain("if (barra !== 'barra' && cinta !== 'cinta') return <Navigate to={rutaConta(CONTA.rutas.despachoEmpresas)} replace />")
  })
  it('aprueba con lo mismo que la Bandeja, con su rato para deshacer', () => {
    expect(txt).toContain('useAprobarConDeshacer')
    expect(readFileSync('src/modules/conta/bandeja/useAprobarConDeshacer.ts', 'utf8')).toContain('ESPERA_DESHACER')
  })
})
