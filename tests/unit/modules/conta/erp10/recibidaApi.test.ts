// tests/unit/modules/conta/erp10/recibidaApi.test.ts
// SYN2b · De la recibida de Sumied al cuerpo de ERP10 (medido el 18/12 en la empresa de la autónoma y en la 99999), su TipoFactura
// y el envío de una (no sale dos veces; con su número del libro ocupado, el siguiente).
import { describe, expect, it } from 'vitest'
import { cuerpoRecibida, diferenciasDoc, mandarRecibida, numeroFacturaErp10, porQueNoVaRecibida, totalRecibida, type RecibidaLibro } from '../../../../../supabase/functions/_shared/erp10RecibidaApi'
import { numeroCorto } from '../../../../../supabase/functions/_shared/erp10Estimacion'
import { esAutoliquidada, ivaAlGasto, noSuma, paisDelNif, recibidasPorSalir, signoDe, tipoDe } from '../../../../../supabase/functions/_shared/erp10RecibidasLeer'

const r: RecibidaLibro = {
  id: 'r1', numeroLibro: 78, fecha: '2026-11-20', proveedor: { nombre: 'PROVEEDOR INVENTADO SL', nif: 'B00000000' }, numeroFactura: 'F-0001',
  grupo: '15', concepto: 'Luz', tramos: [{ pct: 21, base: 10049, cuota: 2110 }], retencion: null, tipo: 1,
}
const intra: RecibidaLibro = { ...r, id: 'r2', numeroLibro: 76, proveedor: { nombre: 'PROVEEDOR UE INVENTADO', nif: 'FR00000000000' }, numeroFactura: 'UE-1', grupo: '03', tramos: [{ pct: 21, base: 11581, cuota: 2432 }], tipo: 5, pais: 'FR' }
const sinIva: RecibidaLibro = { ...r, id: 'r3', numeroLibro: 81, numeroFactura: 'S-1', grupo: '03', tramos: [{ pct: 0, base: 5500, cuota: 0 }] }

describe('cuerpoRecibida, como guarda ERP10 las suyas', () => {
  it('la normal: Total = base + cuota, TipoFactura 1, la fecha en las tres', () => {
    expect(cuerpoRecibida(r, { empresa: 1, actividad: 2, numero: 78 })).toMatchObject({
      Ejercicio: 2026, Empresa: 1, Actividad: 2, Numero: 78, Fecha: 20261120, FechaExpedicion: 20261120, FechaIntroduccionFactura: 20261120,
      CifProveedor: 'B00000000', NumeroFactura: 'F-0001', GrupoGastos: '15', ImporteGasto1: 100.49,
      Base1: 100.49, Iva1: 21, Cuota1: 21.1, TotalBases: 100.49, TotalCuota: 21.1, Total: 121.59, TipoFactura: 1, Clave340: 1, IncluirEn347: false,
    })
  })
  it('la intracomunitaria: la cuota autoliquidada en Cuota1, pero el Total es solo la base', () => {
    const c = cuerpoRecibida(intra, { empresa: 1, actividad: 2, numero: 76 })
    expect(c).toMatchObject({ Base1: 115.81, Iva1: 21, Cuota1: 24.32, TotalCuota: 24.32, Total: 115.81, TipoFactura: 5, Pais: 'FR' })
    expect(totalRecibida(intra)).toBe(11581)
  })
  it('la de sin I.V.A.: solo la base, sin Iva1 ni Cuota1', () => {
    const c = cuerpoRecibida(sinIva, { empresa: 1, actividad: 2, numero: 81 })
    expect(c).toMatchObject({ Base1: 55, Total: 55, TotalCuota: 0, TipoFactura: 1 })
    expect(c).not.toHaveProperty('Iva1')
  })
  it('copia de ERP10 el código y el país del proveedor', () => {
    expect(cuerpoRecibida(intra, { empresa: 1, actividad: 2, numero: 76, deErp10: { codigoProveedor: 179, pais: 'Fr' } })).toMatchObject({ CodigoProveedor: 179, Pais: 'Fr' })
  })
  it('no va sin número de factura, sin N.I.F., sin grupo, ni una autoliquidada sin cuota', () => {
    expect(porQueNoVaRecibida(r)).toBeNull()
    expect(porQueNoVaRecibida({ ...r, numeroFactura: ' ' })).not.toBeNull()
    expect(porQueNoVaRecibida({ ...r, proveedor: { nombre: 'X', nif: '' } })).not.toBeNull()
    expect(porQueNoVaRecibida({ ...r, grupo: '' })).not.toBeNull()
    expect(porQueNoVaRecibida({ ...intra, tramos: [{ pct: 0, base: 100, cuota: 0 }] })).not.toBeNull()
  })
  it('las diferencias, por campo', () => {
    const c = cuerpoRecibida(r, { empresa: 1, actividad: 2, numero: 78 })
    expect(diferenciasDoc(c, { ...c, GrupoGastos: '15 ' })).toEqual([])
    expect(diferenciasDoc(c, { ...c, Total: 121.58, TipoFactura: 0 })).toEqual(['Total', 'TipoFactura'])
  })
})

describe('el TipoFactura, como el 303 de estimación', () => {
  it('autoliquidada: total = base − retención, con cuota', () => {
    expect(esAutoliquidada({ tax_base_total: 115.81, tax_total: 24.32, grand_total: 115.81 })).toBe(true)
    expect(esAutoliquidada({ tax_base_total: 100.49, tax_total: 21.1, grand_total: 121.59 })).toBe(false)
    expect(esAutoliquidada({ tax_base_total: 55, tax_total: 0, grand_total: 55 })).toBe(false)
  })
  it('el del proveedor en ERP10 manda; sin él, por el país', () => {
    expect(tipoDe(false, 'FR1', 5)).toBe(1)
    expect(tipoDe(true, 'IE00000000', 7)).toBe(7)
    expect(tipoDe(true, 'FR00000000000', null)).toBe(5)
    expect(tipoDe(true, 'US123', null)).toBe(7)
    expect(paisDelNif('B39540760')).toBe('ES')
    expect(paisDelNif('de245838579')).toBe('DE')
  })
})

type Fila = Record<string, unknown>
function erp10Falso(filas: Fila[]) {
  const altas: Fila[] = []
  return {
    altas,
    async recibidasEstimacion(o: { numeroFactura?: string; nif?: string; numero?: number }) {
      return filas.filter((f) => (!o.numeroFactura || f.NumeroFactura === o.numeroFactura) && (!o.nif || f.CifProveedor === o.nif) && (!o.numero || f.Numero === o.numero))
    },
    async altaRecibidaEstimacion(c: Fila) { altas.push(c); filas.push({ ...c }); return c },
    async subirPdfRecibidaEstimacion() { return { status: 200, motivo: null } },
  }
}

describe('mandarRecibida', () => {
  it('la escribe con su número del libro, la lee de vuelta y copia el proveedor de ERP10', async () => {
    const e = erp10Falso([{ Numero: 62, NumeroFactura: 'UE-0', CifProveedor: 'FR00000000000', CodigoProveedor: 179, Pais: 'FR' }])
    const m = await mandarRecibida(e, intra, { actividad: 2, empresa: 1, pdf: async () => null })
    expect(m.r).toMatchObject({ estado: 'escrita', numeroErp10: 76 })
    expect(e.altas[0]).toMatchObject({ Numero: 76, CodigoProveedor: 179, Pais: 'FR' })
  })
  it('si ya está (mismo número de factura y N.I.F.), no escribe otra', async () => {
    const e = erp10Falso([{ Numero: 90, NumeroFactura: 'F-0001', CifProveedor: 'B00000000' }])
    const m = await mandarRecibida(e, r, { actividad: 2, empresa: 1, pdf: async () => null })
    expect(m.r).toMatchObject({ estado: 'ya_estaba', numeroErp10: 90 })
    expect(e.altas).toHaveLength(0)
  })
  it('el mismo número de factura de OTRO proveedor no la frena', async () => {
    const e = erp10Falso([{ Numero: 10, NumeroFactura: 'F-0001', CifProveedor: 'B11111111' }])
    expect((await mandarRecibida(e, r, { actividad: 2, empresa: 1, pdf: async () => null })).r.estado).toBe('escrita')
  })
  it('si su número del libro ya es de otra en ERP10, va con el siguiente libre', async () => {
    const e = erp10Falso([{ Numero: 78, NumeroFactura: 'OTRA', CifProveedor: 'B22222222' }])
    const o = { actividad: 2, empresa: 1, pdf: async () => null }
    expect((await mandarRecibida(e, r, o)).r).toMatchObject({ estado: 'escrita', numeroErp10: 79 })
    expect(e.altas).toEqual([expect.objectContaining({ Numero: 79 })])
    // Si se cortó ahí, el intento siguiente la reconoce y no escribe otra.
    expect((await mandarRecibida(e, r, { ...o, propia: true })).r).toEqual(expect.objectContaining({ estado: 'ya_estaba', numeroErp10: 79, cortada: true }))
    expect(e.altas).toHaveLength(1)
  })
})

describe('un n.º de factura de más de 20 letras (ERP10 admite 20)', () => {
  const largo: RecibidaLibro = { ...r, id: 'r4', numeroLibro: 80, numeroFactura: 'ES2026-B000000000064711874' }
  it('van las 20 últimas, sin el guion con que empiecen; las cortas, enteras', () => {
    expect(numeroFacturaErp10('ES2026-B000000000064711874')).toBe('B000000000064711874')
    expect(numeroFacturaErp10('ES2026-B000000000064711874').length).toBeLessThanOrEqual(20)
    expect(numeroFacturaErp10('ABCDEFGHIJ0123456789')).toBe('ABCDEFGHIJ0123456789')
    expect(numeroFacturaErp10(' F-0001 ')).toBe('F-0001')
    expect(numeroFacturaErp10('X1234567890123456789012')).toBe('34567890123456789012')
  })
  it('ya no la para: sale con el n.º corto y se busca por ese mismo (no sale dos veces)', async () => {
    expect(porQueNoVaRecibida(largo)).toBeNull()
    expect(porQueNoVaRecibida({ ...largo, numeroFactura: '-'.repeat(25) })).not.toBeNull()
    const e = erp10Falso([])
    const m = await mandarRecibida(e, largo, { actividad: 2, empresa: 1, pdf: async () => null })
    expect(m.r.estado).toBe('escrita')
    expect(e.altas[0]).toMatchObject({ Numero: 80, NumeroFactura: 'B000000000064711874' })
    const otra = await mandarRecibida(e, { ...largo, numeroLibro: 83 }, { actividad: 2, empresa: 1, pdf: async () => null })
    expect(otra.r).toMatchObject({ estado: 'ya_estaba', numeroErp10: 80 })
    expect(e.altas).toHaveLength(1)
  })
})

describe('RET2b · TipoRetencion de la recibida', () => {
  const base = { id: 'x', numeroLibro: 1, fecha: '2026-03-01', proveedor: { nombre: 'P', nif: 'B00000001' }, numeroFactura: 'A1', grupo: '15', concepto: 'c', tramos: [{ pct: 21, base: 10000, cuota: 2100 }], tipo: 1 as const }
  it('15 % → 1 y 1 % → 5 (tabla medida)', () => {
    expect(cuerpoRecibida({ ...base, retencion: { base: 10000, pct: 15, cuota: 1500 } }, { empresa: 1, actividad: 1, numero: 1 }).TipoRetencion).toBe(1)
    expect(cuerpoRecibida({ ...base, retencion: { base: 10000, pct: 1, cuota: 100 } }, { empresa: 1, actividad: 1, numero: 1 }).TipoRetencion).toBe(5)
  })
  it('RET3 · el alquiler al 19 % sale con el tipo 2; un 19 % de otro grupo o un 24 % no salen', () => {
    const r19 = { base: 10000, pct: 19, cuota: 1900 }
    expect(porQueNoVaRecibida({ ...base, grupo: '12', retencion: r19 })).toBeNull()
    expect(cuerpoRecibida({ ...base, grupo: '12', retencion: r19 }, { empresa: 1, actividad: 1, numero: 1 })).toMatchObject({ TipoRetencion: 2, PorcentajeRetencion: 19, Total: 102 })
    expect(porQueNoVaRecibida({ ...base, retencion: r19 })).toContain('del 19 % que aún no está medida')
    expect(porQueNoVaRecibida({ ...base, retencion: { base: 10000, pct: 24, cuota: 2400 } })).toContain('no está medida')
    expect(cuerpoRecibida({ ...base, retencion: { base: 10000, pct: 7, cuota: 700 } }, { empresa: 1, actividad: 1, numero: 1 }).TipoRetencion).toBe(1)
  })
  it('RET3 · con retención solo en parte de la base: BaseRetencion es esa parte, y lo demás va igual', () => {
    const c = cuerpoRecibida({ ...base, tramos: [{ pct: 21, base: 9000, cuota: 1890 }], retencion: { base: 7000, pct: 15, cuota: 1050 } }, { empresa: 1, actividad: 1, numero: 1 })
    expect(c).toMatchObject({ Base1: 90, Cuota1: 18.9, ImporteGasto1: 90, TotalBases: 90, BaseRetencion: 70, PorcentajeRetencion: 15, CuotaRetencion: 10.5, TipoRetencion: 1, Total: 98.4 })
    expect(diferenciasDoc(c, { ...c })).toEqual([])
    expect(diferenciasDoc(c, { ...c, TipoRetencion: 2 })).toEqual(['TipoRetencion'])
  })
  it('RET3 · con un importe pequeño, el % que sale del redondeo no: va el de la ley', () => {
    const c = cuerpoRecibida({ ...base, tramos: [{ pct: 21, base: 1290, cuota: 271 }], retencion: { base: 1290, pct: 6.98, cuota: 90 } }, { empresa: 1, actividad: 1, numero: 1 })
    expect(c).toMatchObject({ PorcentajeRetencion: 7, CuotaRetencion: 0.9, TipoRetencion: 1 })
  })
})

describe('RET2b · tolerancia del %', () => {
  it('14,99 % cuenta como 15 %', async () => {
    const { tipoRetencionErp10 } = await import('../../../../../supabase/functions/_shared/erp10RecibidaApi')
    expect(tipoRetencionErp10(14.99, '14')).toBe(1)
    expect(tipoRetencionErp10(19, '14')).toBeNull()
  })
})

describe('ESP7 · el abono de un proveedor, en negativo como los de ERP10 (nº 45 y 62 de la autónoma)', () => {
  it('leído del PDF ya viene en negativo y no se le da la vuelta; traído de ERP10 viene en positivo, y sí', () => {
    expect(signoDe({ doc_kind: 'credit_note', grand_total: -17.51 })).toEqual({ signo: 1, menos: -1 })
    expect(signoDe({ doc_kind: 'credit_note', grand_total: 17.51 })).toEqual({ signo: -1, menos: -1 })
    expect(signoDe({ doc_kind: 'credit_note', grand_total: 0, tax_base_total: -5 })).toEqual({ signo: 1, menos: -1 })
    expect(signoDe({ doc_kind: 'invoice', grand_total: 121 })).toEqual({ signo: 1, menos: 1 })
  })
  it('todo en negativo, también el intracomunitario (Total = la base)', () => {
    expect(cuerpoRecibida({ ...intra, tramos: [{ pct: 21, base: -1751, cuota: -368 }] }, { empresa: 1, actividad: 2, numero: 83 })).toMatchObject({
      Base1: -17.51, Iva1: 21, Cuota1: -3.68, ImporteGasto1: -17.51, TotalBases: -17.51, TotalCuota: -3.68, Total: -17.51, TipoFactura: 5, Clave340: 1,
    })
  })
})

describe('ESP7 · lo que ya está en ERP10 escrito a mano', () => {
  const o = { actividad: 2, empresa: 1, pdf: async () => null }
  const deErp10 = { Ejercicio: 2026, Actividad: 2, Numero: 90, NumeroFactura: '0001', CifProveedor: 'B00000000', NombreProveedor: 'PROVEEDOR INVENTADO', Fecha: '2026-11-20T00:00:00', Total: 121.59 }
  it('con su número y otro total: ni se escribe otra ni se une a esa (un abono con el número de su factura), y se dice', async () => {
    const e = erp10Falso([{ ...deErp10, NumeroFactura: 'F-0001', Total: 100 }])
    const m = await mandarRecibida(e, r, o)
    expect(m).toMatchObject({ entro: false, decidido: true, r: { estado: 'no_pudo' } })
    expect(m.r.motivo).toContain('(nº 90) y otro total: 100,00 € allí y 121,59 € en Sumied')
    expect(e.altas).toHaveLength(0)
  })
  it('con su número, pero ya de otra factura de Sumied: no se une a la de otra', async () => {
    const e = erp10Falso([{ ...deErp10, NumeroFactura: 'F-0001' }])
    const m = await mandarRecibida(e, r, { ...o, conocidas: new Set(['2026/2/90']) })
    expect(m).toMatchObject({ entro: false, decidido: true })
    expect(m.r.motivo).toContain('ya es de otra factura de Sumied')
    expect(e.altas).toHaveLength(0)
  })
  it('la que Sumied escribió y se cortó se compara entera, no solo el total', async () => {
    const e = erp10Falso([])
    await mandarRecibida(e, r, o)
    expect((await mandarRecibida(e, r, { ...o, propia: true })).r.estado).toBe('ya_estaba')
    const mal = erp10Falso([{ ...e.altas[0], Cuota1: 0 }])
    expect(await mandarRecibida(mal, r, { ...o, propia: true })).toMatchObject({ entro: true, r: { estado: 'no_cuadra', motivo: 'ERP10 guarda distinto: Cuota1' } })
  })
  it('con otro número (abreviado), el mismo día y el mismo total: no se escribe y se dice cuál', async () => {
    const e = erp10Falso([{ ...deErp10 }])
    const m = await mandarRecibida(e, r, { ...o, conocidas: new Set() })
    expect(m).toMatchObject({ entro: false, decidido: true, r: { estado: 'no_pudo' } })
    expect(m.r.motivo).toContain('nº 90, «0001»')
    expect(e.altas).toHaveLength(0)
  })
  it('sin N.I.F. en ERP10, por el nombre; de otro proveedor, el mismo día y el mismo importe: tampoco se escribe', async () => {
    const e = erp10Falso([{ ...deErp10, CifProveedor: '' }])
    expect((await mandarRecibida(e, r, { ...o, conocidas: new Set() })).entro).toBe(false)
    const otro = erp10Falso([{ ...deErp10, CifProveedor: 'B11111111' }])
    expect((await mandarRecibida(otro, r, { ...o, conocidas: new Set() })).entro).toBe(false)
    const otroDia = erp10Falso([{ ...deErp10, CifProveedor: 'B11111111', Fecha: '2026-11-21T00:00:00' }])
    expect((await mandarRecibida(otroDia, r, { ...o, conocidas: new Set() })).r.estado).toBe('escrita')
  })
  it('SUB1 · del mismo proveedor: con el número abreviado o con el mismo importe en un mes, no se escribe; la cuota del mes pasado ya conocida no la frena', async () => {
    const con = async (mas: Record<string, unknown>, conocidas = new Set<string>()) => { const e = erp10Falso([{ ...deErp10, NumeroFactura: 'X-77', Fecha: '2026-10-25T00:00:00', ...mas }]); const m = await mandarRecibida(e, r, { ...o, conocidas }); return m.entro ? 'escrita' : `${m.decidido} ${e.altas.length}` }
    expect(await con({})).toBe('true 0')                                             // 26 días antes, el mismo importe
    expect(await con({ Total: -121.59 })).toBe('true 0')                             // con el signo cambiado
    expect(await con({ NumeroFactura: '001', Total: 90 })).toBe('true 0')            // el número abreviado, otro importe
    expect(await con({}, new Set(['2026/2/90']))).toBe('escrita')                    // ya es de otra factura de Sumied
    expect(await con({ Fecha: '2026-09-20T00:00:00' })).toBe('escrita')              // de hace dos meses
    expect(await con({ Total: 90 })).toBe('escrita')
    expect([numeroCorto('4229', 'AP26014229'), numeroCorto('INV-0442', '0442'), numeroCorto('29', 'AP26014229'), numeroCorto('0442', '0442'), numeroCorto('', 'A1')]).toEqual([true, true, false, false, false])
  })
  it('si esa ya es de otra factura de Sumied (dos iguales el mismo día), sale', async () => {
    const e = erp10Falso([{ ...deErp10 }])
    expect((await mandarRecibida(e, r, { ...o, conocidas: new Set(['2026/2/90']) })).r.estado).toBe('escrita')
  })
  it('un PDF que no se puede leer no se calla', async () => {
    const m = await mandarRecibida(erp10Falso([]), r, { ...o, pdf: async () => { throw new Error('no está') } })
    expect(m.r).toMatchObject({ estado: 'escrita', pdf: 'fallo', motivo: 'No se ha podido leer su PDF: no está' })
  })
})

describe('ESP7 · lo que se manda suma lo que dice la factura', () => {
  const base = { tramos: [{ pct: 21, base: 10000, cuota: 2100 }], retencion: null, tipo: 1 as const }
  it('al céntimo, también un abono guardado en positivo y una autoliquidada', () => {
    expect(noSuma(base, { grand_total: 121 }, [{ surcharge_amount: 0 }])).toBeNull()
    expect(noSuma({ ...base, tramos: [{ pct: 21, base: -10000, cuota: -2100 }] }, { grand_total: 121 }, [{}])).toBeNull()
    expect(noSuma({ ...base, tipo: 5 }, { grand_total: 100 }, [{ surcharge_amount: null }])).toBeNull()
    expect(noSuma({ ...base, retencion: { base: 10000, pct: 15, cuota: 1500 } }, { grand_total: 106 }, [{}])).toBeNull()
  })
  it('con recargo, o si falta un tramo, no sale y se dice', () => {
    expect(noSuma(base, { grand_total: 126.2 }, [{ surcharge_amount: 5.2 }])).toMatch(/recargo de equivalencia/)
    expect(noSuma(base, { grand_total: 1210 }, [{}])).toContain('suman 121,00 € y la factura dice 1.210,00 €')
  })
})

describe('REV2 · el I.V.A. que va al gasto no sale como si se dedujera', () => {
  const fila = (id: string, mas: Record<string, unknown> = {}) => ({
    id, supplier_id: 'p1', invoice_number: `F-${id}`, invoice_date: '2026-12-10', doc_kind: 'invoice', issuer_tax_id: 'B00000000', tax_base_total: 50, tax_total: 10.5, grand_total: 60.5, status: 'aprobada', ...mas,
  })
  /** Una base de mentira: cada tabla devuelve sus filas, filtre lo que filtre. */
  const base = (tablas: Record<string, unknown[]>) => ({
    from: (t: string) => { const q: Record<string, unknown> = {}; for (const m of ['select', 'eq', 'in', 'gte', 'lte', 'order']) q[m] = () => q; q.range = async () => ({ data: tablas[t] ?? [], error: null }); return q },
  })
  const leidas = (facturas: ReturnType<typeof fila>[], llave: unknown[] = [], signo = 1) => recibidasPorSalir(base({
    supplier_invoice: facturas, supplier: [{ id: 'p1', name: 'PROVEEDOR INVENTADO SL', tax_id: 'B00000000' }], conta_erp10_traida_libros_cuenta: llave,
    conta_estimacion_grupo: facturas.map((f, i) => ({ id: `g${f.id}`, documento_id: f.id, grupo: '15', numero: i + 1, actividad_id: null })),
    supplier_invoice_tax: facturas.map((f) => ({ id: `t${f.id}`, supplier_invoice_id: f.id, vat_pct: 21, base: signo * 50, vat_amount: signo * 10.5, surcharge_amount: 0 })),
  }), 'c', 'e', '2026-12-01')
  const ticket = { vat_non_deductible: true, vat_non_deductible_reason: 'ticket_sin_nif' }
  it('un ticket se aparta con su motivo y lo demás sale, mientras no se encienda', async () => {
    for (const llave of [[], [{ account_id: 'c', iva_gasto_sube_en: null }], [{ account_id: 'c', iva_gasto_sube_en: '2999-01-01T00:00:00+00:00' }]]) {
      const r2 = await leidas([fila('a'), fila('b', ticket)], llave)
      expect(r2.lista.map((k) => k.id)).toEqual(['a'])
      expect(r2.noSalen).toEqual([{ id: 'b', numero: 'F-b', porque: expect.stringMatching(/no se deduce.*grupo 19/) }])
    }
  })
  it('REV3 · encendido, sale con su I.V.A. aparte; la que se deduce, sin él', async () => {
    const llave = [{ account_id: 'c', iva_gasto_sube_en: '2026-12-01T00:00:00+00:00' }]
    const r2 = await leidas([fila('a'), fila('b', ticket)], llave)
    expect(r2.noSalen).toEqual([])
    expect(r2.lista.map((k) => [k.id, k.ivaGasto])).toEqual([['a', undefined], ['b', 1050]])
    // Lo que no está medido, aparte y sin parar a las demás: un abono (se guarde como se guarde) y la marca de prorrata.
    const abono = { ...ticket, doc_kind: 'credit_note' }
    for (const [f, signo, motivo] of [[fila('c', abono), 1, /es un abono/], [fila('d', { ...abono, tax_base_total: -50, tax_total: -10.5, grand_total: -60.5 }), -1, /es un abono/], [fila('e', { ...ticket, vat_prorrata: true }), 1, /prorrata/]] as const) {
      const x = await leidas([f], llave, signo)
      expect([x.lista, x.noSalen[0]?.porque]).toEqual([[], expect.stringMatching(motivo)])
    }
  })
  it('REV3 · la marcada como que no se deduce no sale nunca como si se dedujera', async () => {
    const llave = [{ account_id: 'c', iva_gasto_sube_en: '2026-12-01T00:00:00+00:00' }]
    for (const mas of [{ ...ticket, vat_non_deductible_reason: null }, { ...ticket, tax_total: 0 }, { ...ticket, vat_non_deductible_reason: 'sin_roi' }]) {
      const x = await leidas([fila('a'), fila('b', mas)], llave)
      expect([x.lista.map((k) => k.id), x.noSalen[0]?.porque]).toEqual([['a'], expect.stringMatching(/Cegid lo deduciría/)])
    }
    // La «sin ROI» autoliquidada sale como siempre.
    expect((await leidas([fila('b', { ...ticket, vat_non_deductible_reason: 'sin_roi', grand_total: 50 })], llave)).lista.map((k) => k.tipo)).toEqual([7])
  })
  it('REV3 · sin poder leer la llave, apagada: las demás salen', async () => {
    const b = base({
      supplier_invoice: [fila('a'), fila('b', ticket)], supplier: [{ id: 'p1', name: 'PROVEEDOR INVENTADO SL', tax_id: 'B00000000' }],
      conta_estimacion_grupo: ['a', 'b'].map((id, i) => ({ id: `g${id}`, documento_id: id, grupo: '15', numero: i + 1, actividad_id: null })),
      supplier_invoice_tax: ['a', 'b'].map((id) => ({ id: `t${id}`, supplier_invoice_id: id, vat_pct: 21, base: 50, vat_amount: 10.5, surcharge_amount: 0 })),
    })
    const rota = { from: (t: string) => { const q = b.from(t); if (t === 'conta_erp10_traida_libros_cuenta') q.range = async () => ({ data: null, error: { message: 'no existe la columna' } }); return q } }
    const x = await recibidasPorSalir(rota, 'c', 'e', '2026-12-01')
    expect([x.lista.map((k) => k.id), x.noSalen.map((k) => k.id)]).toEqual([['a'], ['b']])
  })
  it('REV3 · va como la teclea el despacho: la base en su grupo y el I.V.A. en el 19 (medido en la 99999)', () => {
    const o = { empresa: 1, actividad: 2, numero: 78 }
    const t = { ...r, ivaGasto: 2110 }
    expect(cuerpoRecibida(t, o)).toMatchObject({ GrupoGastos: '15', ImporteGasto1: 100.49, GrupoGastos2: '19', ImporteGasto2: 21.1, Base1: 100.49, Cuota1: 21.1, TotalCuota: 21.1, Total: 121.59, TipoFactura: 1 })
    expect(cuerpoRecibida(r, o)).not.toHaveProperty('GrupoGastos2')
    expect(porQueNoVaRecibida(t)).toBeNull()
    expect(porQueNoVaRecibida({ ...t, ivaGasto: 2100 })).toMatch(/no es el de sus tipos/)
    expect(porQueNoVaRecibida({ ...intra, ivaGasto: 2432 })).toMatch(/autoliquida/)
    expect(porQueNoVaRecibida({ ...t, prorrata: true })).toMatch(/prorrata/)
    expect(porQueNoVaRecibida({ ...t, retencion: { base: 10049, pct: 15, cuota: 1507 } })).toMatch(/retención/)
    for (const grupo of ['19', '29', '30']) expect(porQueNoVaRecibida({ ...t, grupo })).toMatch(/gasto corriente/)
  })
  it('REV3 · si ERP10 no guarda el grupo 19 (la deduciría), se dice', async () => {
    const c = cuerpoRecibida({ ...r, ivaGasto: 2110 }, { empresa: 1, actividad: 2, numero: 78 })
    expect(diferenciasDoc(c, { ...c, GrupoGastos2: 19 })).toEqual([])
    expect(diferenciasDoc(c, { ...c, GrupoGastos2: '', ImporteGasto1: 121.59, ImporteGasto2: 0 })).toEqual(['GrupoGastos2', 'ImporteGasto1', 'ImporteGasto2'])
    // Se cortó a medias y entre tanto le han quitado la marca: allí sigue al gasto.
    expect(diferenciasDoc(cuerpoRecibida(r, { empresa: 1, actividad: 2, numero: 78 }), c)).toEqual(['GrupoGastos2'])
    const e = erp10Falso([])
    expect((await mandarRecibida(e, { ...r, ivaGasto: 2110 }, { actividad: 2, empresa: 1, pdf: async () => null })).r.estado).toBe('escrita')
    expect(e.altas).toEqual([expect.objectContaining({ GrupoGastos2: '19', ImporteGasto2: 21.1 })])
  })
  it('«sin ROI» se autoliquida, sin I.V.A. no hay nada que llevar al gasto y lo de antes del 4T de 2026 no cambia', () => {
    const f = { invoice_date: '2026-10-01', vat_non_deductible: true, vat_non_deductible_reason: 'no_a_nombre', tax_total: 21 }
    expect(ivaAlGasto(f)).toBe(true)
    for (const mas of [{ vat_non_deductible_reason: 'sin_roi' }, { tax_total: 0 }, { vat_non_deductible: false }, { invoice_date: '2026-09-30' }]) expect(ivaAlGasto({ ...f, ...mas })).toBe(false)
  })
})
