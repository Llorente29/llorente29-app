// tests/unit/modules/conta/e9e/k14Solo.test.ts
//
// E9e · K14 corre solo (en el servidor) y cada recibo sabe qué movimiento podría pagarlo. Lo nuevo: el ordenante que el
// motor deja en cada entrada (sin cambiar qué casa), la pasada del servidor (pasadaCobrosServidor, que no tumba a quien la
// llama), la hora del cruce en la barra de «Recibos y cobros» y las propuestas de cada recibo. Todo inventado (T11).

import { describe, expect, it } from 'vitest'
import { casarExtracto, type ClienteBanco, type EntradaBanco } from '../../../../../supabase/functions/_shared/cobro/porBanco'
import { MOTOR_COBROS, aFilas, pasadaCobrosServidor } from '../../../../../supabase/functions/_shared/cobro/porBancoBd'
import { propuestasDe, textoLeido, type PropuestaBd } from '../../../../../src/modules/conta/facturacion/recibos/modelo'

const CLIENTES: ClienteBanco[] = [{ partyId: 'p1', nombre: 'ZARZAMORIX INVENTADA PRUEBAS SL', nif: null, nombresGc: [], ibans: [] }]
const ent = (id: string, fecha: string, euros: number, concepto: string): EntradaBanco => ({ id, fecha, importeCent: Math.round(euros * 100), concepto })

describe('E9e · el ordenante, sin cambiar qué casa', () => {
  const entradas = [
    ent('m1', '2026-12-05', 38.3, 'TRANSFER INMEDIATA, ZARZAMORIX INVENTADA PRUEBAS SL, ZARZAMORIX INVENTADA PRUEBAS SL, 000001020261205, Cuota'),
    ent('m2', '2026-12-06', 10, 'BIZUM, PAGADOR INVENTADO, Pago'),
    ent('m3', '2026-12-07', 120, 'WEB340941087 1911, Comercia Global Payments'),
    ent('m4', '2026-12-08', 15, 'INGRESO CAJERO, cuota'),
  ]
  const r = casarExtracto(entradas, CLIENTES, [{ gcId: 'PM1', partyId: 'p1', fecha: '2026-12-02', importeCent: 3630 }])

  it('cada entrada lleva quién paga según el concepto (o null)', () => {
    expect(r.map((x) => [x.entradaId, x.ordenante])).toEqual([['m1', 'ZARZAMORIX INVENTADA PRUEBAS SL'], ['m2', 'PAGADOR INVENTADO'], ['m3', null], ['m4', null]])
  })

  it('lo que casa y lo que paga, igual que antes', () => {
    expect(r[0]).toMatchObject({ estado: 'casado', partyId: 'p1', recibos: [{ gcId: 'PM1', importeCent: 3630 }], recargoCent: 200, cobroCent: 0 })
    expect(r[1]).toMatchObject({ estado: 'sin_cliente', partyId: null })
    expect(r[2]).toMatchObject({ estado: 'tarjeta' })
  })

  it('la fila que se guarda lleva el ordenante', () => {
    expect(aFilas(r).map((f) => f.ordenante)).toEqual(['ZARZAMORIX INVENTADA PRUEBAS SL', 'PAGADOR INVENTADO', null, null])
  })
})

describe('E9e · la pasada del servidor', () => {
  const datos = { aplica: true, entradas: [{ id: 'm1', fecha: '2026-12-06', importe: 10, concepto: 'BIZUM, PAGADOR INVENTADO, Pago' }], clientes: [], recibos: [], decisiones: [] }

  it('lee, casa y guarda con el mismo motor', async () => {
    const llamadas: { nombre: string; args: Record<string, unknown> }[] = []
    const rpc = async <T,>(nombre: string, args: Record<string, unknown>): Promise<T> => {
      if (nombre === 'conta_recargo_devuelto_cent') return 200 as T  // REC1 · el recargo de la empresa, aparte de lo que se comprueba
      llamadas.push({ nombre, args })
      return (nombre === 'conta_banco_cobros_datos' ? datos : { guardadas: 1, casados: 0, por_confirmar: 1, por_confirmar_importe: 10, recibos: 0 }) as T
    }
    const p = await pasadaCobrosServidor(rpc, 'emp')
    expect(p).toMatchObject({ empresa: 'emp', error: null, resumen: { guardadas: 1, porConfirmar: 1, porConfirmarCent: 1000 } })
    // DA1b · Y después, el cruce con las otras empresas de la cuenta (lo que paga aquí lo devuelto de otra).
    expect(llamadas.map((l) => l.nombre)).toEqual(['conta_banco_cobros_datos', 'conta_banco_cobros_reparto', 'conta_banco_cobros_guardar', 'conta_cruce_otra_empresa'])
    expect(llamadas[2].args.p_motor).toBe(MOTOR_COBROS)
    expect(llamadas[3].args).toEqual({ p_company: 'emp' })
  })

  it('DA1b · si el cruce con las otras empresas falla, la pasada de K14 sigue bien', async () => {
    const rpc = async <T,>(nombre: string): Promise<T> => {
      if (nombre === 'conta_cruce_otra_empresa') throw new Error('conta_cruce_otra_empresa: no existe')
      return (nombre === 'conta_banco_cobros_datos' ? datos : { guardadas: 1, casados: 0, por_confirmar: 1, por_confirmar_importe: 10, recibos: 0 }) as T
    }
    expect(await pasadaCobrosServidor(rpc, 'emp')).toMatchObject({ empresa: 'emp', error: null, resumen: { guardadas: 1 } })
  })

  it('una empresa sin GoCardless: resumen null, sin error', async () => {
    const rpc = async <T,>(): Promise<T> => ({ aplica: false }) as T
    expect(await pasadaCobrosServidor(rpc, 'emp')).toEqual({ empresa: 'emp', resumen: null, error: null })
  })

  it('si la base no deja, lo dice y no lanza (no tumba la lectura)', async () => {
    const rpc = async <T,>(nombre: string): Promise<T> => { throw new Error(`${nombre}: Esa empresa no está.`) }
    expect(await pasadaCobrosServidor(rpc, 'emp')).toEqual({ empresa: 'emp', resumen: null, error: 'conta_banco_cobros_datos: Esa empresa no está.' })
  })
})

describe('E9e · la barra de «Recibos y cobros»: la hora del cruce', () => {
  const HOY = '2026-12-10'
  const BANCOS = [{ nombre: 'Banco Inventado', hasta: '2026-12-08' }]

  it('junto a «banco hasta el …», del mismo estilo', () => {
    expect(textoLeido('2026-12-10T03:18:00Z', BANCOS, HOY, '2026-12-10T03:19:00Z')).toEqual({
      texto: 'GoCardless leído hoy a las 04:18 · banco Banco Inventado hasta el 08/12 · Banco cruzado hoy a las 04:19', bien: true })
    expect(textoLeido('2026-12-10T03:18:00Z', BANCOS, HOY, '2026-12-06T09:11:00Z').texto).toMatch(/· Banco cruzado el 06\/12 a las 10:11$/)
    expect(textoLeido('2026-12-10T03:18:00Z', BANCOS, HOY, '2026-12-09T22:30:00Z').texto).toMatch(/· Banco cruzado ayer a las 23:30$/)
  })

  it('sin pasada y con banco, se dice; sin banco, nada', () => {
    expect(textoLeido(null, BANCOS, HOY, null).texto).toBe('GoCardless aún no se ha leído · banco Banco Inventado hasta el 08/12 · Banco aún sin cruzar')
    expect(textoLeido(null, [], HOY, null).texto).toBe('GoCardless aún no se ha leído')
    // Sin el dato (una base de antes de la E9e), como antes.
    expect(textoLeido(null, BANCOS, HOY).texto).toBe('GoCardless aún no se ha leído · banco Banco Inventado hasta el 08/12')
  })
})

describe('E9e · las propuestas de un recibo', () => {
  it('tal cual vienen (las de su cliente primero); sin el dato, ninguna', () => {
    const p: PropuestaBd[] = [
      { movement_id: 'm1', fecha: '2026-12-05', cent: 3630, ordenante: 'PAGADOR UNO', via: 'transferencia', estado: 'por_confirmar', por: 'cliente', porque: 'Sumied cree que es de este cliente: …' },
      { movement_id: 'm2', fecha: '2026-12-06', cent: 3830, ordenante: null, via: 'bizum', estado: 'sin_cliente', por: 'importe', porque: 'Trae justo lo que debe: 38,30 €' },
    ]
    expect(propuestasDe({ propuestas: p })).toEqual(p)
    expect(propuestasDe({})).toEqual([])
  })
})
