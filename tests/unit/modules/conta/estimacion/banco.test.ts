// tests/unit/modules/conta/estimacion/banco.test.ts
//
// BAN1 · «Revisar el banco» de un autónomo en estimación (src/modules/conta/estimacion/banco.ts): en qué pestaña va cada
// movimiento, los contadores, lo que propone Sumied, la clave de «los próximos iguales», el resumen antes de procesar y
// el correo de «Pedir la factura». Todo inventado (T11). La FORMA de los conceptos es la del banco de la autónoma de
// prueba (117 movimientos del 01/11 al 12/12, leídos en solo lectura el 13/12): «<emisor> · <tipo de recibo>»,
// «<referencia con números> · <emisor>», préstamos «PRES.<número>», «2.PLAZO I.R.P.F.», traspasos, recibos de empresas
// con S.A. / S.L.U.; la comprobación con sus conceptos de verdad va en la descripción del PR (regla 31), no aquí.

import { describe, expect, it } from 'vitest'
import {
  agruparIguales, buscarMovimientos, claveConcepto, claveRegla, comoLoElegido, contar, ordenanteDe, ordenarIguales, sumaDe, correoPedir, pestanaDe, proponer, proveedorDelConcepto, resumir, saludo, sumarDias, trimestre,
  type FacturaLibro, type Movimiento, type Revision,
} from '@/modules/conta/estimacion/banco'

const mov = (id: string, importe: number, concepto: string, fecha = '2026-11-15'): Movimiento => ({ id, fecha, importe, concepto, cuentaId: 'c1' })
const rev = (movimientoId: string, estado: Revision['estado'], fuente: Revision['fuente'] = 'persona', extra: Partial<Revision> = {}): Revision => ({
  movimientoId, estado, salida: null, fuente, reglaId: null, otroId: null, documento: null, documentoIds: [], propuesta: estado === 'por_aprobar' ? { grupo: '21' } : null,
  porque: 'porque', fueraMargen: false, peticionId: null, lote: null, quien: 'Usuario Ejemplo', cuando: '2026-12-13T10:00:00Z', ...extra,
})
const fac = (id: string, documento: FacturaLibro['documento'], total: number, tercero: string, numero = id, fecha = '2026-11-01', casada = false): FacturaLibro => ({ id, documento, fecha, numero, tercero, total, casada })
const sinNada = { facturas: [] as FacturaLibro[], hechas: [] }

describe('las pestañas y los contadores', () => {
  it('cada estado va a su pestaña; lo de una regla, a «Aprobados por regla»; sin fila o deshecho, sin casar', () => {
    expect(pestanaDe(undefined)).toBe('sin-casar')
    expect(pestanaDe(rev('a', 'sin_casar'))).toBe('sin-casar')
    expect(pestanaDe(rev('a', 'pedida'))).toBe('sin-casar')
    expect(pestanaDe(rev('a', 'por_aprobar', 'regla'))).toBe('por-aprobar')
    expect(pestanaDe(rev('a', 'casado', 'sumied'))).toBe('por-aprobar')
    expect(pestanaDe(rev('a', 'aprobado', 'regla'))).toBe('por-regla')
    expect(pestanaDe(rev('a', 'apartado', 'regla'))).toBe('por-regla')
    expect(pestanaDe(rev('a', 'aprobado'))).toBe('a-mano')
    expect(pestanaDe(rev('a', 'apartado'))).toBe('apartados')
  })

  it('cuenta como conta_banco_est_contador: sin gasto (sin fila, sin casar, pedida), por aprobar y abonos sin ingreso', () => {
    const ms = [mov('1', -1452, 'A'), mov('2', -20000, 'B'), mov('3', -600, 'C'), mov('4', -31050, 'D'), mov('5', 41200, 'E'), mov('6', 81090, 'F'), mov('7', -4840, 'G')]
    const rs = new Map([['2', rev('2', 'apartado')], ['3', rev('3', 'por_aprobar', 'regla')], ['4', rev('4', 'aprobado', 'regla')], ['6', rev('6', 'casado', 'sumied')], ['7', rev('7', 'pedida')]])
    expect(contar(ms, rs)).toEqual({ cargosSinGasto: { n: 2, importe: 6292 }, porAprobar: { n: 1, importe: 600 }, abonosSinIngreso: { n: 1, importe: 41200 } })
  })
})

describe('lo que propone Sumied', () => {
  it('BAN4 · con dos cuotas del mismo importe, la de quien nombra el banco', () => {
    const facturas = [fac('e1', 'emitida', 6360, 'INVENTADA, FULANITA', '2026/1/1', '2026-11-01'), fac('e2', 'emitida', 6360, 'SUPUESTO, MENGANO', '2026/1/2', '2026-11-01')]
    expect(proponer(mov('1', 6360, 'TRANSF. DE MENGANO SUPUESTO'), { facturas, hechas: [] })).toMatchObject({ accion: 'buscar', facturas: ['e2'] })
    expect(proponer(mov('1', 6360, 'BIZUM RECIBIDO'), { facturas, hechas: [] })?.accion).not.toBe('buscar')
  })
  it('una sola factura del libro por el mismo importe: buscarla (y no una ya casada)', () => {
    const fs = [fac('t52', 'recibida', 5000, 'TELEFONIA DE MUESTRA, S.A.', 'TEL-52', '2026-12-01'), fac('t51', 'recibida', 5000, 'TELEFONIA DE MUESTRA, S.A.', 'TEL-51', '2026-11-01', true)]
    const s = proponer(mov('1', -5000, 'ADEUDO TELEFONIA DE MUESTRA SA', '2026-12-05'), { facturas: fs, hechas: [] })
    expect(s).toMatchObject({ accion: 'buscar', documento: 'recibida', facturas: ['t52'] })
    expect(s?.porque).toContain('TEL-52')
  })

  it('dos facturas del mismo proveedor que suman el cargo: buscarlas las dos', () => {
    const fs = [fac('a1', 'recibida', 7260, 'ASESORIA DE EJEMPLO, S.L.', '2026/A/0110'), fac('a2', 'recibida', 7260, 'ASESORIA DE EJEMPLO, S.L.', '2026/A/0120', '2026-12-01')]
    expect(proponer(mov('1', -14520, 'TRANSF. A ASESORIA DE EJEMPLO SL · FRAS NOV DIC', '2026-12-09'), { facturas: fs, hechas: [] })).toMatchObject({ accion: 'buscar', facturas: ['a1', 'a2'] })
  })

  it('un abono con su expedida: buscarla; la devolución de Hacienda y los traspasos no son ingresos', () => {
    expect(proponer(mov('1', 81090, 'TRANSF. DE AGENCIA DE MUESTRA SA', '2026-12-05'), { facturas: [fac('e35', 'emitida', 81090, 'AGENCIA DE MUESTRA, S.A.', '2026/T/0035', '2026-11-28')], hechas: [] })?.accion).toBe('buscar')
    expect(proponer(mov('2', 41200, 'DEVOLUCION AEAT IRPF 2025'), sinNada)?.accion).toBe('no_ingreso')
    expect(proponer(mov('3', 100000, 'TRASPASO'), sinNada)?.accion).toBe('no_ingreso')
    expect(proponer(mov('4', 1200, 'BIZUM RECIBIDO · BIZUM'), sinNada)).toBeNull()
  })

  it('lo evidente de los cargos, con la forma de los conceptos de la autónoma', () => {
    expect(proponer(mov('1', -20000, 'REINTEGRO CAJERO OF. 0000'), sinNada)?.accion).toBe('personal')
    expect(proponer(mov('2', -46892, 'PRES.00000000001'), sinNada)?.accion).toBe('no_gasto')
    expect(proponer(mov('3', -734378, '2.PLAZO I.R.P.F. · Q0000000H000'), sinNada)?.accion).toBe('no_gasto')
    expect(proponer(mov('4', -25676, 'AYTO MADRID PAGO'), sinNada)?.accion).toBe('no_gasto')
    expect(proponer(mov('5', -31050, 'RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL'), sinNada)).toMatchObject({ accion: 'gasto', grupo: '08' })
    expect(proponer(mov('6', -400, 'PRECIO ED. EXTRACTO'), sinNada)).toMatchObject({ accion: 'gasto', grupo: '21' })
    expect(proponer(mov('7', -7883, 'TELEFONIA DE MUESTRA S.A · Recibo de teléfono'), sinNada)?.accion).toBe('pedir')
    expect(proponer(mov('8', -12159, 'GASOLINERA EJEMPLO S.L.U.GASO · B00000000000'), sinNada)?.accion).toBe('pedir')
    // Un «Reintegro» que no es de cajero (una regularización del IRPF) no se aparta como retirada de efectivo.
    expect(proponer(mov('9', -4675, 'Reintegro regularizacion IRPF 2026 · Despacho de Ejemplo SL'), sinNada)?.accion).toBe('no_gasto')
    // Una tienda sin S.L. ni S.A.: Sumied no sabe, y lo dice (la fila sale igual, sin acción puesta).
    expect(proponer(mov('10', -1030, 'PASTELERIA DE EJEMPLO'), sinNada)).toBeNull()
    expect(proponer(mov('11', -13880, 'TIENDA ESPANA S A'), sinNada)).toBeNull()
  })

  it('aprende de lo que hizo una persona con el mismo concepto (y no cruza cargos con abonos)', () => {
    const hechas = [{ clave: 'COWORKING EJEMPLO SL', accion: 'gasto' as const, fecha: '2026-10-15', grupo: '12' }]
    expect(proponer(mov('1', -4840, 'ADEUDO COWORKING EJEMPLO SL · SALA'), { facturas: [], hechas })).toMatchObject({ accion: 'gasto', grupo: '12' })
    expect(proponer(mov('2', 4840, 'ADEUDO COWORKING EJEMPLO SL · SALA'), { facturas: [], hechas })).toBeNull()
  })
})

describe('la clave de «los próximos iguales»', () => {
  it('es un trozo SEGUIDO del concepto en mayúsculas (la base la busca con position), sin referencias ni números', () => {
    const casos: [string, string][] = [
      ['RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL', 'TESORERIA GENERAL SEGURIDAD SOCIAL'],
      ['ADEUDO TELEFONIA DE MUESTRA SA', 'TELEFONIA DE MUESTRA SA'],
      ['SEGUROS EJEMPLO S A SEG. · Recibo entidad de previsión', 'SEGUROS EJEMPLO S A SEG'],
      ['YOIGO - FACTURA-YC000000 · TELEFONIA DE MUESTRA S.A', 'TELEFONIA DE MUESTRA S.A'],
      ['ECIVP000000000000 · FINANCIERA EJEMPLO ENTIDAD FINAN', 'FINANCIERA EJEMPLO ENTIDAD FINAN'],
      ['COMISION MANTENIMIENTO CUENTA', 'COMISION MANTENIMIENTO CUENTA'],
    ]
    for (const [c, k] of casos) {
      expect(claveConcepto(c)).toBe(k)
      expect(c.toUpperCase()).toContain(claveConcepto(c))
    }
    expect(claveConcepto('UNA CADENA MUY LARGA DE PALABRAS QUE PASA DE LAS CUARENTA LETRAS SEGURO').length).toBeLessThanOrEqual(40)
  })
})

describe('en los abonos, la regla se ata al ordenante (Julio, 13/12)', () => {
  it('lee quién manda el abono y, si no lo dice, no hay regla', () => {
    expect(ordenanteDe('TRANSFER INMEDIATA · AGENCIA DE MUESTRA SA')).toBe('AGENCIA DE MUESTRA SA')
    expect(ordenanteDe('QBOASESORES-MCDKTC · GOCARDLESS SAS')).toBe('GOCARDLESS SAS')
    expect(ordenanteDe('TRANSF. DE EDITORIAL DE EJEMPLO SL')).toBe('EDITORIAL DE EJEMPLO SL')
    expect(ordenanteDe('BIZUM DE ALUMNO DE EJEMPLO UNO')).toBe('ALUMNO DE EJEMPLO UNO')
    expect(ordenanteDe('BIZUM RECIBIDO · BIZUM')).toBeNull()
    expect(ordenanteDe('TRASPASO')).toBeNull()
    expect(ordenanteDe('DEVOLUCION AEAT IRPF 2025')).toBeNull()
    expect(claveRegla('TRANSFER INMEDIATA · AGENCIA DE MUESTRA SA', false)).toBe('AGENCIA DE MUESTRA SA')
    expect(claveRegla('TRANSFER INMEDIATA · AGENCIA DE MUESTRA SA', false)).not.toBe('TRANSFER INMEDIATA')
    expect(claveRegla('RECIBO TESORERIA GENERAL SEGURIDAD SOCIAL', true)).toBe('TESORERIA GENERAL SEGURIDAD SOCIAL')
    for (const c of ['TRANSFER INMEDIATA · AGENCIA DE MUESTRA SA', 'TRANSF. DE EDITORIAL DE EJEMPLO SL']) expect(c.toUpperCase()).toContain(ordenanteDe(c)!)
  })
})

describe('el resumen, el correo y las fechas', () => {
  it('resume por acción, en el orden de la maqueta, con su importe', () => {
    const r = resumir([
      { mov: mov('1', -1452, 'A'), accion: 'gasto' }, { mov: mov('2', -20000, 'B'), accion: 'personal' }, { mov: mov('3', -5240, 'C'), accion: 'personal' },
      { mov: mov('4', 41200, 'D'), accion: 'no_ingreso' }, { mov: mov('5', -4840, 'E'), accion: 'pedir' }, { mov: mov('6', -1815, 'F'), accion: 'pedir' }, { mov: mov('7', -14520, 'G'), accion: 'buscar' },
    ])
    expect(r.lineas.map((l) => [l.accion, l.cuantos, l.importe])).toEqual([['gasto', 1, 1452], ['personal', 2, 25240], ['no_ingreso', 1, 41200], ['pedir', 2, 6655], ['buscar', 1, 14520]])
    expect(r.total).toEqual({ cuantos: 7, importe: 89067 })
  })

  it('el correo, tal cual le llega: saludo con el nombre de pila, un cargo por línea y la firma del despacho', () => {
    const c = correoPedir({ razonSocial: 'TITULAR DE EJEMPLO, MARTA', cuenta: 'cuenta ··0000', despacho: 'Asesoría de Ejemplo', cargos: [
      { fecha: '2026-11-28', proveedor: 'TELEFONIA DE MUESTRA SA', importe: -1815 }, { fecha: '2026-10-20', proveedor: 'DOMINIOS EJEMPLO SL', importe: -1452 }] })
    expect(c.asunto).toBe('Nos faltan 2 facturas de tu banco')
    expect(c.cuerpo.split('\n')[0]).toBe('Hola, Marta:')
    expect(c.cuerpo).toContain('28/11/2026 · TELEFONIA DE MUESTRA SA · 18,15 €')
    expect(c.cuerpo.trim().endsWith('Asesoría de Ejemplo')).toBe(true)
    expect(saludo('EMPRESA DE EJEMPLO SL')).toBe('Hola:')
    expect(correoPedir({ razonSocial: null, cuenta: 'cuenta', despacho: 'D', cargos: [{ fecha: '2026-11-01', proveedor: 'X', importe: -100 }] }).asunto).toBe('Nos falta 1 factura de tu banco')
  })

  it('el proveedor sin la operación delante, el trimestre y sumar días', () => {
    expect(proveedorDelConcepto('ADEUDO DOMINIOS EJEMPLO SL · RENOV. ANUAL')).toBe('DOMINIOS EJEMPLO SL')
    expect(proveedorDelConcepto('TRANSF. A ASESORIA DE EJEMPLO SL')).toBe('ASESORIA DE EJEMPLO SL')
    expect(trimestre(2026, 4)).toEqual({ desde: '2026-10-01', hasta: '2026-12-31' })
    expect(trimestre(2026, 1)).toEqual({ desde: '2026-01-01', hasta: '2026-03-31' })
    expect(sumarDias('2026-12-13', 7)).toBe('2026-12-20')
    expect(sumarDias('2026-12-28', 7)).toBe('2027-01-04')
  })
})

describe('R2 · lo elegido en esta revisión se propone a los iguales', () => {
  const elegida = (id: string, concepto: string, accion: Parameters<typeof comoLoElegido>[1][number]['accion'], cargo = true, fecha = '2026-11-01', grupo: string | null = null) =>
    ({ id, concepto, fecha, cargo, accion, grupo })
  it('el mismo concepto, con su acción, su grupo y el porqué', () => {
    const s = comoLoElegido(mov('b', -1730, 'CAFETERIA EJEMPLO NORTE', '2026-11-20'), [elegida('a', 'CAFETERIA EJEMPLO NORTE', 'gasto', true, '2026-11-02', '21')])
    expect(s).toEqual({ accion: 'gasto', grupo: '21', porque: 'Como el del 02/11/2026 con el mismo concepto, que acabas de elegir («Aprobar como gasto»).' })
  })
  it('la elección más reciente manda; la propia fila no cuenta', () => {
    const ya = [elegida('a', 'CAFETERIA EJEMPLO NORTE', 'gasto', true, '2026-11-02'), elegida('c', 'CAFETERIA EJEMPLO NORTE', 'personal', true, '2026-11-09')]
    expect(comoLoElegido(mov('b', -500, 'CAFETERIA EJEMPLO NORTE'), ya)?.accion).toBe('personal')
    expect(comoLoElegido(mov('a', -500, 'CAFETERIA EJEMPLO NORTE'), [ya[0]])).toBeNull()
  })
  it('ni «Buscar la factura», ni otro signo, ni otro concepto', () => {
    expect(comoLoElegido(mov('b', -500, 'CAFETERIA EJEMPLO NORTE'), [elegida('a', 'CAFETERIA EJEMPLO NORTE', 'buscar')])).toBeNull()
    expect(comoLoElegido(mov('b', 500, 'CAFETERIA EJEMPLO NORTE'), [elegida('a', 'CAFETERIA EJEMPLO NORTE', 'personal')])).toBeNull()
    expect(comoLoElegido(mov('b', -500, 'LIBRERIA EJEMPLO SUR'), [elegida('a', 'CAFETERIA EJEMPLO NORTE', 'personal')])).toBeNull()
  })
})

describe('tanda 2 · agrupar, ordenar y buscar en «Sin casar»', () => {
  const ms = [mov('a', -2899, 'COMPRA TARJ TAXI EJEMPLO PENDING', '2026-11-01'), mov('b', -46640, 'RECIBO COWORKING EJEMPLO SL', '2026-11-02'),
    mov('c', -2099, 'COMPRA TARJ TAXI EJEMPLO PENDING', '2026-11-03'), mov('d', 1200, 'COMPRA TARJ TAXI EJEMPLO PENDING', '2026-11-04')]
  it('C1 · los del mismo concepto y signo, juntos; apagado, uno a uno', () => {
    expect(agruparIguales(ms, true).map((g) => g.movs.map((m) => m.id))).toEqual([['a', 'c'], ['b'], ['d']])
    expect(agruparIguales(ms, false).map((g) => g.movs.map((m) => m.id))).toEqual([['a'], ['b'], ['c'], ['d']])
    expect(sumaDe(agruparIguales(ms, true)[0])).toBe(-4998)
  })
  it('C3 · por importe, el grande primero; por concepto; sin orden, como llegan', () => {
    const g = agruparIguales(ms, true)
    expect(ordenarIguales(g, { campo: 'importe', sube: false }).map((x) => x.movs[0].id)).toEqual(['b', 'a', 'd'])
    expect(ordenarIguales(g, { campo: 'concepto', sube: true }).map((x) => x.movs[0].id)).toEqual(['a', 'd', 'b'])
    expect(ordenarIguales(g, { campo: 'fecha', sube: false }).map((x) => x.movs[0].id)).toEqual(['d', 'b', 'a'])
  })
  it('R6 · por concepto, sin acentos ni mayúsculas, o por importe con coma o punto', () => {
    expect(buscarMovimientos(ms, 'cówork').map((m) => m.id)).toEqual(['b'])
    expect(buscarMovimientos(ms, '20,99').map((m) => m.id)).toEqual(['c'])
    expect(buscarMovimientos(ms, '466.4').map((m) => m.id)).toEqual(['b'])
    expect(buscarMovimientos(ms, '').length).toBe(4)
  })
  it('R5 · el consumo evidente, «Es personal» con su porqué; lo demás, como antes', () => {
    expect(proponer(mov('k', -999, 'COMPRA TARJ KIKO MILANO'), sinNada)?.accion).toBe('personal')
    expect(proponer(mov('p', -4500, 'PELUQUERIA EJEMPLO CENTRO'), sinNada)?.porque).toContain('consumo')
    expect(proponer(mov('e', -5240, 'PAGO TARJ ESTACION SERVICIO EJEMPLO'), sinNada)).toBeNull()
  })
})
