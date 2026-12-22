// tests/conta/sem1a/semaforo.test.ts
// SEM1a · Las pruebas de cada situación que saca erp10Semaforo.ts de lo leído de ERP10. Datos INVENTADOS (T11) que copian los casos de SEM0.
import { describe, expect, it } from 'vitest'
import { evidenciasDeUnaEmpresa, nifConPrefijoUe, pistaDeComercio, SITUACIONES } from '../../../supabase/functions/_shared/erp10Semaforo'

const vacio = { parametros: { TipoContabilidad: 1 }, actividades: [], emitidas: [], recibidas: [], otrosIngresos: [], otrosGastos: [] }
const rec = (e: number, extra: Record<string, unknown> = {}) => ({ Ejercicio: e, ...extra })

describe('SEM1a · evidenciasDeUnaEmpresa', () => {
  it('«Anny»: 23 recibidas TipoFactura 5 y 6 con 7 → ue_compras con 23; el 7 no cuenta', () => {
    const recibidas = [...Array(23).fill(0).map(() => rec(2026, { TipoFactura: 5 })), ...Array(6).fill(0).map(() => rec(2026, { TipoFactura: 7 }))]
    const r = evidenciasDeUnaEmpresa({ ...vacio, recibidas })
    expect(r.evidencias.ue_compras?.n).toBe(23)
    expect(r.evidencias.ue_compras?.por_ejercicio).toEqual({ '2026': 23 })
    expect(r.evidencias.ue_compras?.detalle).toContain('23 recibidas intracomunitarias')
    expect(Object.keys(r.evidencias)).toEqual(['ue_compras'])
  })

  it('«78»: 11 recibidas con retención, una al 19 % → alquiler_paga 1 y profesionales_paga 10', () => {
    const recibidas = [rec(2026, { CuotaRetencion: 190, PorcentajeRetencion: 19 }), ...Array(10).fill(0).map(() => rec(2026, { CuotaRetencion: 15, PorcentajeRetencion: 15 }))]
    const r = evidenciasDeUnaEmpresa({ ...vacio, recibidas })
    expect(r.evidencias.alquiler_paga?.n).toBe(1)
    expect(r.evidencias.profesionales_paga?.n).toBe(10)
  })

  it('una cuota de retención a 0 no es retención', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, recibidas: [rec(2026, { CuotaRetencion: 0, PorcentajeRetencion: 19 })] })
    expect(r.evidencias).toEqual({})
  })

  it('«51»: TipoContabilidad 2 (módulos) se devuelve; sus emitidas con TipoRetencion 5 no dan ninguna situación por sí solas', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, parametros: { TipoContabilidad: '2' }, emitidas: [rec(2026, { TipoRetencion: 5 })] })
    expect(r.tipoContabilidad).toBe(2)
    expect(r.evidencias).toEqual({})
  })

  it('un gasto con GrupoGastos 8 (RETA del titular) NO da trabajadores; el 4 y el 5 sí', () => {
    expect(evidenciasDeUnaEmpresa({ ...vacio, otrosGastos: [rec(2026, { GrupoGastos: 8 })] }).evidencias.trabajadores).toBeUndefined()
    const r = evidenciasDeUnaEmpresa({ ...vacio, otrosGastos: [rec(2026, { GrupoGastos: 4 })], recibidas: [rec(2025, { GrupoGastos: '5' })] })
    expect(r.evidencias.trabajadores?.n).toBe(2)
    expect(r.evidencias.trabajadores?.por_ejercicio).toEqual({ '2025': 1, '2026': 1 })
  })

  it('trabajadores también por la marca «laboral» de la lista del despacho', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, filaDespacho: { erp10: { laboral: true } } })
    expect(r.evidencias.trabajadores?.n).toBe(1)
    expect(evidenciasDeUnaEmpresa({ ...vacio, filaDespacho: { erp10: { laboral: false } } }).evidencias).toEqual({})
  })

  it('un NIF FR… de proveedor SIN TipoFactura 5 sí da UE; un NIF español no', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, recibidas: [rec(2026, { TipoFactura: 1, CifProveedor: 'FR 12.345-678901' }), rec(2026, { TipoFactura: 1, CifProveedor: 'B12345678' })] })
    expect(r.evidencias.ue_compras?.n).toBe(1)
  })

  it('un mismo documento con varias pruebas UE cuenta una sola vez', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, recibidas: [rec(2026, { TipoFactura: 5, Intracomunitarias340: 1, Pais: 'DE', CifProveedor: 'DE123456789' })] })
    expect(r.evidencias.ue_compras?.n).toBe(1)
  })

  it('ventas UE: tipo de operación intracomunitaria o NIF de cliente con prefijo UE', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, emitidas: [rec(2026, { TipoOperacionIntracomunitaria: 1 }), rec(2026, { CifCliente: 'IE9876543A' }), rec(2026, { CifCliente: 'A28000000' })] })
    expect(r.evidencias.ue_ventas?.n).toBe(2)
  })

  it('todo a 0 (también con ceros a la izquierda y textos) → ninguna evidencia', () => {
    const r = evidenciasDeUnaEmpresa({
      parametros: { TipoContabilidad: 1, TieneRegimenVentaDistancia: 0 },
      actividades: [{ Codigo: 1, Epigrafe: '844', RecargoEquivalencia: 0, Alquiler: '00', ClaveActividadAgricola: 0, IndiceAgricola: 0 }],
      emitidas: [rec(2026, { CriterioCaja: 0, RecargoEquivalencia: '000', BaseRecargo1: 0, CuotaRecargo2: '0,00', TipoOperacionIntracomunitaria: 0, CuotaRetencion: 0 })],
      recibidas: [rec(2026, { CriterioCaja: 0, ProrrataIva: '0', Intracomunitarias340: 0, TipoFactura: 1, GrupoGastos: 1 })],
      otrosIngresos: [rec(2026, { CriterioCaja: 0 })],
      otrosGastos: [rec(2026, { ProrrataIva: 0, GrupoGastos: 8 })],
    })
    expect(r.evidencias).toEqual({})
    expect(r.tipoContabilidad).toBe(1)
  })

  it('recargo, caja, prorrata, agrícola, venta a distancia y alquiler que cobra', () => {
    const r = evidenciasDeUnaEmpresa({
      parametros: { TipoContabilidad: 1, TieneRegimenVentaDistancia: 1 },
      actividades: [{ Codigo: 2, Epigrafe: '861', RecargoEquivalencia: 1, Alquiler: 1, IndiceAgricola: 3 }],
      emitidas: [rec(2026, { CuotaRecargo1: 5.2 }), rec(2026, { CuotaRetencion: 100, PorcentajeRetencion: 19 })],
      recibidas: [rec(2026, { ProrrataIva: 80 }), rec(2025, { CriterioCaja: 1 })],
      otrosIngresos: [], otrosGastos: [rec(2026, { ProrrataIva: 60 })],
    })
    expect(r.evidencias.recargo?.n).toBe(2) // 1 emitida + 1 actividad
    expect(r.evidencias.caja?.n).toBe(1)
    expect(r.evidencias.prorrata?.n).toBe(2)
    expect(r.evidencias.agricola?.n).toBe(1)
    expect(r.evidencias.venta_distancia?.n).toBe(1)
    expect(r.evidencias.alquiler_cobra?.n).toBe(2) // 1 emitida al 19 % + 1 actividad
    // existencias y bienes usados no tienen prueba en ERP10: nunca salen
    expect(r.evidencias.existencias).toBeUndefined()
    expect(r.evidencias.bienes_usados).toBeUndefined()
  })

  it('no guarda nada que no sean recuentos: ni importes ni terceros ni números de factura', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, recibidas: [rec(2026, { TipoFactura: 5, CifProveedor: 'FR99999999999', NombreProveedor: 'PROVEEDOR INVENTADO', Numero: 4711, Base1: 123456.78 })] })
    const t = JSON.stringify(r)
    expect(t).not.toMatch(/FR9999|INVENTADO|4711|123456/)
  })

  it('las 13 situaciones del semáforo (sin régimen) son las del check de la base', () => {
    expect(SITUACIONES).toHaveLength(13)
    expect(new Set(SITUACIONES).size).toBe(13)
  })

  it('actividades: código y epígrafe; pista de comercio por el epígrafe 61–66', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, actividades: [{ Codigo: 1, Epigrafe: '844' }, { Codigo: 2, Epigrafe: '647.1' }] })
    expect(r.actividades).toEqual([{ codigo: '1', epigrafe: '844' }, { codigo: '2', epigrafe: '647.1' }])
    expect(pistaDeComercio(r.actividades)).toBe(true)
    expect(pistaDeComercio([{ codigo: '1', epigrafe: '844' }, { codigo: '2', epigrafe: '849.5' }])).toBe(false)
  })

  it('TipoContabilidad que falta → null', () => {
    expect(evidenciasDeUnaEmpresa({ ...vacio, parametros: {} }).tipoContabilidad).toBeNull()
  })
})

describe('SEM1a · perfil fiscal de Sumied (empresa ya dada de alta)', () => {
  it('solo los true cuentan: caja, recargo y prorrata; el false no', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, perfilSumied: { vat_cash_basis: true, vat_surcharge: false, vat_prorata: true } })
    expect(r.evidencias.caja?.n).toBe(1)
    expect(r.evidencias.caja?.detalle).toContain('Sumied')
    expect(r.evidencias.prorrata?.n).toBe(1)
    expect(r.evidencias.recargo).toBeUndefined()
  })
  it('se suma a lo que ya traen los libros de ERP10', () => {
    const r = evidenciasDeUnaEmpresa({ ...vacio, recibidas: [rec(2026, { ProrrataIva: 80 })], perfilSumied: { vat_prorata: true } })
    expect(r.evidencias.prorrata?.n).toBe(2)
    expect(r.evidencias.prorrata?.por_ejercicio).toEqual({ '2026': 1 })
  })
  it('todo false o sin perfil → ninguna evidencia', () => {
    expect(evidenciasDeUnaEmpresa({ ...vacio, perfilSumied: { vat_cash_basis: false, vat_surcharge: false, vat_prorata: false } }).evidencias).toEqual({})
    expect(evidenciasDeUnaEmpresa({ ...vacio, perfilSumied: null }).evidencias).toEqual({})
  })
})

describe('SEM1a · prefijo UE del NIF', () => {
  it('con espacios, puntos y guiones; ES y españoles no', () => {
    expect(nifConPrefijoUe('de 123.456-789')).toBe(true)
    expect(nifConPrefijoUe('EL123456789')).toBe(true)
    expect(nifConPrefijoUe('ESB12345678')).toBe(false)
    expect(nifConPrefijoUe('B12345678')).toBe(false)
    expect(nifConPrefijoUe('X1234567L')).toBe(false)
    expect(nifConPrefijoUe('')).toBe(false)
    expect(nifConPrefijoUe(null)).toBe(false)
  })
})
