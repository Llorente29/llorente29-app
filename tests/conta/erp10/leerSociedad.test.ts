// tests/conta/erp10/leerSociedad.test.ts — SOC0 · Leer una sociedad entera de ERP10 desde el servidor, a pasadas (_shared/erp10LeerSociedad.ts), con
// un ERP10 simulado que pagina como el de verdad: 200 por página y, pasado el final, la primera otra vez. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { comprobarSociedad, fichaDeParametros, leerResumen, leerSociedad, PaginasEnMemoria, partesDe, periodoDelIva, type Cursor, type LectorSociedad } from '../../../supabase/functions/_shared/erp10LeerSociedad'
import type { ApunteT } from '../../../supabase/functions/_shared/erp10Traer'

type Fila = Record<string, unknown>
const EJ = ['2025', '2026']
const compra = (Documento: number, Fecha: number, x: Fila = {}) => ({ Serie: '2', Documento, Fecha, TipoAsiento: 1, Descripcion: 'INVENTADO',
  Detalles: [{ Cuenta: '60000000', Debe: 100, Haber: 0 }, { Cuenta: '47200000', Debe: 21, Haber: 0 }, { Cuenta: '40000001', Debe: 0, Haber: 121 }], ...x })
const factura = (Documento: number, Fecha: number, x: Fila = {}) => ({ Serie: '2', Documento, Fecha, CuentaCliente: '40000001', NumeroFactura: `X-${Documento}`, BaseImponible1: 100, PorcentajeIVA1: 21, CuotaIVA1: 21, TotalFactura: 121, ...x })
const PLAN = ['40000001', '47200000', '47700000', '47500000', '60000000', '21700000', '57200000'].map((Codigo) => ({ Codigo, Descripcion: 'INVENTADA' }))

function montar(o: { asientos?: Fila[]; facturas?: Fila[]; plan?: Fila[]; sinTotal?: boolean; alPedir?: (ruta: string, n: number) => void; resumen?: Fila[] } = {}) {
  const asientos = o.asientos ?? [compra(1, 20250310), compra(1, 20260115), compra(2, 20260120)]
  const facturas = o.facturas ?? [factura(1, 20250310), factura(1, 20260115), factura(2, 20260120)]
  const rutas: string[] = []
  const erp: LectorSociedad = {
    async get<T>(ruta: string) {
      const r = decodeURIComponent(ruta); rutas.push(r); o.alPedir?.(r, rutas.length)
      const u = new URL(ruta, 'http://x')
      if (r.startsWith('/api/apuntes/resumen')) {
        const a = u.searchParams.get('fechaInicio')!.slice(0, 4), por = new Map<number, number>()
        for (const x of asientos) if (String(x.Fecha).startsWith(a)) { const m = Math.floor(Number(x.Fecha) / 100) % 100; por.set(m, (por.get(m) ?? 0) + (x.Detalles as unknown[]).length) }
        return { status: 200, json: (o.resumen ?? [...por].map(([Mes, Numero]) => ({ Ejercicio: Number(a), Mes, TipoIntroduccion: 1, Numero }))) as T }
      }
      const f = /Fecha ge (\d+) and Fecha le (\d+)/.exec(r)
      const todas = (r.startsWith('/api/subcuentas') ? o.plan ?? PLAN : r.startsWith('/api/facturas') ? facturas : asientos).filter((x) => !f || (Number((x as Fila).Fecha) >= Number(f[1]) && Number((x as Fila).Fecha) <= Number(f[2])))
      const pag = Number(u.searchParams.get('$skip')), d = todas.slice(pag * 200, pag * 200 + 200)
      return { status: 200, json: { Datos: d.length ? d : todas.slice(0, 200), ...(o.sinTotal ? {} : { ResultadosTotales: todas.length }) } as T }
    },
  }
  return { erp, rutas, asientos, facturas }
}
/** Lee hasta el final, a pasadas de `porPasada` páginas. */
async function entera(m: ReturnType<typeof montar>, porPasada = Infinity) {
  const paginas = new PaginasEnMemoria(), resumen = (await leerResumen(m.erp, EJ)).filas
  let c: Cursor | null = null, pasadas = 0
  do {
    let n = 0
    // El cursor va y viene como JSON: así viaja entre pasadas.
    c = JSON.parse(JSON.stringify(await leerSociedad({ erp: m.erp, ejercicios: EJ, resumen, desde: c, hayTiempo: () => n++ < porPasada, guardar: async (p) => { paginas.poner(p) } })))
    if (++pasadas > 50) throw new Error('no acaba')
  } while (c)
  return { paginas, resumen, pasadas, c: comprobarSociedad(paginas, EJ, resumen) }
}
const muchos = (n: number) => Array.from({ length: n }, (_, i) => compra(i + 1, 20260110))
const muchas = (n: number) => Array.from({ length: n }, (_, i) => factura(i + 1, 20260110))

describe('qué se lee', () => {
  it('el plan una vez, y los asientos y las facturas de los meses con líneas; los vacíos no se piden', async () => {
    const m = montar(), r = await entera(m)
    expect(partesDe(EJ, r.resumen).map((p) => `${p.que} ${p.mes ?? ''}`.trim())).toEqual(['subcuentas', 'apuntes 2025-03', 'facturas 2025-03', 'apuntes 2026-01', 'facturas 2026-01'])
    expect(m.rutas).toHaveLength(2 + 5)
    expect(r.c.entera).toBe(true)
  })
  it('los asientos y las facturas, siempre en orden', async () => {
    const m = montar(); await entera(m)
    const libros = m.rutas.filter((r) => /^\/api\/(apuntes|facturas)\?/.test(r))
    expect(libros).toHaveLength(4)
    for (const r of libros) expect(r).toContain('$orderby=Serie,Documento')
  })
})

describe('las páginas y las pasadas', () => {
  it('de una vez o página a página, lo mismo', async () => {
    const o = { asientos: muchos(450), facturas: muchas(400) }
    const una = await entera(montar(o)), varias = await entera(montar(o), 1)
    expect(varias.pasadas).toBeGreaterThan(5)
    expect(varias.c).toEqual(una.c)
    expect(una.c.ejercicios[1]).toMatchObject({ asientos: 450, lineas: 1350, facturas: 400, recibidas: 400, mesesMal: [], asientosRepetidos: 0, facturasSinAsiento: 0 })
    expect(una.c.entera).toBe(true)
  })
  it('si ERP10 no dice el total, el final se nota porque repite la primera página, y no se cuenta dos veces', async () => {
    const r = await entera(montar({ asientos: muchos(400), facturas: muchas(200), sinTotal: true }), 1)
    expect(r.c.ejercicios[1]).toMatchObject({ asientos: 400, facturas: 200, asientosRepetidos: 0 })
    expect(r.c.entera).toBe(true)
  })
  it('si entra un asiento mientras se lee el mes, ese mes se empieza otra vez y sale entero', async () => {
    const asientos = muchos(250)
    let metido = false
    const m = montar({ asientos, facturas: [], alPedir: (r) => { if (!metido && r.startsWith('/api/apuntes?') && r.includes('$skip=1')) { metido = true; asientos.unshift(compra(9999, 20260101)) } } })
    const r = await entera(m)
    expect(r.c.ejercicios[1]).toMatchObject({ asientos: 251, asientosRepetidos: 0 })
    // El resumen es de antes: ese mes no da lo mismo, y no se mete.
    expect(r.c.ejercicios[1].mesesMal).toEqual(['2026-01'])
    expect(r.c.entera).toBe(false)
  })
  it('si no deja de cambiar, se para y se dice', async () => {
    const asientos = muchos(250)
    await expect(entera(montar({ asientos, alPedir: (r) => { if (r.startsWith('/api/apuntes?')) asientos.push(compra(asientos.length + 1, 20260110)) } }))).rejects.toThrow('ERP10 cambia mientras se lee')
  })
  it('si el mes por el que iba se queda sin líneas, hay que empezar otra vez', async () => {
    const m = montar()
    await expect(leerSociedad({ erp: m.erp, ejercicios: EJ, resumen: [], desde: { que: 'apuntes', ejercicio: '2026', mes: '2026-01', pagina: 1 }, hayTiempo: () => true, guardar: async () => {} })).rejects.toThrow('empezar otra vez')
  })
  it('cada página se guarda antes de pedir la siguiente, con el cursor por el que seguir', async () => {
    const m = montar({ asientos: muchos(250), facturas: [] }), resumen = (await leerResumen(m.erp, EJ)).filas
    const vistos: [string, number, number, string][] = []
    await leerSociedad({ erp: m.erp, ejercicios: EJ, resumen, desde: null, hayTiempo: () => true, guardar: async (p, s) => { vistos.push([p.que, p.pagina, m.rutas.length, s ? `${s.que} ${s.pagina}` : 'fin']) } })
    expect(vistos).toEqual([['subcuentas', 0, 3, 'apuntes 0'], ['apuntes', 0, 4, 'apuntes 1'], ['apuntes', 1, 5, 'facturas 0'], ['facturas', 0, 6, 'fin']])
  })
})

describe('comprobar lo leído', () => {
  it('cuenta lo que no cuadra sin arreglarlo', async () => {
    const r = await entera(montar({
      asientos: [compra(1, 20260110), compra(2, 20260111, { Detalles: [{ Cuenta: '21700000', Debe: 50, Haber: 0 }, { Cuenta: '99900000', Debe: 0, Haber: 40 }] }), compra(3, 20260112, { Detalles: [] })],
      facturas: [factura(1, 20260110), factura(8, 20260110), factura(9, 20260110, { CuentaCliente: '', Serie: '7' })],
    }))
    expect(r.c.ejercicios[1]).toMatchObject({ descuadrados: 1, sinLineas: 1, facturasSinAsiento: 2, sinSaber: 1, recibidas: 2, fueraDelPlan: 1, conInmovilizado: true, mesesMal: [] })
    expect(r.c.ejercicios[0]).toMatchObject({ asientos: 0, conInmovilizado: false })
    expect(r.c.largos).toEqual({ 8: PLAN.length })
  })
  it('un asiento que ERP10 da dos veces y otro que no da: el total cuadra, pero no está entera', async () => {
    const r = await entera(montar({ asientos: [compra(1, 20260110), compra(1, 20260110)], facturas: [] }))
    expect(r.c.ejercicios[1].asientosRepetidos).toBe(1)
    expect(r.c.entera).toBe(false)
  })
  it('un ejercicio que no es el año natural se dice', async () => {
    const r = await entera(montar({ asientos: [], facturas: [], resumen: [{ Ejercicio: 2024, Mes: 2, TipoIntroduccion: 1, Numero: 4 }] }))
    expect(r.c.ejercicioPartido).toBe(true)
  })
})

describe('lo que se deduce', () => {
  const liquidacion = (fecha: number): ApunteT => ({ serie: '9', documento: fecha, fecha, tipo: 1, concepto: '', lineas: [{ cuenta: '47700000', concepto: '', debe: 100, haber: 0 }, { cuenta: '47200000', concepto: '', debe: 0, haber: 40 }, { cuenta: '47500000', concepto: '', debe: 0, haber: 60 }] })
  const de = (...f: number[]) => periodoDelIva(f.map(liquidacion)).periodo
  it('cada cuánto liquida el IVA', () => {
    expect(de(20250331, 20250630, 20250930, 20251231)).toBe('trimestral')
    expect(de(20250131, 20250228, 20250331, 20250430)).toBe('mensual')
    expect([de(), de(20251231), de(20250131, 20250228)]).toEqual([null, null, null])
  })
  it('la apertura no es una liquidación', () => {
    const apertura: ApunteT = { ...liquidacion(20250101), lineas: [...liquidacion(20250101).lineas, { cuenta: '10000000', concepto: '', debe: 0, haber: 1 }] }
    expect(periodoDelIva([apertura]).meses).toBe(0)
  })
  it('la ficha de la empresa, venga como venga; sin dígitos, null', () => {
    const e = { CIF: ' b00000000 ', NombreFiscal: 'EMPRESA  INVENTADA', TipoContabilidad: 0, DigitosPlanContable: 8 }
    const bien = { nif: 'B00000000', nombre: 'EMPRESA INVENTADA', tipoContabilidad: 0, digitosPlan: 8 }
    expect([fichaDeParametros(e), fichaDeParametros([e]), fichaDeParametros({ Datos: [e] })]).toEqual([bien, bien, bien])
    expect(fichaDeParametros({ DigitosPlanContable: 0 })).toEqual({ nif: '', nombre: '', tipoContabilidad: null, digitosPlan: null })
  })
})
