// tests/conta/alt1/propuesta.test.ts
// ALT1 · La propuesta de alta por código de ERP10, con los casos de la especificación §1 (22, 78, 51, 50 y Anny, la de control),
// todos INVENTADOS (T11): NIF y nombres de mentira. Sin base ni red.
import { describe, expect, it } from 'vitest'
import { fechaIso, iaeDe, proponerAlta, type EntradaAlta, type ResumenEjercicio } from '../../../supabase/functions/_shared/erp10Alta'
import { ClienteErp10, FrenoErp10 } from '../../../supabase/functions/_shared/erp10Cliente'

const CATALOGO = new Set(['1_844', '1_8495', '1_722', '2_799', '1_799', '1_665', '1_6541', '1_834', '2_834', '1_6715'])
const par = (tipo: number, cif = 'X1234567L') => ({ CIF: cif, NombreFiscal: 'Ficticia Uno', NombreComercial: 'Ficticia Uno', TipoContabilidad: tipo, DigitosPlanContable: 0 })
const act = (Codigo: number, Epigrafe: string, TipoActividad: number, FechaInicio: number, FechaFin = 0, extra = {}) => ({ Codigo, Epigrafe, TipoActividad, NombreFiscal: '', FechaInicio, FechaFin, GrupoIngresos: 0, GrupoGastos: 0, RecargoEquivalencia: 0, ...extra })
const resumen = (o: Partial<ResumenEjercicio> = {}): ResumenEjercicio => ({ ejercicio: 2026, emitidasPorActividad: { 1: 19 }, emitidasAnteriorImporte: 40_000, emitidasConIva: 19, recibidasConRetencion: 0, ...o })
const entrada = (o: Partial<EntradaAlta>): EntradaAlta => ({ codigo: '22', parametros: par(1), actividades: [act(1, '844', 1, 20180101)], resumen: resumen(), catalogoIae: CATALOGO, ...o })

describe('ALT1 · propuesta', () => {
  it('22: directa, una actividad, simplificada propuesta, modelos 303/390/130', () => {
    const r = proponerAlta(entrada({}))
    expect(r.ok).toBe(true)
    expect(r.actividades).toHaveLength(1)
    expect(r.actividades[0]).toMatchObject({ erp10_number: 1, erp10_epigrafe: '844', iae_code: '1_844', kind: 'business', started_on: '2018-01-01', ended_on: null, is_main: true, income_group: null })
    expect(r.perfil).toMatchObject({ tax_regime_propuesto: 'simplificada', puede_elegir_simplificada: true, tax_territory: 'peninsula_baleares' })
    expect(r.modelos).toEqual(['303', '390', '130'])
    expect(r.documentos).toEqual({ emitidas: 19, recibidas: 0 })
    expect(r.salida).toEqual({ codigo_erp10: '22', encendida: true, libro_sola: false, largo_subcuenta: 8 })
    expect(r.ficha).toMatchObject({ entity_kind: 'self_employed', tax_id: 'X1234567L', falta_direccion: true, trade_name: null })
  })

  it('TipoContabilidad 3: directa normal, con los mismos modelos; el 0 y el 4 se siguen parando', () => {
    const r = proponerAlta(entrada({ parametros: par(3) }))
    expect(r.ok).toBe(true)
    expect(r.perfil).toMatchObject({ tax_regime_propuesto: 'normal', puede_elegir_simplificada: false })
    expect(r.modelos).toEqual(['303', '390', '130'])
    for (const t of [0, 4]) expect(proponerAlta(entrada({ parametros: par(t) })).frenos.join(' ')).toMatch(/que Sumied no conoce/)
  })

  it('78: epígrafe 849.5 → 1_8495 con grupos a dos cifras, y recibidas con retención añaden 111 y 190', () => {
    const r = proponerAlta(entrada({ codigo: '78', actividades: [act(1, '849.5', 1, 20180101, 0, { GrupoIngresos: 1, GrupoGastos: 1 })], resumen: resumen({ recibidasConRetencion: 11 }) }))
    expect(r.ok).toBe(true)
    expect(r.actividades[0]).toMatchObject({ erp10_epigrafe: '849.5', iae_code: '1_8495', income_group: '01', expense_group: '01' })
    expect(r.modelos).toEqual(['303', '390', '130', '111', '190'])
  })

  it('51: módulos (TipoContabilidad 2) → objetiva con el I.V.A. simplificado, 303 y 131, y dice que faltan sus datos-base', () => {
    const r = proponerAlta(entrada({ codigo: '51', parametros: par(2), actividades: [act(1, '849.5', 1, 20180101, 20231231), act(2, '722', 1, 20240101)], resumen: resumen({ emitidasAnteriorImporte: 700_000 }) }))
    expect(r.ok).toBe(true)
    expect(r.frenos).toEqual([])
    expect(r.perfil).toMatchObject({ tax_regime_propuesto: 'modulos', puede_elegir_simplificada: false, vat_scheme_code: 'simplificado' })
    expect(r.modelos).toEqual(['303', '131'])
    expect(r.avisos.join(' ')).toMatch(/datos-base/)
    expect(r.avisos.join(' ')).not.toMatch(/600\.000|tabla de módulos/)
  })

  it('en módulos: con retenciones, 111 y 190; todo en recargo de equivalencia, sin 303; un epígrafe sin tabla se avisa', () => {
    const r = proponerAlta(entrada({ parametros: par(2), actividades: [act(1, '665', 1, 20180101, 0, { RecargoEquivalencia: 1 })], resumen: resumen({ recibidasConRetencion: 2 }) }))
    expect(r.perfil).toMatchObject({ tax_regime_propuesto: 'modulos', vat_scheme_code: 'recargo_equivalencia' })
    expect(r.modelos).toEqual(['131', '111', '190'])
    expect(r.avisos.join(' ')).toMatch(/Actividad 1: El epígrafe 665 no está en la Orden de módulos de 2026/)
    expect(r.avisos.join(' ')).toMatch(/el 131 no da resultado/)
    // Una en recargo y otra no, también si una se cerró este año: el 303 no se puede calcular, y se dice.
    for (const fin of [0, 20260331]) {
      const m = proponerAlta(entrada({ parametros: par(2), actividades: [act(1, '722', 1, 20180101, fin), act(2, '665', 1, 20180101, 0, { RecargoEquivalencia: 1 })] }))
      expect(m.avisos.join(' ')).toMatch(/no calcula el 303 con las dos cosas/)
    }
    const s = proponerAlta(entrada({ parametros: par(2), actividades: [act(1, '671.5', 1, 20180101)] }))
    expect(s.avisos.join(' ')).toMatch(/epígrafe 671\.5\): Sumied aún no tiene su tabla de módulos de 2026 para el 131 ni el 303/)
  })

  it('en directa, el I.V.A. no se pone (como siempre)', () => {
    expect(proponerAlta(entrada({})).perfil?.vat_scheme_code).toBeNull()
  })

  it('un tipo de contabilidad desconocido para', () => {
    expect(proponerAlta(entrada({ parametros: par(7) })).frenos[0]).toMatch(/no conoce/)
  })

  it('50: actividad 799 de baja en 2026 → viva ninguna, la de baja más reciente es la principal, y se avisa', () => {
    const r = proponerAlta(entrada({ codigo: '50', actividades: [act(1, '665', 1, 20180101, 20241231), act(4, '654.1', 1, 20180101, 20241231), act(5, '799', 1, 20180101, 20261231)] }))
    expect(r.ok).toBe(true)
    expect(r.actividades.find((a) => a.is_main)!.erp10_number).toBe(5)
    expect(r.actividades.filter((a) => a.is_main)).toHaveLength(1)
    expect(r.avisos.join(' ')).toMatch(/baja/)
  })

  it('Anny (control): TipoActividad 2 manda → 2_799 y 1_722; la principal es la viva con más emitidas', () => {
    const r = proponerAlta(entrada({
      codigo: '1',
      actividades: [act(1, '834', 1, 20180101, 20211231), act(2, '799', 2, 20180101, 0), act(3, '849.5', 1, 20180101, 20211231), act(4, '722', 1, 20240101)],
      resumen: resumen({ emitidasPorActividad: { 2: 725, 4: 3 } }),
    }))
    expect(r.ok).toBe(true)
    expect(r.actividades.map((a) => a.iae_code)).toEqual(['1_834', '2_799', '1_8495', '1_722'])
    expect(r.actividades.find((a) => a.is_main)!.erp10_number).toBe(2)
    expect(r.actividades[1].kind).toBe('professional')
  })

  it('más de 600.000 € el año anterior: normal y no deja elegir simplificada', () => {
    const r = proponerAlta(entrada({ resumen: resumen({ emitidasAnteriorImporte: 600_000.01 }) }))
    expect(r.perfil).toMatchObject({ tax_regime_propuesto: 'normal', puede_elegir_simplificada: false })
    expect(proponerAlta(entrada({ resumen: resumen({ emitidasAnteriorImporte: 600_000 }) })).perfil!.tax_regime_propuesto).toBe('simplificada')
  })

  it('sin cuotas de IVA en las emitidas: el territorio se pide', () => {
    const r = proponerAlta(entrada({ resumen: resumen({ emitidasConIva: 0 }) }))
    expect(r.perfil).toMatchObject({ tax_territory: null, territorio_a_elegir: true })
  })

  it('un epígrafe que no está en el catálogo, o que está en varias secciones sin acertar, para con el porqué', () => {
    expect(proponerAlta(entrada({ actividades: [act(1, '999', 1, 20180101)] })).frenos[0]).toMatch(/no está en el catálogo/)
    const dos = new Set(['1_834', '2_834', '1_6715'])
    expect(proponerAlta(entrada({ actividades: [act(1, '834', 3, 20180101)], catalogoIae: dos })).frenos[0]).toMatch(/varias secciones/)
  })

  it('iaeDe: si la sección de ERP10 no existe pero las cifras están en una sola, esa', () => {
    expect(iaeDe(1, '799', new Set(['2_799']))).toEqual({ code: '2_799', porque: null })
  })

  it('iaeDe: un epígrafe que no existe entra con su grupo de tres cifras y un aviso; sin grupo, sigue siendo freno', () => {
    const cat = new Set(['1_999', '2_511', '1_722'])
    expect(iaeDe(1, '999.1', cat)).toMatchObject({ code: '1_999', porque: null, aviso: expect.stringMatching(/999\.1 .*no existe.*el 999/) })
    expect(iaeDe(1, '511.2', cat).code).toBe('2_511')
    expect(iaeDe(1, '722A', cat)).toEqual({ code: '1_722', porque: null })
    expect(iaeDe(1, '9991', cat).code).toBeNull()
    expect(iaeDe(1, '888.1', cat)).toMatchObject({ code: null, porque: expect.stringMatching(/888\.1 no está/) })
    const r = proponerAlta(entrada({ actividades: [act(1, '999.1', 1, 20180101)], catalogoIae: cat }))
    expect(r).toMatchObject({ ok: true, actividades: [{ iae_code: '1_999', erp10_epigrafe: '999.1' }] })
    expect(r.avisos.join(' ')).toMatch(/La actividad 1: el epígrafe 999\.1/)
  })

  it('sin CIF o sin nombre: freno; tipo de actividad 3 se lleva como profesional', () => {
    expect(proponerAlta(entrada({ parametros: { TipoContabilidad: 1, NombreFiscal: 'X' } })).frenos.join(' ')).toMatch(/CIF/)
    expect(proponerAlta(entrada({ parametros: { CIF: 'X1234567L', TipoContabilidad: 1 } })).frenos.join(' ')).toMatch(/nombre/)
    const cat = new Set(['3_844'])
    expect(proponerAlta(entrada({ actividades: [act(1, '844', 3, 20180101)], catalogoIae: cat })).actividades[0].kind).toBe('professional')
  })

  it('frenos 1, 2 y 6', () => {
    expect(proponerAlta(entrada({ codigoYaEnDespacho: { nombre: 'Ficticia Uno' } })).frenos[0]).toMatch(/^Ya está: 22/)
    expect(proponerAlta(entrada({ nifEnCuenta: { nombre: 'Ficticia Uno' } })).frenos[0]).toMatch(/Atarla al código 22/)
    expect(proponerAlta(entrada({ filaE7b: { nif: 'Y7654321Z', poblacion: 'Villa', provincia: 'Madrid' } })).frenos[0]).toMatch(/lista del despacho/)
    const bien = proponerAlta(entrada({ filaE7b: { nif: 'x-1234567-l', poblacion: 'Villa', provincia: 'Madrid' } }))
    expect(bien.ficha).toMatchObject({ poblacion: 'Villa', provincia: 'Madrid', falta_direccion: true })
  })

  it('trade_name solo si es distinto del fiscal; fechas aaaammdd e ISO', () => {
    const r = proponerAlta(entrada({ parametros: { ...par(1), NombreComercial: 'Marca Inventada' } }))
    expect(r.ficha!.trade_name).toBe('Marca Inventada')
    expect(fechaIso(20180131)).toBe('2018-01-31')
    expect(fechaIso('2024-05-02T00:00:00')).toBe('2024-05-02')
    expect(fechaIso(0)).toBeNull()
    expect(fechaIso(20181399)).toBeNull()
  })
})

describe('ALT1 · ClienteErp10 en modo alta', () => {
  const almacen = { leer: async () => null, guardar: async () => {} } as never
  const base = { base: 'https://erp.invalid', nombreBd: 'K', claves: { client_id: 'a', client_secret: 'b', username: 'c', password: 'd' }, almacen }
  function conFetch(cif: string) {
    const llamadas: string[] = []
    const fetch = (async (url: string, init?: RequestInit) => {
      const u = new URL(url)
      llamadas.push(`${init?.method ?? 'GET'} ${u.pathname}`)
      if (u.pathname === '/token') return new Response(JSON.stringify({ access_token: 't', expires_in: 86400 * 10 }), { status: 200 })
      return new Response(JSON.stringify({ CIF: cif, NombreFiscal: 'Ficticia Uno' }), { status: 200 })
    }) as typeof globalThis.fetch
    return { fetch, llamadas }
  }

  it('entra sin lista ni NIF, toma el CIF de ERP10 sin compararlo', async () => {
    const { fetch, llamadas } = conFetch('X1234567L')
    const c = new ClienteErp10({ ...base, lista: [], codEmpresa: '22', alta: true, fetch })
    const a = await c.empresaAbierta()
    expect(a).toMatchObject({ codigo: '22', nifDistinto: false })
    expect(llamadas.filter((x) => x.startsWith('POST') && !x.endsWith('/token'))).toEqual([])
  })

  it('aunque se pida escribir, en modo alta solo lee', async () => {
    const { fetch } = conFetch('X1234567L')
    const c = new ClienteErp10({ ...base, lista: [], codEmpresa: '22', alta: true, escribir: true, fetch })
    await expect((c as unknown as { llamar: (m: string, r: string) => Promise<unknown> }).llamar('PUT', '/api/facturasestimaciones/emitidas')).rejects.toBeInstanceOf(FrenoErp10)
  })

  it('sin modo alta, un código fuera de la lista sigue parando', () => {
    expect(() => new ClienteErp10({ ...base, lista: [], codEmpresa: '22' })).toThrow(FrenoErp10)
  })
})
