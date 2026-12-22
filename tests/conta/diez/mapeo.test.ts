// Núcleo puro del C04b · T3: asiento de Diez → Folvy, huella y comparación por
// día. Datos inventados con la FORMA medida en los runs 7–10 (Fecha AAAAMMDD,
// series 1/2/3/4/9, cuentas de 8 cifras, Contrapartida en casi todas las
// líneas, Tercero y Justificante vacíos).

import { describe, expect, it } from 'vitest'
import { compararDia, compararDiaPorCuentas, convertirAsiento, fechaIso, huellaDe, type AsientoFolvy } from '../../../supabase/functions/_shared/diezMapeo'
import type { Apunte } from '../../../supabase/functions/_shared/diezCliente'

const base = (o: Partial<Apunte> = {}): Apunte => ({
  Ejercicio: '2025', Serie: '2', Documento: 1043, TipoAsiento: 2, Fecha: 20250915, Descripcion: 'FRA. PRUEBA',
  Detalles: [
    { Linea: 1, Cuenta: '60000000', Debe: 100, Haber: 0, Contrapartida: '40000001' },
    { Linea: 2, Cuenta: '47200000', Debe: 10, Haber: 0, Contrapartida: '40000001' },
    { Linea: 3, Cuenta: '40000001', Debe: 0, Haber: 110, Contrapartida: '60000000' },
  ],
  ...o,
})
const ok = async (a: Apunte) => {
  const r = await convertirAsiento(a)
  if (!('ok' in r)) throw new Error(r.rechazo.motivo)
  return r.ok
}
const motivo = async (a: Apunte) => {
  const r = await convertirAsiento(a)
  return 'rechazo' in r ? r.rechazo.motivo : null
}

describe('convertirAsiento', () => {
  it('el caso normal: céntimos, fecha, posiciones y concepto', async () => {
    const a = await ok(base())
    expect(a).toMatchObject({ ejercicio: '2025', serie: 2, numero: 1043, fecha: '2025-09-15', concepto: 'FRA. PRUEBA', debe: 11000, haber: 11000 })
    expect(a.lineas.map((l) => [l.posicion, l.cuenta, l.debe, l.haber, l.contrapartida])).toEqual([
      [1, '60000000', 10000, 0, '40000001'], [2, '47200000', 1000, 0, '40000001'], [3, '40000001', 0, 11000, '60000000'],
    ])
    expect(a.huella).toMatch(/^[0-9a-f]{64}$/)
  })

  it('al céntimo, sin errores de coma flotante (0,1 + 0,2)', async () => {
    const a = await ok(base({ Detalles: [{ Cuenta: '62900000', Debe: 0.1 }, { Cuenta: '62900001', Debe: 0.2 }, { Cuenta: '57000000', Haber: 0.3 }] }))
    expect([a.debe, a.haber]).toEqual([30, 30])
  })

  it('descuadrado por un céntimo (redondeo de ERP10): entra tal cual, sin tocar importes', async () => {
    const a = await ok(base({ Detalles: [{ Cuenta: '62900000', Debe: 10.01 }, { Cuenta: '57000000', Haber: 10 }] }))
    expect([a.debe, a.haber]).toEqual([1001, 1000])
  })

  it('descuadrado por 0,10 € entra; por 0,11 € no se trae, y dice cuánto', async () => {
    const a = await ok(base({ Detalles: [{ Cuenta: '62900000', Debe: 10.1 }, { Cuenta: '57000000', Haber: 10 }] }))
    expect([a.debe, a.haber]).toEqual([1010, 1000])
    expect(await motivo(base({ Detalles: [{ Cuenta: '62900000', Debe: 10.11 }, { Cuenta: '57000000', Haber: 10 }] }))).toBe('descuadrado: debe 10.11 y haber 10.00')
  })

  it('lo que Folvy no admite se trae sin cambiar ningún saldo, y se cuenta', async () => {
    const a = await ok(base({ Detalles: [
      { Linea: 1, Cuenta: '62900000', Debe: 50, Haber: 0 },
      { Linea: 2, Cuenta: '62900001', Debe: 0, Haber: 0 }, // a cero
      { Linea: 3, Cuenta: '62900002', Debe: -5, Haber: 0 }, // negativo
      { Linea: 4, Cuenta: '57000000', Debe: 3, Haber: 48 }, // los dos lados
    ] }))
    expect(a.ajustes).toEqual({ lineasACero: 1, negativos: 1, partidas: 1 })
    const saldo = (c: string, x: AsientoFolvy) => x.lineas.filter((l) => l.cuenta === c).reduce((s, l) => s + l.debe - l.haber, 0)
    expect(saldo('62900000', a)).toBe(5000)
    expect(saldo('62900002', a)).toBe(-500)
    expect(saldo('57000000', a)).toBe(300 - 4800)
    expect(a.lineas.every((l) => (l.debe > 0) !== (l.haber > 0))).toBe(true)
    expect([a.debe, a.haber]).toEqual([5300, 5300])
  })

  it('cada línea pasada de lado dice en qué lado de Diez iba en negativo; las demás, nada', async () => {
    const a = await ok(base({ Detalles: [
      { Linea: 1, Cuenta: '62900000', Debe: 50, Haber: 0 },
      { Linea: 2, Cuenta: '70800000', Debe: 0, Haber: -10.25 }, // abono en negativo: pasa al debe
      { Linea: 3, Cuenta: '62900002', Debe: -5, Haber: 0 }, // pasa al haber
      { Linea: 4, Cuenta: '57000000', Debe: 0, Haber: 57.25 },
      { Linea: 5, Cuenta: '55100001', Debe: 2, Haber: -3 }, // 2 propios + 3 del negativo, al debe
      { Linea: 6, Cuenta: '55100002', Debe: -4, Haber: -1 }, // los dos negativos: dos líneas, cada una con su lado
    ] }))
    const m = a.lineas.map((l) => [l.cuenta, l.debe, l.haber, l.negativoEnDiez])
    expect(m).toEqual([
      ['62900000', 5000, 0, null],
      ['70800000', 1025, 0, 'haber'],
      ['62900002', 0, 500, 'debe'],
      ['57000000', 0, 5725, null],
      ['55100001', 500, 0, 'haber'],
      ['55100002', 100, 0, 'haber'],
      ['55100002', 0, 400, 'debe'],
    ])
    expect(a.ajustes.negativos).toBe(5)
    // Lo de Diez se rehace exacto con «movido»: debe − movido y haber − movido, línea a línea y por cuenta.
    expect(a.lineas.map((l) => [l.cuenta, l.debe - l.movido, l.haber - l.movido])).toEqual([
      ['62900000', 5000, 0], ['70800000', 0, -1025], ['62900002', -500, 0], ['57000000', 0, 5725],
      ['55100001', 200, -300], ['55100002', 0, -100], ['55100002', -400, 0],
    ])
    // La marca no entra en la huella: lo que se compara con Diez son cuenta, debe y haber.
    const sin = await ok(base({ Detalles: [{ Cuenta: '62900000', Debe: 10 }, { Cuenta: '57000000', Haber: 10 }] }))
    expect(sin.lineas.every((l) => l.negativoEnDiez === null)).toBe(true)
  })

  it('todo a cero en Diez no es un rechazo: queda fuera «sin importe en Diez»; una sola línea con importe, sí lo es', async () => {
    const cero = await convertirAsiento(base({ Detalles: [{ Cuenta: '57000000', Debe: 0, Haber: 0 }, { Cuenta: '55100000', Debe: 0, Haber: 0 }] }))
    expect(cero).toEqual({ sinImporte: { clave: '2025/2/1043', motivo: 'sin importe en Diez' } })
    const vacio = await convertirAsiento(base({ Detalles: [] }))
    expect('sinImporte' in vacio).toBe(true)
    const una = await convertirAsiento(base({ Detalles: [{ Cuenta: '57000000', Debe: 3, Haber: 0 }, { Cuenta: '55100000', Debe: 0, Haber: 0 }] }))
    expect(una).toEqual({ rechazo: { clave: '2025/2/1043', motivo: '1 línea con importe' } })
  })

  it.each([
    [{ Serie: '7' }, /serie 7/],
    [{ Serie: 'FOLVY' }, /serie FOLVY/],
    [{ Documento: undefined }, /sin número/],
    [{ Fecha: 20250231 }, /Fecha de Diez no válida: 20250231/],
    [{ Fecha: undefined }, /Fecha/],
    [{ Ejercicio: '25' }, /ejercicio/],
    [{ Detalles: [{ Cuenta: '62900000', Debe: 1 }] }, /1 línea con importe/],
    [{ Detalles: [{ Cuenta: '', Debe: 1 }, { Cuenta: '57000000', Haber: 1 }] }, /cuenta no válida/],
  ] as [Partial<Apunte>, RegExp][])('rechaza %j', async (o, re) => {
    expect(await motivo(base(o))).toMatch(re)
  })

  it('las líneas van en el orden de Diez (Linea), no en el de llegada', async () => {
    const a = await ok(base({ Detalles: [{ Linea: 2, Cuenta: '57000000', Haber: 1 }, { Linea: 1, Cuenta: '62900000', Debe: 1 }] }))
    expect(a.lineas.map((l) => l.cuenta)).toEqual(['62900000', '57000000'])
  })

  it('sin descripción: la de la primera línea que la tenga, y si no, una que diga de dónde viene', async () => {
    expect((await ok(base({ Descripcion: '  ', Detalles: [{ Cuenta: '62900000', Debe: 1 }, { Cuenta: '57000000', Haber: 1, Descripcion: 'PAGO' }] }))).concepto).toBe('PAGO')
    expect((await ok(base({ Descripcion: undefined, Detalles: [{ Cuenta: '62900000', Debe: 1 }, { Cuenta: '57000000', Haber: 1 }] }))).concepto).toBe('Asiento 2/1043 traído de Diez')
  })
})

describe('huella (idempotencia)', () => {
  it('la misma lectura dos veces da la misma huella; un céntimo o una cuenta la cambian; el texto no', async () => {
    const h = (await ok(base())).huella
    expect((await ok(base())).huella).toBe(h)
    expect((await ok(base({ Descripcion: 'OTRO TEXTO' }))).huella).toBe(h)
    const d = base().Detalles!
    expect((await ok(base({ Detalles: [{ ...d[0], Debe: 100.01 }, d[1], { ...d[2], Haber: 110.01 }] }))).huella).not.toBe(h)
    expect((await ok(base({ Detalles: [{ ...d[0], Cuenta: '60000001' }, d[1], d[2]] }))).huella).not.toBe(h)
    expect((await ok(base({ Fecha: 20250916 }))).huella).not.toBe(h)
  })
  it('es la misma función que usa quien compara', async () => {
    const a = await ok(base())
    expect(await huellaDe(a)).toBe(a.huella)
  })
})

describe('compararDia', () => {
  const r = (clave: string, huella = 'h', debe = 100) => ({ clave, huella, debe, haber: debe })
  it('igual', () => {
    const c = compararDia('2026-10-01', [r('2026/1/1'), r('2026/1/2')], [r('2026/1/2'), r('2026/1/1')])
    expect(c).toMatchObject({ estado: 'igual', diferencias: [], folvy: { n: 2, debe: 200 }, diez: { n: 2, debe: 200 } })
  })
  it('un día sin asientos en ninguno de los dos es igual', () => {
    expect(compararDia('2026-10-04', [], []).estado).toBe('igual')
  })
  it('distinto: cada diferencia con su clave', () => {
    const c = compararDia('2026-10-01', [r('2026/1/1'), r('2026/1/2', 'x', 150), r('2026/1/3')], [r('2026/1/1'), r('2026/1/2'), r('2026/1/4')])
    expect(c.estado).toBe('distinto')
    expect(c.diferencias).toEqual([
      { tipo: 'distinto', clave: '2026/1/2', folvy: { debe: 150, haber: 150 }, diez: { debe: 100, haber: 100 } },
      { tipo: 'solo_folvy', clave: '2026/1/3' },
      { tipo: 'solo_diez', clave: '2026/1/4' },
    ])
  })
  it('solo de un lado', () => {
    expect(compararDia('d', [r('a')], []).estado).toBe('solo_folvy')
    expect(compararDia('d', [], [r('a')]).estado).toBe('solo_diez')
  })
  it('una clave repetida es un error, no una comparación', () => {
    expect(() => compararDia('d', [r('a'), r('a')], [])).toThrow(/repetida/)
  })
})

describe('fechaIso', () => {
  it.each([[20240229, '2024-02-29'], ['20231001', '2023-10-01']])('%s', (x, y) => expect(fechaIso(x)).toBe(y))
  it.each([20230229, 2023101, 'abc', null])('%s no', (x) => expect(() => fechaIso(x)).toThrow())
})

describe('compararDiaPorCuentas (C04b R5): el total y cada cliente, sin contar como diferencia un cambio decidido', () => {
  // Un día de Glovo de una marca: Diez lo llevaba a 70000000 y 47700000; Folvy, desde octubre, a 70000002 y 47700010.
  const diezGlovo = [{ cuenta: '43000001', debe: 3340, haber: 0 }, { cuenta: '70000000', debe: 0, haber: 3036 }, { cuenta: '47700000', debe: 0, haber: 304 }]
  const folvyGlovo = [{ cuenta: '43000001', debe: 3340, haber: 0 }, { cuenta: '70000002', debe: 0, haber: 3036 }, { cuenta: '47700010', debe: 0, haber: 304 }]
  it('desde octubre, otra subcuenta con el mismo total es un cambio decidido, y se dice', () => {
    const c = compararDiaPorCuentas('2026-10-05', folvyGlovo, diezGlovo)
    expect(c.estado).toBe('igual')
    expect(c.diferencias).toEqual([])
    expect(c.cambiosDecididos.map((x) => [x.familia, x.soloFolvy, x.soloDiez])).toEqual([
      ['ventas', ['70000002'], ['70000000']], ['IVA repercutido', ['47700010'], ['47700000']]])
  })
  it('antes de octubre, lo mismo es diferencia cuenta a cuenta', () => {
    const c = compararDiaPorCuentas('2026-09-27', folvyGlovo, diezGlovo)
    expect(c.estado).toBe('distinto')
    expect(c.diferencias).toEqual([{ tipo: 'cuenta', cuenta: '47700000' }, { tipo: 'cuenta', cuenta: '47700010' }, { tipo: 'cuenta', cuenta: '70000000' }, { tipo: 'cuenta', cuenta: '70000002' }])
  })
  it('lo que cobra un cliente distinto sí es diferencia, aunque el día cuadre en total', () => {
    const f = [{ cuenta: '43000001', debe: 1000, haber: 0 }, { cuenta: '43000002', debe: 500, haber: 0 }, { cuenta: '70000002', debe: 0, haber: 1500 }]
    const d = [{ cuenta: '43000001', debe: 1500, haber: 0 }, { cuenta: '70000002', debe: 0, haber: 1500 }]
    const c = compararDiaPorCuentas('2026-10-05', f, d)
    expect(c.diferencias).toEqual([{ tipo: 'cliente', cuenta: '43000001' }, { tipo: 'cliente', cuenta: '43000002' }])
    expect(c.clientes).toEqual([{ cuenta: '43000001', folvy: 1000, diez: 1500 }, { cuenta: '43000002', folvy: 500, diez: 0 }])
  })
  // R10 (Julio, 14/10): Diez lleva Glovo en un asiento por marca; Folvy, en uno por plataforma, local y día,
  // con una línea por marca. Se suma por cuenta: no es diferencia.
  it('el Glovo de Diez (un asiento por marca) contra el asiento de Folvy (uno, con una línea por marca): igual', () => {
    const diezPorMarca = [
      { cuenta: '43000001', debe: 2200, haber: 0 }, { cuenta: '70000001', debe: 0, haber: 2000 }, { cuenta: '47700010', debe: 0, haber: 200 },
      { cuenta: '43000001', debe: 1100, haber: 0 }, { cuenta: '70000002', debe: 0, haber: 1000 }, { cuenta: '47700010', debe: 0, haber: 100 },
      // un reembolso de la marca 1, en su propio asiento de Diez: 430 al haber
      { cuenta: '70800001', debe: 500, haber: 0 }, { cuenta: '47700010', debe: 50, haber: 0 }, { cuenta: '43000001', debe: 0, haber: 550 }]
    const folvyUno = [
      { cuenta: '43000001', debe: 3300, haber: 0 }, { cuenta: '70000001', debe: 0, haber: 2000 }, { cuenta: '70000002', debe: 0, haber: 1000 },
      { cuenta: '47700010', debe: 0, haber: 300 }, { cuenta: '70800001', debe: 500, haber: 0 }, { cuenta: '47700010', debe: 50, haber: 0 }, { cuenta: '43000001', debe: 0, haber: 550 }]
    const c = compararDiaPorCuentas('2026-10-05', folvyUno, diezPorMarca)
    expect(c.estado).toBe('igual')
    expect(c.diferencias).toEqual([])
    expect(c.cambiosDecididos).toEqual([])
    expect(c.clientes).toEqual([{ cuenta: '43000001', folvy: 2750, diez: 2750 }])
    // Y con la 430 neta en una sola línea, también: el total es por saldo, no por línea.
    const folvyNeto = [{ cuenta: '43000001', debe: 2750, haber: 0 }, ...folvyUno.filter((x) => !x.cuenta.startsWith('430'))]
    expect(compararDiaPorCuentas('2026-10-05', folvyNeto, diezPorMarca).diferencias).toEqual([])
  })
  it('una familia que no cuadra en total es diferencia, y el total del día también', () => {
    const f = [{ cuenta: '43000002', debe: 1590, haber: 0 }, { cuenta: '70000002', debe: 0, haber: 1445 }, { cuenta: '47700010', debe: 0, haber: 145 }]
    const d = [{ cuenta: '43000002', debe: 1590, haber: 0 }, { cuenta: '70000002', debe: 0, haber: 1500 }, { cuenta: '47700000', debe: 0, haber: 90 }]
    const c = compararDiaPorCuentas('2026-10-05', f, d)
    expect(c.diferencias).toEqual([{ tipo: 'familia', familia: 'ventas' }, { tipo: 'familia', familia: 'IVA repercutido' }])
  })
})
