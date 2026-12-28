// tests/unit/modules/conta/laboral/erp10LaboralNominas.test.ts
//
// LAB3g · Las nóminas anteriores por la conexión con el laboral de Cegid (_shared/erp10LaboralNominas.ts), contra un DOBLE de la API con
// respuestas inventadas según su Swagger: nunca contra Cegid. Un mes entra entero o no entra, y ningún fallo lleva datos de nadie.

import { describe, expect, it } from 'vitest'
import { ClienteDiezNom } from '../../../../../supabase/functions/_shared/erp10Laboral'
import {
  FalloNuestro, mesesConNominas, nominasDelMes, pdfDeNomina, pintaAlgo, sinDatos, textoDeRespuesta, trabajadoresDe, vuelta, type Fuera, type NominaLeida,
} from '../../../../../supabase/functions/_shared/erp10LaboralNominas'

type R = { status?: number; body?: unknown }
const claves = { client_id: 'id', client_secret: 'secreto', username: 'usuario', password: 'clave' }
const sobre = (filas: unknown[], total = filas.length) => ({ body: { resultadosTotales: total, datos: [filas] } })
/** Contesta por ruta; la primera que encaja. Lo que no está, 500. */
function api(rutas: [string | RegExp, R | ((ruta: string) => R)][]) {
  const pedidas: string[] = []
  const c = new ClienteDiezNom({
    claves, codigoEmpresa: 9001,
    fetch: async (url) => {
      const ruta = url.replace('https://apinom.diezsoftware.com', '')
      if (ruta === '/api/Auth/login') return { status: 200, text: async () => '{"auth_token":"T"}' }
      pedidas.push(ruta)
      const hay = rutas.find(([p]) => (typeof p === 'string' ? ruta === p : p.test(ruta)))?.[1]
      const r = typeof hay === 'function' ? hay(ruta) : hay ?? { status: 500, body: 'x' }
      return { status: r.status ?? 200, text: async () => (r.body === undefined ? '' : typeof r.body === 'string' ? r.body : JSON.stringify(r.body)) }
    },
  })
  return { c, pedidas }
}
const nomina = (t: number, k: number, extra: Record<string, unknown> = {}) => ({
  ano: 2026, mes: 5, codigoTrabajador: t, codigoContratacionTrabajador: k, primerDiaNominaMes: 1, ultimoDiaNominaMes: 31, totalDevengado: 1000.005, totalDeducciones: 160,
  importeLiquido: 840, prorratasPagas: 0, pagada: true, importeSSocialEmpresa: 300, importeSSocialTrabajador: 60, baseIrpf: 1000, porcIrpf: 10, cuotaIrpf: 100, liquidacion: false, ...extra,
})
const MES = '/api/Payroll/getListadoNominas/9001/2026/5'
const LITE = '/api/Employees/getEmpleadosLITE?empresa=9001'
const TOTALES = '/api/Payroll/totalNominas/9001'
const PDF = btoa('%PDF-1.4 inventado')

describe('LAB3g · un mes de nóminas', () => {
  it('numera los recibos de cada trabajador, la mensual antes que la liquidación, y pone su NIF', async () => {
    const { c } = api([[MES, sobre([nomina(7, 2, { liquidacion: true }), nomina(8, 1), nomina(7, 2), nomina(7, 1)])]])
    const n = await nominasDelMes(c, 9001, 2026, 5, new Map([[7, '00000007F']]))
    expect(n.map((x) => [x.trabajador, x.contrato, x.recibo, x.liquidacion, x.nif])).toEqual([
      [7, 1, 1, false, '00000007F'], [7, 2, 2, false, '00000007F'], [7, 2, 3, true, '00000007F'], [8, 1, 1, false, null]])
    expect(n[0]).toMatchObject({ desde: '2026-05-01', hasta: '2026-05-31', devengado: 1000.01, ss_trabajador: 60, irpf: 100 })
  })
  it('un importe que no viene es null, no cero; y unas fechas al revés no se guardan', async () => {
    const { c } = api([[MES, sobre([nomina(7, 1, { cuotaIrpf: null, baseIrpf: undefined, porcIrpf: 0, primerDiaNominaMes: 20, ultimoDiaNominaMes: 5 })])]])
    expect((await nominasDelMes(c, 9001, 2026, 5, new Map()))[0]).toMatchObject({ irpf: null, base_irpf: null, pct_irpf: 0, desde: null, hasta: null })
  })
  it('el primer y el último día son el número del día en ese mes; uno que no existe no se guarda', async () => {
    const dias = async (primero: unknown, ultimo: unknown) => {
      const [n] = await nominasDelMes(api([[MES, sobre([nomina(7, 1, { primerDiaNominaMes: primero, ultimoDiaNominaMes: ultimo })])]]).c, 9001, 2026, 5, new Map())
      return [n.desde, n.hasta]
    }
    expect(await dias(9, 31)).toEqual(['2026-05-09', '2026-05-31'])
    expect(await dias(20260501, 20260531)).toEqual(['2026-05-01', '2026-05-31'])
    for (const [a, b] of [[0, 0], [1, 32], [null, 31]]) expect(await dias(a, b)).toEqual([null, null])
    const feb = api([['/api/Payroll/getListadoNominas/9001/2026/2', sobre([nomina(7, 1, { mes: 2 })])]])
    expect((await nominasDelMes(feb.c, 9001, 2026, 2, new Map()))[0].hasta).toBeNull()
  })
  it('por páginas, entero; si falta o se repite alguna, falla', async () => {
    const todas = [nomina(1, 1), nomina(2, 1), nomina(3, 1)]
    const bien = api([[MES, sobre(todas.slice(0, 2), 3)], [/\$skip=0/, sobre(todas.slice(0, 2), 3)], [/\$skip=2/, sobre(todas.slice(2), 3)]])
    expect(await nominasDelMes(bien.c, 9001, 2026, 5, new Map())).toHaveLength(3)
    expect(bien.pedidas[1]).toContain('$orderby=codigoTrabajador,codigoContratacionTrabajador')
    const repite = api([[MES, sobre(todas.slice(0, 2), 3)], [/\$skip=0/, sobre(todas.slice(0, 2), 3)], [/\$skip=2/, sobre(todas.slice(0, 1), 3)]])
    await expect(nominasDelMes(repite.c, 9001, 2026, 5, new Map())).rejects.toThrow('No se guarda a medias')
    const corta = api([[MES, sobre(todas.slice(0, 2), 3)], [/\$skip=0/, sobre(todas.slice(0, 2), 3)], [/\$skip=2/, sobre([], 3)]])
    await expect(nominasDelMes(corta.c, 9001, 2026, 5, new Map())).rejects.toThrow('No se guarda a medias')
  })
  it('si da menos de las que decía la lista de meses, falla', async () => {
    await expect(nominasDelMes(api([[MES, { status: 204 }]]).c, 9001, 2026, 5, new Map(), 2)).rejects.toThrow('tiene 2 nóminas y ha dado 0')
  })
  it('si contesta con otro mes, sin trabajador o sin total, falla', async () => {
    for (const r of [sobre([nomina(1, 1, { mes: 4 })]), sobre([nomina(0, 1)]), { body: { datos: [[nomina(1, 1)]] } }, { body: [1] }]) {
      await expect(nominasDelMes(api([[MES, r]]).c, 9001, 2026, 5, new Map())).rejects.toThrow()
    }
  })
})

describe('LAB3g · qué meses hay', () => {
  const tot = (anio: number, mes: number, nominas = 3) => ({ anio, mes, nominas })
  it('con tres años o más solo pregunta por el anterior, y los meses sin nóminas no cuentan', async () => {
    const { c, pedidas } = api([[TOTALES, sobre([tot(2024, 3), tot(2025, 12), tot(2026, 1), tot(2026, 2, 0)])], [/anio=2023/, { status: 204 }]])
    expect(await mesesConNominas(c, 9001, 2019, '2026-12-28')).toEqual([tot(2026, 1), tot(2025, 12), tot(2024, 3)])
    expect(pedidas).toEqual([TOTALES, `${TOTALES}?anio=2023`])
  })
  it('si el anterior también tiene, pregunta por todos', async () => {
    const { c, pedidas } = api([[TOTALES, sobre([tot(2024, 3), tot(2025, 12), tot(2026, 1)])], [/anio=2023/, sobre([tot(2023, 5)])], [/anio=20/, { status: 204 }]])
    expect(await mesesConNominas(c, 9001, 2021, '2026-12-28')).toHaveLength(4)
    expect(pedidas.slice(1).map((p) => p.slice(-4))).toEqual(['2023', '2022', '2021'])
  })
  it('si solo da el año actual y hay gente de antes, pregunta año a año', async () => {
    const { c, pedidas } = api([[TOTALES, sobre([tot(2026, 1)])], [/anio=2024/, sobre([tot(2024, 7)])], [/anio=2025/, { status: 204 }]])
    expect(await mesesConNominas(c, 9001, 2024, '2026-12-28')).toEqual([tot(2026, 1), tot(2024, 7)])
    expect(pedidas).toEqual([TOTALES, `${TOTALES}?anio=2025`, `${TOTALES}?anio=2024`])
  })
  it('si le piden un año y contesta con otro, falla', async () => {
    const { c } = api([[TOTALES, sobre([tot(2026, 1)])], [/anio=2025/, sobre([tot(2026, 1)])]])
    await expect(mesesConNominas(c, 9001, 2025, '2026-12-28')).rejects.toThrow('ha contestado con las de 2026')
  })
  it('de los trabajadores, su NIF limpio y el alta más antigua', async () => {
    const { c } = api([[LITE, sobre([{ codigo: 7, nif: '00000007-f', fechaAlta: 20240301 }, { codigo: 8, nif: '0', fechaAlta: 0 }])]])
    expect(await trabajadoresDe(c, 9001, '2026-12-28')).toEqual({ nifs: new Map([[7, '00000007F']]), total: 2, primerAnio: 2024 })
  })
  it('si contesta con otra empresa, no sigue', async () => {
    const { c } = api([[/getEmpresa/, { body: { codigo: 9002 } }], [LITE, sobre([])]])
    await expect(trabajadoresDe(c, 9001, '2026-12-28')).rejects.toThrow('ha contestado con la 9002')
  })
})

describe('LAB3g · el PDF', () => {
  const n = { anio: 2026, mes: 5, trabajador: 7, contrato: 1 }
  const RUTA = '/api/Payroll/getPDFNomina/2026/5/7/9001/1'
  it('en base64, suelto o entre comillas, o como bytes', async () => {
    for (const body of [PDF, JSON.stringify(PDF), [...'%PDF-1.4 inventado'].map((x) => x.charCodeAt(0))]) {
      expect(new TextDecoder().decode(await pdfDeNomina(api([[RUTA, { body }]]).c, 9001, n))).toBe('%PDF-1.4 inventado')
    }
  })
  it('en crudo no se rompe: pasa por base64', () => {
    const crudo = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0xff, 0x00, 0x9c])
    expect(Uint8Array.from(atob(textoDeRespuesta(crudo)), (c) => c.charCodeAt(0))).toEqual(crudo)
    expect(textoDeRespuesta(new TextEncoder().encode('{"a":"ñ"}'))).toBe('{"a":"ñ"}')
  })
  const conFlujo = async (dentro: string, cabecera = '/Filter /FlateDecode') => {
    const z = new Uint8Array(await new Response(new Blob([dentro]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer())
    const t = new TextEncoder()
    return Uint8Array.from([...t.encode(`%PDF-1.4\n4 0 obj\n<< ${cabecera} /Length ${z.length} >>\nstream\r\n`), ...z, ...t.encode('\r\nendstream\nendobj\n')])
  }
  it('uno en blanco no se da por bueno; si no se puede mirar por dentro, sí', async () => {
    expect(await pintaAlgo(await conFlujo('BT /F1 9 Tf (Inventado) Tj ET'))).toBe(true)
    expect(await pintaAlgo(await conFlujo('BT /F1 9 Tf <0A0B> Tj ET'))).toBe(true)
    expect(await pintaAlgo(await conFlujo('10 20 30 40 50 60 c f'))).toBe(true)
    expect(await pintaAlgo(await conFlujo('nada', '/Subtype /Image /Filter /DCTDecode'))).toBe(true)
    expect(await pintaAlgo(await conFlujo('nada', '/Filter /LZWDecode'))).toBe(true)
    expect(await pintaAlgo(new TextEncoder().encode('%PDF-1.4 inventado'))).toBe(true)
    const blanco = await conFlujo('q 0 0 595 842 re W n Q')
    expect(await pintaAlgo(blanco)).toBe(false)
    await expect(pdfDeNomina(api([[RUTA, { body: textoDeRespuesta(blanco) }]]).c, 9001, n)).rejects.toThrow('en blanco')
  })
  it('lo que no es un PDF, falla', async () => {
    for (const r of [{ status: 204 }, { body: 'no hay' }, { body: btoa('otra cosa') }, { body: {} }]) {
      await expect(pdfDeNomina(api([[RUTA, r]]).c, 9001, n)).rejects.toThrow('no ha dado un PDF')
    }
  })
})

describe('LAB3g · una vuelta', () => {
  function fuera(o: { meses?: number[]; pdf?: number[]; alGuardar?: () => void } = {}) {
    const hecho: string[] = []
    const f: Fuera = {
      guardarIndice: async (t, m) => { hecho.push(`indice ${t}/${m.length}`) },
      falta: async () => ({ meses: (o.meses ?? []).map((mes) => ({ anio: 2026, mes, nominas: 1 })), pdf: (o.pdf ?? []).map((trabajador) => ({ anio: 2026, mes: 5, trabajador, contrato: 1 })) }),
      guardarMes: async (a, m, filas: NominaLeida[]) => { o.alGuardar?.(); hecho.push(`mes ${m}/${a}: ${filas.length}`); return { guardadas: filas.length, sin_persona: 0, sin_nif: 0 } },
      mesFallido: async (a, m, p) => { hecho.push(`falla ${m}/${a}: ${p}`) },
      guardarPdf: async (n) => { hecho.push(`pdf ${n.trabajador}`) },
      pdfFallido: async (n, p) => { hecho.push(`sin pdf ${n.trabajador}: ${p}`) },
    }
    return { f, hecho }
  }
  const lite: [string, R] = [LITE, sobre([{ codigo: 7, nif: '00000007F', fechaAlta: 20260101 }])]
  const o = { empresa: 9001, indice: false, hoy: '2026-12-28', queda: () => true }

  it('mira los meses, los lee y pide los PDF; el mes que falla se apunta y se sigue', async () => {
    const { f, hecho } = fuera({ meses: [6, 5], pdf: [7] })
    const { c } = api([lite, [TOTALES, sobre([{ anio: 2026, mes: 5, nominas: 1 }])], [MES, sobre([nomina(7, 1)])], [/getListadoNominas/, { status: 500, body: '{"error":"NIF 00000007F"}' }], [/getPDFNomina/, { body: PDF }]])
    const v = await vuelta(c, { ...o, indice: true }, f)
    expect(hecho).toEqual(['indice 1/1', 'falla 6/2026: Cegid no ha dado la lectura (500).', 'mes 5/2026: 1', 'pdf 7'])
    expect(v).toMatchObject({ meses: 1, nominas: 1, pdf: 1, fallos: 1, acabada: true, fallo: null })
  })
  it('sin tiempo, para y no se da por acabada', async () => {
    const { f, hecho } = fuera({ meses: [5] })
    expect(await vuelta(api([lite]).c, { ...o, queda: () => false }, f)).toMatchObject({ acabada: false, fallo: null, meses: 0 })
    expect(hecho).toEqual([])
  })
  it('tres fallos seguidos, o el servidor caído, paran la empresa', async () => {
    const tres = fuera({ pdf: [1, 2, 3, 4] })
    expect((await vuelta(api([lite, [/getPDFNomina/, { status: 404, body: 'x' }]]).c, o, tres.f)).fallo).toContain('404')
    expect(tres.hecho).toHaveLength(3)
    const caido = fuera({ pdf: [1, 2] })
    expect((await vuelta(api([lite, [/getPDFNomina/, { status: 503, body: '<html>' }]]).c, o, caido.f)).fallo).toContain('no está disponible')
    expect(caido.hecho).toEqual([])
  })
  it('las que no tienen PDF no paran a las demás', async () => {
    const { f, hecho } = fuera({ pdf: [1, 2, 3, 4] })
    const { c } = api([lite, [/getPDFNomina\/2026\/5\/4\//, { body: PDF }], [/getPDFNomina/, { status: 204 }]])
    expect(await vuelta(c, o, f)).toMatchObject({ pdf: 1, fallos: 3, acabada: true, fallo: null })
    expect(hecho).toHaveLength(4)
  })
  it('un 500 en el PDF es de esa nómina: se sigue con las demás y la empresa no queda como fallida', async () => {
    const { f, hecho } = fuera({ pdf: [1, 2, 3, 4, 5] })
    const { c } = api([lite, [/getPDFNomina\/2026\/5\/5\//, { body: PDF }], [/getPDFNomina/, { status: 500, body: '{"error":"x"}' }]])
    expect(await vuelta(c, o, f)).toMatchObject({ pdf: 1, fallos: 4, acabada: true, fallo: null })
    expect(hecho[0]).toBe('sin pdf 1: Cegid no ha podido hacer el PDF de esa nómina (500).')
  })
  it('un fallo al guardar es nuestro: para, y no se le echa a Cegid', async () => {
    const { f } = fuera({ meses: [5], alGuardar: () => { throw new FalloNuestro('Sumied no ha podido guardar.') } })
    expect(await vuelta(api([lite, [MES, sobre([nomina(7, 1)])]]).c, o, f)).toMatchObject({ fallo: 'Sumied no ha podido guardar.', fallos: 0, meses: 0 })
  })
  it('sin entrar no se lee nada', async () => {
    const c = new ClienteDiezNom({ claves, codigoEmpresa: 9001, fetch: async () => ({ status: 400, text: async () => '{"error":"invalid_client"}' }) })
    const { f, hecho } = fuera({ meses: [5] })
    expect((await vuelta(c, { ...o, indice: true }, f)).fallo).toBeTruthy()
    expect(hecho).toEqual([])
  })
})

describe('LAB3h · el motivo de Cegid, para el registro', () => {
  it('sin números, nombres, correos ni nada entrecomillado', () => {
    const t = sinDatos('{"message":"Object reference not set to an instance of an object. Persona Inventada Uno, 00000007F, \'PERSONA INVENTADA\' a@b.example 1.234,56"}')
    expect(t).toContain('Object reference not set to an instance of an object')
    for (const x of ['Inventada', 'INVENTADA', '00000007F', 'a@b', '234', '56']) expect(t).not.toContain(x)
    expect(sinDatos('x'.repeat(900))).toHaveLength(300)
  })
})
