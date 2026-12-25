// tests/unit/modules/conta/f3b1/apuntar.test.ts
//
// F3b-1 · Lo decidido entra solo en lo que se emite (_shared/f3/apuntar.ts). La regla no se copia: apuntesGc y apunteBanco llaman a
// planMandar y planCobro tal cual, y aquí se comprueba con la misma vara a los dos lados (regla 31) que las líneas que salen son
// exactamente las del plan de siempre (concepto, serie, base, total, retención), y que los motivos van en palabras de oficina, sin
// «Cegid» donde Cegid ya no factura. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { planMandar, TABLA_AUTONOMA, TABLA_QBO, type CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'
import { planCobro, type CobroBanco } from '../../../../../supabase/functions/_shared/cegidBanco'
import { apunteBanco, apuntesGc, enPalabrasDeOficina } from '../../../../../supabase/functions/_shared/f3/apuntar'

const DIC = '2026-12'
const gc = (x: Partial<CobroParaMandar> & { gcId: string; importe: number }): CobroParaMandar => ({ estado: 'confirmed', fecha: '2026-12-03', concepto: 'GESTORIA MENSUAL',
  suscripcionId: 'SB1', descripcion: null, elegido: null, partyId: 'p1', nombre: 'Cliente Inventado', codigoCegid: 1275, ...x })

describe('F3b-1 · GoCardless: las líneas del plan de siempre', () => {
  // Importes de cuotas de verdad de QBO (36,30 / 48,40 / 60,50 / 121,00 / 24,20) y un recargo raro que no da base exacta.
  const cobros = [gc({ gcId: 'PM1', importe: 36.3 }), gc({ gcId: 'PM2', importe: 48.4, concepto: 'GESTION LABORAL TRABAJADOR UNO' }),
    gc({ gcId: 'PM3', importe: 60.5, concepto: 'VIGILANCIA DE NOTIFICACIONES' }), gc({ gcId: 'PM4', importe: 121, codigoCegid: 1276, partyId: 'p2' }),
    gc({ gcId: 'PM5', importe: 24.2, concepto: 'CONTASIMPLE SOFTWARE' }), gc({ gcId: 'PM6', importe: 10 })]

  it('cada cobro listo entra con la línea que da planMandar (misma base, total y concepto)', () => {
    const a = apuntesGc(DIC, cobros, TABLA_QBO, new Map(), new Map())
    const p = planMandar(DIC, cobros, new Set(), new Set(), TABLA_QBO)
    const delPlan = p.vueltas['1'].listos.flatMap((k) => k.lineas.map((l) => `${l.gcId}|${k.codigo}|${l.concepto.codigo}|${l.baseCent}|${l.totalCent}`)).sort()
    const apuntado = a.filter((x) => x.entra).flatMap((x) => x.lineas.map((l) => `${l.clave}|${x.cliente}|${l.concepto}|${l.baseCent}|${l.totalCent}`)).sort()
    expect(apuntado).toEqual(delPlan)
    expect(apuntado).toHaveLength(5)
  })
  it('Contasimple (serie 3) no se apunta: se factura desde GoCardless en su serie', () => {
    const a = apuntesGc(DIC, cobros, TABLA_QBO, new Map(), new Map())
    expect(a.find((x) => x.clave === 'PM5')).toBeUndefined()
  })
  it('SBE1 · 10,00 € no tiene base exacta: entra con su precio de 4 decimales, como Cegid (8,26 + 1,74)', () => {
    const x = apuntesGc(DIC, cobros, TABLA_QBO, new Map(), new Map()).find((y) => y.clave === 'PM6')!
    expect(x).toMatchObject({ entra: true, motivo: null, totalCent: 1000, lineas: [{ baseCent: 826, totalCent: 1000, cantidad: 1, precio: 8.2645 }] })
  })
  it('SBE1 · con retención (la autónoma), lo que no da base exacta sigue sin entrar', () => {
    const x = apuntesGc(DIC, [gc({ gcId: 'PM6', importe: 10.01 })], TABLA_AUTONOMA, new Map(), new Map())[0]
    expect(x.entra).toBe(false)
    expect(x.motivo).toContain('no da una base exacta')
  })
  it('una ficha sin número: el motivo de la numeración, sin «código de Cegid»', () => {
    const c = [gc({ gcId: 'PM7', importe: 36.3, codigoCegid: null, partyId: 'p9' })]
    const conMotivo = apuntesGc(DIC, c, TABLA_QBO, new Map(), new Map(), new Map([['p9', 'Puede ser el mismo cliente que 1204 de Cegid: revisa el NIF.']]))
    expect(conMotivo[0]).toMatchObject({ entra: false, motivo: 'Puede ser el mismo cliente que 1204 de Cegid: revisa el NIF.' })
    const sinMotivo = apuntesGc(DIC, c, TABLA_QBO, new Map(), new Map())
    expect(sinMotivo[0].motivo).toBe('La ficha aún no tiene número de cliente.')
  })
  it('lo no cobrado no entra; el concepto elegido lleva su «Texto en la factura»', () => {
    const c = [gc({ gcId: 'PM8', importe: 36.3, estado: 'pending_submission' }), gc({ gcId: 'PM9', importe: 36.3, concepto: null, suscripcionId: null, descripcion: 'TRAMITE SUELTO', elegido: '0039' })]
    const a = apuntesGc(DIC, c, TABLA_QBO, new Map(), new Map(), new Map(), new Map([['PM9', 'Trámite de la escritura']]))
    expect(a.find((x) => x.clave === 'PM8')).toMatchObject({ entra: false, motivo: 'GoCardless no lo ha cobrado: no se factura.' })
    expect(a.find((x) => x.clave === 'PM9')?.lineas[0]).toMatchObject({ concepto: '0039', texto: 'TRAMITE SUELTO', textoFactura: 'Trámite de la escritura', baseCent: 3000 })
  })
  it('con retención (la autónoma), la de planMandar: 63,60 € de asesoría → 60,00 + 12,60 − 9,00', () => {
    const c = [gc({ gcId: 'PMA', importe: 63.6 })]
    const a = apuntesGc(DIC, c, TABLA_AUTONOMA, new Map(), new Map())
    expect(a[0].lineas[0]).toMatchObject({ concepto: '00026', baseCent: 6000, totalCent: 6360, retencionCent: 900 })
  })
})

describe('F3b-1 · Banco y tarjeta: el plan de siempre', () => {
  const cobro = (x: Partial<CobroBanco>): CobroBanco => ({ clave: 'mov:00000000-0000-4000-8000-0000000000b1', tipo: 'banco', movementId: '00000000-0000-4000-8000-0000000000b1',
    fecha: '2026-12-10', importe: 121, via: 'transferencia', estado: 'casado', texto: 'TRANSF. INVENTADA', codigo: 1275, recibos: [], decision: null, ...x })
  const nada = () => false

  it('decidido «facturar»: entra con la línea de planCobro', () => {
    const c = cobro({ decision: { decision: 'facturar', concepto: '0039', cliente: 1275, texto: null, quien: null, at: null } })
    const a = apunteBanco(DIC, c, nada, TABLA_QBO)
    const p = planCobro(DIC, c, nada, new Set(), TABLA_QBO)
    expect(a).toMatchObject({ entra: true, cliente: 1275 })
    expect(a.lineas.map((l) => [l.clave, l.concepto, l.baseCent, l.totalCent])).toEqual(p.lineas.map((l) => [l.clave, l.concepto.codigo, l.baseCent, l.totalCent]))
  })
  it('paga recibos de un mes sin factura: entra solo, con su recargo', () => {
    const c = cobro({ importe: 48.4, recibos: [{ gcId: 'PMR1', importe: 36.3, fecha: '2026-11-03', texto: 'GESTORIA MENSUAL', elegido: null }] })
    const a = apunteBanco(DIC, c, nada, TABLA_QBO)
    expect(a.entra).toBe(true)
    expect(a.lineas.map((l) => [l.clave, l.concepto, l.totalCent, l.parte])).toEqual([['PMR1', '00001', 3630, 'recibo'], [`${c.clave}:recargo`, '0018', 1210, 'recargo']])
  })
  it('el recibo de un mes ya facturado no entra (paga una factura que ya existe)', () => {
    const c = cobro({ importe: 36.3, recibos: [{ gcId: 'PMR2', importe: 36.3, fecha: '2026-11-03', texto: 'GESTORIA MENSUAL', elegido: null }] })
    const a = apunteBanco(DIC, c, (cli, m) => cli === 1275 && m === '2026-11', TABLA_QBO)
    expect(a.entra).toBe(false)
    expect(a.motivo).toMatch(/Paga una factura que ya existe/)
  })
  it('sin decidir y sin recibos: falta decidir; sin número de cliente: dicho sin «Cegid»', () => {
    expect(apunteBanco(DIC, cobro({ estado: 'por_confirmar' }), nada, TABLA_QBO)).toMatchObject({ entra: false, motivo: 'Su cliente está por confirmar: decide qué es.' })
    const sin = apunteBanco(DIC, cobro({ codigo: null, recibos: [{ gcId: 'PMR3', importe: 121, fecha: '2026-12-03', texto: 'GESTORIA MENSUAL', elegido: null }] }), nada, TABLA_QBO, 'p5',
      new Map([['p5', 'Le falta el NIF en la ficha.']]))
    expect(sin).toMatchObject({ entra: false, motivo: 'Le falta el NIF en la ficha.' })
  })
})

describe('F3b-1 · Los motivos, en palabras de oficina', () => {
  it('lo que ya no es verdad desde diciembre deja de nombrar a Cegid', () => {
    expect(enPalabrasDeOficina('La ficha no tiene código de cliente en Cegid.')).toBe('La ficha aún no tiene número de cliente.')
    expect(enPalabrasDeOficina('Su ficha no tiene código de Cegid.')).toBe('La ficha aún no tiene número de cliente.')
    expect(enPalabrasDeOficina('La línea 2: el concepto 9X9 no es un código de Cegid.')).toBe('La línea 2: el concepto 9X9 no es un concepto de facturación.')
    // Lo que es literalmente Cegid se queda.
    expect(enPalabrasDeOficina('Ya facturado en Cegid (el CRM lo da por facturado): paga una factura que ya existe.')).toContain('Cegid')
  })
})
