import { describe, expect, it } from 'vitest'
import { centimosDe, desgloseCargo, cargosVivos } from '@/modules/conta/crm/clientes/ficha/modeloCargoExtra'
import { momentosDeCobro, type DatosConversacionCobro } from '@/modules/conta/crm/clientes/ficha/modeloConversacionCobro'
import { facturaDelRecibo } from '../../../../../supabase/functions/_shared/cobro/factura'

describe('C7b3 · importes del cargo extra', () => {
  it('lee euros con coma, punto y miles', () => {
    expect(centimosDe('50')).toBe(5000)
    expect(centimosDe('53,5')).toBe(5350)
    expect(centimosDe('1.234,56')).toBe(123456)
    expect(centimosDe('50.25')).toBe(5025)
    expect(centimosDe('1.234')).toBe(123400)
    expect(centimosDe(' 12 € ')).toBe(1200)
  })
  it('rechaza lo que no es un importe', () => {
    for (const t of ['', '0', '-5', 'abc', '1,234', '1,2,3']) expect(centimosDe(t)).toBeNull()
  })
  it('desglosa como la función SQL: base + IVA − retención', () => {
    expect(desgloseCargo(5000, 21, 15)).toEqual({ baseCent: 5000, ivaCent: 1050, retencionCent: 750, totalCent: 5300 })
    expect(desgloseCargo(2000, 10, 0).totalCent).toBe(2200)
  })
  it('solo los vivos, por mes', () => {
    const f = (id: string, mes: string, anuladoAt: string | null) => ({ id, mes, concepto: id, baseCent: 1, ivaPct: 21, retencionPct: 0, totalCent: 1, anuladoAt, esperaVisto: false, pausado: false })
    expect(cargosVivos([f('b', '2027-02', null), f('a', '2027-01', null), f('c', '2027-01', 'x')]).map((x) => x.id)).toEqual(['a', 'b'])
  })
})

describe('C7b3 · la factura de una nota con cargo extra', () => {
  it('facturaDelRecibo acepta la línea con desglose que mete el disparador', () => {
    const linea = (texto: string, base: number, ivaCent: number, retCent: number, extraId?: string) => ({
      texto, cuenta: 'x', servicioId: null, importeCent: base + ivaCent - retCent, asignacionId: extraId ? undefined : 'linea:1', trabajadores: null,
      fiscal: { ivaPct: 21, ivaCent, baseCent: base, retencionPct: retCent ? 15 : 0, retencionCent: retCent }, ...(extraId ? { extraId } : {}),
    })
    const lineas = [linea('Gestoría', 10600, 2226, 1590), linea('Trámite', 5000, 1050, 750, 'e1')]
    const total = lineas.reduce((t, l) => t + l.importeCent, 0)
    const f = facturaDelRecibo({ lineas, totalCent: total, parado: [] } as never, { preciosConIva: false, ivaPct: 21, retencionPct: 0 } as never)
    expect(f.lineas).toHaveLength(2)
    expect(f.baseCent).toBe(15600)
    expect(f.retencionCent).toBe(2340)
    expect(f.totalCent).toBe(total)
  })
})

describe('C7b3 · la conversación del cobro', () => {
  const d: DatosConversacionCobro = {
    notas: new Map([['r1', 'NC-2027-00012'], ['c1', 'NC-2027-00012']]), facturas: new Map([['i1', '1/2027/0003']]),
    eventos: [
      { id: 'e1', reciboId: 'r1', tipo: 'aviso_cargo', texto: 'Aviso de cargo enviado a x@ejemplo.invalid', cuando: '2026-12-29T09:04:00Z', quien: 'Lucía' },
      { id: 'e2', reciboId: 'r1', tipo: 'devuelto', texto: 'Devuelto por el banco: MD06', cuando: '2027-01-08T08:00:00Z', quien: null },
      { id: 'e3', reciboId: 'r1', tipo: 'cargo_extra', texto: 'Cargo extra', cuando: '2026-12-20T08:00:00Z', quien: 'Lucía' },
      { id: 'e4', reciboId: 'r1', tipo: 'cobrado', texto: 'no debe salir', cuando: '2027-01-09T08:00:00Z', quien: null },
    ],
    avisos: [{ id: 'a1', reciboId: 'c1', n: 1, para: 'x@ejemplo.invalid', asunto: 'Aviso 1', estado: 'enviado', creadoAt: '2027-01-09T09:00:00Z', quien: 'Lucía' },
             { id: 'a2', reciboId: 'c1', n: 2, para: null, asunto: null, estado: 'enviando', creadoAt: '2027-01-10T09:00:00Z', quien: null }],
    suspensiones: [], enviadas: [{ id: 'f1', invoiceId: 'i1', para: 'x@ejemplo.invalid', asunto: 'Factura', creadoAt: '2027-01-18T09:00:00Z', quien: null }],
  }
  it('pone correos y devoluciones en la conversación y deja fuera lo que ya está en la tarjeta', () => {
    const ms = momentosDeCobro(d)
    expect(ms.map((m) => m.titulo)).toEqual([
      'Correo enviado: aviso de cargo NC-2027-00012', 'Devuelto por el banco NC-2027-00012', 'Cargo extra añadido a la nota NC-2027-00012',
      'Correo enviado: aviso 1 de impagado NC-2027-00012', 'Correo enviado: factura 1/2027/0003',
    ])
    expect(ms.filter((m) => m.clase === 'conversacion')).toHaveLength(4)
    expect(ms.find((m) => m.titulo.startsWith('Cargo extra'))?.clase).toBe('cambio')
  })
})
