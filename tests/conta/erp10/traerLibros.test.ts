// tests/conta/erp10/traerLibros.test.ts — TLA1 · Una pasada de «lo que se mete en ERP10 entra solo» para un autónomo (_shared/erp10TraerLibros.ts), con un
// ERP10 y una base simulados. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { DOCS_POR_PASADA, ejerciciosConPermiso, ejerciciosQueSeMiran, mensajeDe, traerLibros, YaApuntado, type ReservaLibros } from '../../../supabase/functions/_shared/erp10TraerLibros'
import { NoSePudo, type LectorErp10, type Rpc } from '../../../supabase/functions/_shared/erp10TraerSola'

type Fila = Record<string, unknown>
const emitida = (Numero: number, x: Fila = {}) => ({ Ejercicio: 2026, Actividad: 1, Numero, Fecha: 20261210, NumeroFactura: `1/${Numero}`, NombreCliente: 'CLIENTE INVENTADO', CifCliente: 'B00000000', Total: 121, ...x })
const recibida = (Numero: number, x: Fila = {}) => ({ ...emitida(Numero), NumeroFactura: `R-${Numero}`, NombreProveedor: 'PROVEEDOR INVENTADO', CifProveedor: 'B00000000', ...x })
const BIEN = { Codigo: 7, Denominacion: 'MESA INVENTADA', FechaDisposicion: 20261201, PrecioCompra: 500, PorcentAmortizacionAnual: 10 }
const LIBROS: Record<string, string> = { '/api/facturasestimaciones/emitidas': 'emitida', '/api/facturasestimaciones/recibidas': 'recibida', '/api/otros/ingresos': 'otro_ingreso', '/api/otros/gastos': 'otro_gasto' }

function montar(x: { libros?: Record<string, Fila[]>; bienes?: Fila[]; conocidas?: string[]; firmas?: Record<string, string>; entera?: boolean; falla?: string; meter?: (c: string) => string; permisos?: ReservaLibros['permisos']; hoy?: string; listos?: (c: string[]) => string[] } = {}) {
  const rutas: string[] = [], llamadas: { fn: string; args: Fila }[] = []
  const de = (ruta: string) => LIBROS[ruta.split('?')[0]]
  const filas = (ruta: string) => x.libros?.[de(ruta)] ?? []
  const erp: LectorErp10 = {
    async get<T>(ruta: string) {
      const r = decodeURIComponent(ruta); rutas.push(r)
      if (r.includes('inmovilizados')) return { status: 200, json: (x.bienes ?? []) as T }
      const suyas = filas(r).filter((f) => r.includes(`Ejercicio eq ${f.Ejercicio}`)).sort((a, b) => Number(b.Numero) - Number(a.Numero))
      return { status: x.falla === `firma ${de(r)}` ? 500 : 200, json: { ResultadosTotales: suyas.length, Datos: suyas.slice(0, 1) } as T }
    },
    async todas<T>(ruta: string) {
      const r = decodeURIComponent(ruta); rutas.push(`entero ${r}`)
      if (r.startsWith('/api/actividades')) return [{ Codigo: 1, Epigrafe: '799', NombreFiscal: 'INVENTADA' }] as T[]
      if (x.falla === de(r)) throw new Error('un texto ajeno')
      return filas(r) as T[]
    },
  }
  const rpc: Rpc = async <T>(fn: string, args: Fila) => {
    llamadas.push({ fn, args })
    if (fn.endsWith('_faltan')) return (args.p_claves as string[]).filter((c) => !x.conocidas?.includes(c)) as T
    if (fn.endsWith('_vistos')) return (x.listos ?? ((c) => c))((args.p_docs as { clave: string }[]).map((d) => d.clave)) as T
    if (fn.endsWith('_meter')) { const e = x.meter?.(String(args.p_clave)) ?? 'entrado'; if (e === 'peta') throw new NoSePudo('La base no ha podido.'); return { estado: e } as T }
    return null as T
  }
  const reserva: ReservaLibros = { company_id: 'e', account_id: 'c', modo: 'encendido', firmas: x.firmas ?? {}, entera: x.entera ?? false, ...(x.permisos ? { permisos: x.permisos } : {}) }
  const pasar = (hayTiempo: (p: 'libro' | 'documento') => boolean = () => true) => traerLibros({ erp, rpc, reserva, hoy: x.hoy ?? '2026-12-22', codigo: '00022', hayTiempo,
    actividades: async () => [{ id: 'act', iae: '2_799', descripcion: 'INVENTADA', viva: true, numeroErp10: 1 }] })
  return { rutas, llamadas, pasar, a: (fn: string) => llamadas.filter((l) => l.fn.endsWith(fn)).map((l) => l.args) }
}
const QUIETO = { 'emitida|2026': '0/0', 'recibida|2026': '0/0', 'otro_ingreso|2026': '0/0', 'otro_gasto|2026': '0/0', 'bien|0': '0/0' }

describe('qué ejercicios se miran', () => {
  it('el de hoy; hasta el 30/01, también el anterior; nunca antes de 2026', () => {
    expect(ejerciciosQueSeMiran('2026-01-15')).toEqual([2026])
    expect(ejerciciosQueSeMiran('2026-12-22')).toEqual([2026])
    expect(ejerciciosQueSeMiran('2027-01-30')).toEqual([2027, 2026])
    expect(ejerciciosQueSeMiran('2027-01-31')).toEqual([2027])
  })
})

describe('una pasada', () => {
  it('sin nada nuevo son cinco llamadas cortas y no lee ningún libro', async () => {
    const m = montar({ firmas: QUIETO })
    expect(await m.pasar()).toMatchObject({ leidos: 0, entrados: 0 })
    expect(m.rutas).toHaveLength(5)
    expect(m.rutas.filter((r) => r.includes('$top=1'))).toHaveLength(4)
    expect(m.rutas.some((r) => r.startsWith('entero'))).toBe(false)
    expect(m.llamadas.map((l) => l.fn)).toEqual(['conta_erp10_traida_libros_acabar'])
  })
  it('lee solo el libro que cambia y manda a la base solo lo que Sumied no conoce, con la forma del botón y atado a su actividad', async () => {
    const m = montar({ libros: { recibida: [recibida(1), recibida(2)] }, conocidas: ['recibida|2026|1|1'], firmas: { ...QUIETO, 'recibida|2026': '1/1' } })
    expect(await m.pasar()).toMatchObject({ leidos: 1, entrados: 1, esperan: 1 })
    expect(m.a('_faltan')).toEqual([{ p_company: 'e', p_claves: ['recibida|2026|1|1', 'recibida|2026|1|2'] }])
    const [d] = m.a('_meter')
    expect(d).toMatchObject({ p_clave: 'recibida|2026|1|2', p_actividades: [{ numero: 1, actividad_id: 'act' }], p_vistos: ['recibida|2026|1|1', 'recibida|2026|1|2'] })
    expect(d.p_doc).toMatchObject({ ejercicio: 2026, actividad: 1, numero: 2, fecha: '2026-12-10', factura: 'R-2', nif: 'B00000000', total: 121 })
    expect((m.a('_vistos')[0].p_docs as unknown[])).toEqual([{ clave: 'recibida|2026|1|2', fecha: '2026-12-10', factura: 'R-2', tercero: 'PROVEEDOR INVENTADO', importe: 121 }])
    expect(m.a('_acabar')).toEqual([{ p_company: 'e', p_error: null, p_leidos: ['recibida|2026'], p_abiertas: ['recibida|2026|1|2'], p_firmas: { 'recibida|2026': '2/2' }, p_entera: false, p_sin_leer: { 'recibida|2026': 0 } }])
  })
  it('entera: los cuatro libros aunque no cambien, y los bienes', async () => {
    const m = montar({ firmas: QUIETO, entera: true, bienes: [BIEN] })
    expect(await m.pasar()).toMatchObject({ leidos: 5, entrados: 1 })
    expect(m.a('_meter')[0]).toMatchObject({ p_clave: 'bien|0|0|7' })
    expect(m.a('_acabar')[0]).toMatchObject({ p_entera: true, p_leidos: ['emitida|2026', 'recibida|2026', 'otro_ingreso|2026', 'otro_gasto|2026', 'bien|0'] })
  })
  it('un bien nuevo no espera a la lectura del día; y lo que no se puede leer se cuenta', async () => {
    const m = montar({ firmas: QUIETO, bienes: [BIEN, { Codigo: 8, Denominacion: 'SIN FECHA NI PRECIO' }], libros: { recibida: [recibida(1), { ...recibida(2), Actividad: null }] } })
    expect(await m.pasar()).toMatchObject({ leidos: 2, entrados: 2 })
    expect(m.a('_acabar')[0]).toMatchObject({ p_firmas: { 'bien|0': '2/8' }, p_sin_leer: { 'recibida|2026': 1, 'bien|0': 1 }, p_entera: false })
  })
  it('lo que acaba de verse no se mete', async () => {
    const m = montar({ libros: { emitida: [emitida(1)] }, listos: () => [] })
    expect(await m.pasar()).toMatchObject({ entrados: 0, esperan: 1 })
    expect(m.a('_meter')).toEqual([])
  })
  it('un libro que falla no deja a los demás sin mirar; se apunta sin el texto ajeno, y ese libro no se da por leído', async () => {
    const m = montar({ libros: { emitida: [emitida(1)], recibida: [recibida(1)] }, falla: 'emitida', entera: true })
    const e = await m.pasar().catch((x: unknown) => x)
    expect(e).toBeInstanceOf(YaApuntado)
    expect((e as Error).message).not.toContain('ajeno')
    expect(m.a('_meter')).toHaveLength(1)
    expect(m.a('_acabar')).toHaveLength(1)
    expect(m.a('_acabar')[0]).toMatchObject({ p_error: 'Error leyendo ERP10 (mira el registro de la función).', p_entera: false })
    expect(m.a('_acabar')[0].p_leidos).not.toContain('emitida|2026')
  })
  it('el mismo documento dos veces en lo leído: ese libro no vale', async () => {
    const m = montar({ libros: { recibida: [recibida(1), recibida(1)] } })
    await expect(m.pasar()).rejects.toThrow('dos veces')
    expect(m.a('_meter')).toEqual([])
  })
  it('un documento que falla no para a los demás', async () => {
    const m = montar({ libros: { recibida: [recibida(1), recibida(2)] }, meter: (c) => (c.endsWith('|1') ? 'peta' : 'entrado') })
    await expect(m.pasar()).rejects.toThrow('La base no ha podido')
    expect(m.a('_meter')).toHaveLength(2)
  })
  it(`como mucho ${DOCS_POR_PASADA} documentos, y sin tiempo no empieza otro libro ni dice que fue entera`, async () => {
    const muchos = Array.from({ length: DOCS_POR_PASADA + 5 }, (_, i) => recibida(i + 1))
    const m = montar({ libros: { recibida: muchos } })
    expect((await m.pasar()).entrados).toBe(DOCS_POR_PASADA)
    const sin = montar({ entera: true, bienes: [BIEN] })
    expect(await sin.pasar((p) => p === 'documento')).toMatchObject({ leidos: 0, faltan: 4 })
    expect(sin.a('_acabar')[0]).toMatchObject({ p_entera: false, p_leidos: [] })
  })
  it('en enero mira también el año anterior', async () => {
    const m = montar({ hoy: '2027-01-10', libros: { recibida: [recibida(9)] } })
    await m.pasar()
    expect(m.a('_acabar')[0].p_firmas).toMatchObject({ 'recibida|2026': '1/9', 'recibida|2027': '0/0' })
  })
})

describe('PER1 · un trimestre pasado con permiso', () => {
  const permisos = [{ ejercicio: 2025, trimestre: 3, tipos: ['emitida'] }]
  const de2025 = (n: number, Fecha: number) => emitida(n, { Ejercicio: 2025, Fecha })
  it('mira ese libro de ese ejercicio y mete solo lo de ese trimestre; lo demás ni se apunta ni se da por resuelto', async () => {
    const m = montar({ permisos, firmas: QUIETO, libros: { emitida: [de2025(1, 20250630), de2025(2, 20250701), de2025(3, 20250930), de2025(4, 20251001)] } })
    expect(await m.pasar()).toMatchObject({ entrados: 2, esperan: 2 })
    expect(m.a('_meter').map((a) => a.p_clave)).toEqual(['emitida|2025|1|2', 'emitida|2025|1|3'])
    expect((m.a('_vistos')[0].p_docs as { clave: string }[]).map((d) => d.clave)).toEqual(['emitida|2025|1|2', 'emitida|2025|1|3'])
    expect(m.a('_acabar')[0]).toMatchObject({ p_leidos: ['emitida|2025'], p_abiertas: ['emitida|2025|1|1', 'emitida|2025|1|2', 'emitida|2025|1|3', 'emitida|2025|1|4'] })
    expect(m.rutas.filter((r) => r.includes('Ejercicio eq 2025')).every((r) => r.includes('/emitidas'))).toBe(true)
  })
  it('sin permiso, 2025 no se mira; y un permiso del año en curso no añade ejercicios', async () => {
    const m = montar({ firmas: QUIETO, libros: { emitida: [de2025(2, 20250701)] } })
    await m.pasar()
    expect(m.rutas.some((r) => r.includes('Ejercicio eq 2025'))).toBe(false)
    expect(ejerciciosConPermiso('2026-12-26', [{ ejercicio: 2026, trimestre: 2, tipos: ['emitida'] }])).toEqual([])
    expect(ejerciciosConPermiso('2026-12-26', undefined)).toEqual([])
  })
})

describe('lo que se dice de un fallo', () => {
  it('lo nuestro, tal cual; lo ajeno, sin su texto', () => {
    expect(mensajeDe(new NoSePudo('No hay conexión.'))).toBe('No hay conexión.')
    expect(mensajeDe(new Error('un NIF aquí'))).toBe('Error leyendo ERP10 (mira el registro de la función).')
    expect(mensajeDe(new Error('The signal timed out'))).toBe('ERP10 tarda demasiado en contestar.')
  })
})
