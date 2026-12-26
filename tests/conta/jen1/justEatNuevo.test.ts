// tests/conta/jen1/justEatNuevo.test.ts
//
// JEN1 (26/12) · El formato nuevo del correo de Just Eat, por semanas. Los de finales de
// noviembre entraban «sin factura»: el lector buscaba «Recibirás de Just Eat» y «Nº Factura».
// La forma es la de los correos reales (leídos en solo lectura); todo lo demás, inventado (T11).

import { describe, expect, it } from 'vitest'
import { esLiquidacionJustEat, leerLiquidacionJustEat, NoEsLiquidacionJustEat, paraRegistrarJustEat } from '../../../supabase/functions/_shared/liquidacionJustEat'
import { trozos } from '../../../supabase/functions/_shared/liquidacionUber'

const LINEAS = ['---------- Forwarded message ---------', 'De: Just Eat Takeaway <noreplyes@justeat-int.com>', 'Date: lun, 23 nov 2026 a las 14:59', 'Subject: Just-eat invoice: 9000002',
  'Tu factura', '16/11/2026 - 22/11/2026', 'Tu resumen de actividad', 'Cliente', 'Restaurante Inventado · Calle Inventada, 4', 'ID de socio 00000',
  'Número de factura', '# OF-ES-26-0009000002', 'Ciclo de facturación 16/11/2026 al 22/11/2026', 'Fecha de factura 22/11/2026',
  'Total de pedidos', '50', '€ 1.200,00', '49 a domicilio', '1 para recoger', 'Desglose de pagos', 'Pedidos pagados online', '50 · € 1.200,00', 'Pedidos pagados offline', '0 · € 0,00',
  'Total de ventas online de este periodo', '€ 1.200,00', 'Factura OF-ES-26-0009000002', '€ -363,00', 'Tu saldo de cuenta *', '€ 837,00', '* este importe se abonará en la cuenta bancaria ••••0000',
  'Número de factura', '# OF-ES-26-0009000002', 'Ciclo de facturación 16/11/2026 al 22/11/2026', 'Total de la factura', '€ 363,00', 'Fecha de factura 22/11/2026',
  'De', 'Just-Eat Spain S.L.U.', 'Calle del Áncora 40', '28045, Madrid', 'N.º de IVA ESB00000002',
  'Facturar a', 'Restaurante Inventado', 'SOCIEDAD INVENTADA SL', 'Calle Inventada, 4', '28000 Madrid', 'N.º de IVA B00000001',
  'Tipo de cargo', 'Pedidos', 'Total (sin IVA)', '% de IVA', 'IVA', 'Total (con IVA)', 'Comisión (25% del valor total: €1.200,00)', '50', '€ 300,00', '21%', '€ 63,00', '€ 363,00',
  'Subtotal (sin IVA) € 300,00', 'IVA 21% € 63,00', 'Importe total facturado con IVA € 363,00',
  'Resumen de pedidos', 'Fecha de factura', '22/11/2026', 'Total pagado online € 1.200,00', 'Importe de pedidos total € 1.200,00']
const html = (ls: readonly string[]) => `<table>${ls.map((l) => `<tr><td>${l.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</td></tr>`).join('')}</table>`
const correo = (ls: readonly string[] = LINEAS) => ({ from: 'reenvio@prueba.test', subject: 'Fwd: Just-eat invoice: 9000002', html: html(ls) })
const con = (de: string, a: string) => LINEAS.map((l) => (l === de ? a : l))

describe('JEN1 · Just Eat, formato nuevo', () => {
  it('se reconoce y se lee entero', () => {
    expect(esLiquidacionJustEat(correo(), trozos(correo()))).toBe(true)
    expect(leerLiquidacionJustEat(correo())).toEqual({
      restaurante: 'Restaurante Inventado', calle: 'Calle Inventada 4', desde: '2026-11-16', hasta: '2026-11-22', pagoEl: null, pedidos: 50, ventas: 1200, neto: 837,
      factura: { numero: 'OF-ES-26-0009000002', base: 300, iva: 63, total: 363 }, fechaFactura: '2026-11-22', numeroAsunto: '9000002', nifJustEat: 'B00000002', otros: 0, avisos: [],
    })
  })

  it('lo que va a la base: la misma tienda que con el formato de antes', () => {
    expect(paraRegistrarJustEat(leerLiquidacionJustEat(correo()), { emailId: 'x' })).toMatchObject({
      proveedor: 'justeat', tienda: 'Restaurante Inventado (Calle Inventada 4)', referencia: 'OF-ES-26-0009000002', referencia_asunto: '9000002', comision: 363, neto: 837, pago_el: null })
  })

  it('un abono y un saldo en contra: con su signo', () => {
    const l = leerLiquidacionJustEat(correo(con('€ 837,00', '€ -12,10').map((x) => x
      .replace('Subtotal (sin IVA) € 300,00', 'Subtotal (sin IVA) € -10,00').replace('IVA 21% € 63,00', 'IVA 21% € -2,10').replace('con IVA € 363,00', 'con IVA -€ 12,10'))))
    expect(l.neto).toBe(-12.1)
    expect(l.factura).toMatchObject({ base: -10, iva: -2.1, total: -12.1 })
  })

  it('una factura que no suma se lee y se avisa; si le falta un importe, no se inventa', () => {
    expect(leerLiquidacionJustEat(correo(con('IVA 21% € 63,00', 'IVA 21% € 60,00'))).avisos).toHaveLength(1)
    expect(() => leerLiquidacionJustEat(correo(con('Subtotal (sin IVA) € 300,00', 'Subtotal')))).toThrow(NoEsLiquidacionJustEat)
  })
})
