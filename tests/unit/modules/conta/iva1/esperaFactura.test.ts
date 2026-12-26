// IVA1 · Por qué espera una factura: los grupos de motivos, las filas con su botón y las cuentas por proveedor.
import { describe, expect, it } from 'vitest'
import { NO_ESPERA, cuentasPorProveedor, esperaDeLaBase, faltaContestarIva, filasDeEspera, grupoDelMotivo, gruposConNumero, type EsperaFactura } from '@/modules/conta/lib/esperaFactura'
import { filasDeLaLista, filtrosDe } from '@/modules/conta/documentos/recibidas'
import type { FilaDocumento } from '@/modules/conta/documentos/documentos'

const espera = (x: Partial<EsperaFactura>): EsperaFactura => ({ ...NO_ESPERA, espera: true, solas: true, ...x })
const IVA = { clase: 'regalo', texto: 'Parece un regalo o un obsequio.' }

describe('IVA1 · los motivos, en grupos', () => {
  it('cada frase de la base cae en su grupo, y una nueva en «Otros motivos»', () => {
    expect([
      'Falta la cuenta de gasto en la ficha de Tienda inventada.',
      'Falta decir si su IVA se deduce: parece un regalo o un obsequio.',
      'Falta la subcuenta en la ficha de Tienda inventada.',
      'Es la primera vez que llega una factura de Tienda inventada.',
      'La lectura dudó: el total.',
      'Su IVA no se deduce, y Cegid no lo admite por la conexión: la mete una persona.',
      'Está todo: se contabiliza sola en la próxima media hora.',
      'Una frase que hoy no existe.', '', null,
    ].map(grupoDelMotivo)).toEqual(['cuenta', 'iva', 'ficha', 'nuevo', 'lectura', 'cegid', 'lista', 'otros', 'sin-mirar', 'sin-mirar'])
  })
  it('cuenta las de cada grupo y no pierde ninguna', () => {
    const g = gruposConNumero(['Falta decir si su IVA se deduce: x', 'Falta la cuenta de gasto en la ficha de A.', 'Falta la cuenta de gasto en la ficha de B.', null])
    expect(g.map((x) => [x.id, x.n])).toEqual([['cuenta', 2], ['iva', 1], ['sin-mirar', 1]])
  })
  it('la lista se filtra por el grupo, solo en «Por revisar»', () => {
    const fila = (id: string) => ({ id, tipo: 'factura', estado: 'para_mirar', proveedor: { id: 'p', nombre: 'P' }, numero: id, fecha: '2026-12-01', total: 1, canal: 'correo', llego: '2026-12-01T08:00:00Z' }) as unknown as FilaDocumento
    const extra = (motivo: string) => ({ base: 1, iva: 0, pagada: null, comoPagada: null, localId: null, local: null, motivo })
    const m = new Map([['a', extra('Falta la cuenta de gasto en la ficha de P.')], ['b', extra('La lectura dudó: el total.')]])
    const ids = (q: string) => filasDeLaLista([fila('a'), fila('b')], m, filtrosDe(new URLSearchParams(q))).map((x) => x.id).sort()
    expect(ids('ver=por-revisar&que=cuenta')).toEqual(['a'])
    expect(ids('ver=por-revisar')).toEqual(['a', 'b'])
    expect(ids('ver=todas&que=cuenta')).toEqual(['a', 'b'])
  })
})

describe('IVA1 · en la factura', () => {
  it('falta la cuenta de gasto: el botón guarda la que hay puesta', () => {
    const [f] = filasDeEspera(espera({ motivo: 'Falta la cuenta de gasto en la ficha de Tienda inventada.' }), { cuenta: '62900001', hayProveedor: true })
    expect(f.botones[0]).toEqual({ texto: 'Guardar la 62900001 en su ficha', arreglo: { que: 'cuenta', codigo: '62900001' } })
  })
  it('sin cuenta puesta no ofrece guardar ninguna: solo abrir su ficha', () => {
    const [f] = filasDeEspera(espera({ motivo: 'Falta la cuenta de gasto en la ficha de Tienda inventada.' }), { cuenta: null, hayProveedor: true })
    expect(f.botones.map((b) => b.texto)).toEqual(['Abrir su ficha'])
  })
  it('la pregunta del IVA va con sus dos respuestas, no se dice dos veces y frena el contabilizar a mano', () => {
    const e = espera({ motivo: 'Falta decir si su IVA se deduce: parece un regalo.', iva: IVA })
    const filas = filasDeEspera(e, { cuenta: '629', hayProveedor: true })
    expect(filas.map((x) => x.id)).toEqual(['iva'])
    expect(filas[0].botones.map((b) => b.texto)).toEqual(['No se deduce', 'Sí se deduce'])
    expect(faltaContestarIva(e)).toMatch(/IVA/)
    expect(faltaContestarIva(espera({ segura: true }))).toBeNull()
  })
  it('con el interruptor apagado, lo dice; y la que ya no espera, nada', () => {
    expect(filasDeEspera(espera({ solas: false }), { cuenta: null, hayProveedor: true })[0].fuerte).toBe('La contabilizas tú.')
    expect(filasDeEspera(esperaDeLaBase({ espera: false }), { cuenta: null, hayProveedor: true })).toEqual([])
  })
  it('lo que la pantalla ya explica no se repite', () => {
    expect(filasDeEspera(espera({ motivo: 'Hay otra del mismo proveedor con el mismo número.' }), { cuenta: null, hayProveedor: true, yaDicho: ['repetida'] })).toEqual([])
  })
})

describe('IVA1 · la cuenta de gasto de cada proveedor, de una vez', () => {
  const c = (codigo: string) => ({ codigo, nombre: 'Gasto' })
  it('una fila por proveedor; con cuentas distintas no propone ninguna', () => {
    const r = cuentasPorProveedor([
      { proveedorId: 'a', nombre: 'A', cuenta: c('629') }, { proveedorId: 'a', nombre: 'A', cuenta: c('629') },
      { proveedorId: 'b', nombre: 'B', cuenta: c('629') }, { proveedorId: 'b', nombre: 'B', cuenta: null }, { proveedorId: null, nombre: 'C', cuenta: c('629') },
    ])
    expect(r.map((x) => [x.proveedorId, x.facturas, x.cuenta?.codigo ?? null])).toEqual([['a', 2, '629'], ['b', 2, null]])
  })
})
