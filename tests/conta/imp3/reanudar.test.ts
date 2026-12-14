// tests/conta/imp3/reanudar.test.ts
//
// IMP3 · La importación por trozos, de punta a punta, con una base DE MENTIRA (guarda cada documento por su clave de ERP10,
// como conta_estimacion_erp10) y un .SDB hecho a mano (T11: todo inventado). Lo que se mira:
//   · cada trozo va en su llamada, y la pantalla recibe «trozo» y «siguiente» con el trozo que toca;
//   · si un trozo falla por algo que se arregla repitiendo (un tiempo agotado), la importación se PARA en ese trozo y dice qué
//     mandar para seguir; seguir desde ahí acaba la importación sin duplicar nada, y repetir un trozo tampoco duplica;
//   · si falla por algo que no se arregla repitiendo (falta una función), los libros no entran y se dice en la comprobación;
//   · una importación del mismo fichero que se quedó a medias: si es reciente, se dice; si lleva parada más de 10 minutos, se da
//     por parada y el alta sigue en la misma empresa;
//   · la pantalla (importarFichero) repite una vez la llamada que no contesta y, si vuelve a no contestar, se para en ese trozo.

import { describe, expect, it, vi } from 'vitest'
import { importador, PARADA_TRAS_MS, type Abierto, type Base, type ConsultaSdb, type Llamada, type Paso, type Pide } from '../../../supabase/functions/_shared/erp10ImportarEmpresa'

const PRE = 'E00001'
const emitida = (ANO: number, NUM: number, TOT: number) => ({ ANO, EMP: 1, ACT: 1, NUM, FEC: ANO * 10000 + 315, CLI: 1, NUMFAC: `${ANO}/1/${NUM}`, BAS1: TOT, IVA1: 0, CUO1: 0, TOT, ING: '01', IMPI1: TOT })
const TABLAS: Record<string, Record<string, unknown>[]> = {
  [`${PRE}006`]: [{ NOM: 'TITULAR DE PRUEBA', NIF: '00000000T' }],
  [`${PRE}002`]: [{ COD: 1, NOM: 'ACTIVIDAD DE EJEMPLO', EPI: '849.5', TIP: 1, GRUING: '01', GRUGAS: '01' }],
  [`${PRE}111`]: [{ COD: 1, NOM: 'CLIENTE DE EJEMPLO SA', NIF: 'A00000003' }],
  [`${PRE}010`]: [{ ANO: 2020, ACT: 1, NUM: 1, FEC: 20200210, PRO: 1, NUMFAC: 'F-1', BAS1: 40, IVA1: 21, CUO1: 8.4, TOT: 48.4, GAS: '14', IMPG1: 40 }],
  // 10 emitidas: con 3 filas por trozo, 4 trozos de emitidas (y 1 de recibidas): 5 en total.
  [`${PRE}009`]: Array.from({ length: 10 }, (_, i) => emitida(2020 + (i % 2), i + 1, 10 + i)),
}

function abrir(): Promise<Abierto> {
  const orden = (a: Record<string, unknown>, b: Record<string, unknown>) => Number(a.ANO) - Number(b.ANO) || Number(a.ACT) - Number(b.ACT) || Number(a.NUM) - Number(b.NUM)
  const c: ConsultaSdb = {
    tablas: () => Object.keys(TABLAS),
    filas: (t, cols) => (TABLAS[t] ?? []).map((r) => (cols ? Object.fromEntries(cols.filter((k) => k in r).map((k) => [k, r[k]])) : { ...r })),
    columnas: (t) => [...new Set((TABLAS[t] ?? []).flatMap((r) => Object.keys(r)))],
    cuantas: (t) => (TABLAS[t] ?? []).length,
    trozo: (t, desde, filas) => [...(TABLAS[t] ?? [])].sort(orden).slice(desde, desde + filas),
  }
  return Promise.resolve({ cab: { version: '27010', fecha: '20261214', codigo: 1, nombre: 'TITULAR DE PRUEBA', aplicacion: 'estimacion', textoAplicacion: 'SDMEST' }, c, pre: PRE, t: (n, cols) => c.filas(`${PRE}${n}`, cols), cerrar: () => {} })
}

const EMPRESA = '00000000-0000-4000-8000-0000000000e1'
const REGISTRO = '00000000-0000-4000-8000-0000000000f1'

/** La base de mentira: los documentos por su clave de ERP10 (una sola vez, como conta_estimacion_erp10). */
function baseDeMentira(opc: { falla?: (trozoLlamada: number) => string | null; aMedias?: { registro_id: string; ultimo: string } | null } = {}) {
  const guardados = new Map<string, { tipo: string; ejercicio: number; actividad: number; numero: number; fecha: string | null; total: number }>()
  const llamadas: string[] = []
  let llamadaLibros = 0
  const traer = (tipo: string, xs: { ejercicio: number; actividad: number; numero: number; fecha: string | null; total?: number | null }[]) => {
    let nuevas = 0, ya = 0
    for (const x of xs) {
      const k = `${tipo}/${x.ejercicio}/${x.actividad}/${x.numero}`
      if (guardados.has(k)) { ya++; continue }
      guardados.set(k, { tipo, ejercicio: x.ejercicio, actividad: x.actividad, numero: x.numero, fecha: x.fecha, total: Number(x.total ?? 0) }); nuevas++
    }
    return { nuevas, ya }
  }
  const base: Base = {
    servicio: async (fn, a) => {
      llamadas.push(fn)
      if (fn === 'conta_importar_empresa_erp10_alta') return { company_id: EMPRESA, run_id: '00000000-0000-4000-8000-0000000000d1', registro_id: REGISTRO }
      if (fn === 'conta_importar_empresa_erp10_terceros') return { bancos: 0, bancosSinIban: 0, terceros: 1 }
      if (fn === 'conta_importar_empresa_erp10_fin') { llamadas.push(`fin:${a.p_ok}`); return null }
      return null
    },
    usuario: async (fn, a) => {
      llamadas.push(fn)
      if (fn === 'conta_importar_empresa_erp10_actividades') return { nuevas: 0, atadas: 0, ya: 1, avisos: [], actividades: [{ numero: 1, actividad_id: 'a1' }] }
      if (fn === 'conta_modelo_traer_erp10') return { texto: 'Sin modelos 130 en el fichero.' }
      if (fn === 'conta_estimacion_traer_erp10' || fn === 'conta_estimacion_traer_erp10_ingresos') {
        const error = opc.falla?.(llamadaLibros++)
        if (error) throw new Error(error)
        if (fn === 'conta_estimacion_traer_erp10') {
          const r = traer('recibida', a.p_recibidas as never)
          return { recibidas: { nuevas: r.nuevas, casadas: 0, ya: r.ya, no_entran: 0 }, otros: { nuevos: 0, casados: 0, ya: 0, no_entran: 0 }, actividades: { documentos_sin_atar: 0 }, avisos: [] }
        }
        const r = traer('emitida', a.p_emitidas as never)
        return { emitidas: { nuevas: r.nuevas, casadas: 0, ya: r.ya, no_entran: 0 }, otros: { nuevos: 0, casados: 0, ya: 0, no_entran: 0 }, documentos_sin_atar: 0, avisos: [] }
      }
      return null
    },
    registroEs: async (r, e) => r === REGISTRO && e === EMPRESA,
    ponerRegimen: async () => {},
    documentosEnSumied: async () => [...guardados.values()].map((d) => ({ ...d, tipo: d.tipo as never })),
    clavesAsientos: async () => new Set(),
    avance: async () => {},
    aMedias: async () => opc.aMedias ?? null,
  }
  return { base, guardados, llamadas }
}

/** Encadena las llamadas como la pantalla, desde `pide`, hasta el final o hasta que se pare. */
async function encadenar(imp: ReturnType<typeof importador>, pide: Pide | { fase: 'alta' }) {
  const pasos: Paso[] = []
  let p: Llamada | null = { fase: pide.fase, desde: 0, trozo: 'trozo' in pide ? pide.trozo ?? 0 : 0, estado: 'estado' in pide ? pide.estado : null }
  let parado: Extract<Paso, { fase: 'parado' }> | null = null
  for (let i = 0; p && i < 50; i++) {
    let sig: Llamada | null = null
    await imp.importarUno('ESTE00001.zip', new Uint8Array(), p, (x) => {
      pasos.push(x)
      if (x.fase === 'siguiente') sig = { fase: x.siguiente, desde: x.desde ?? 0, trozo: x.trozo ?? 0, estado: x.estado }
      if (x.fase === 'parado') parado = x
    })
    p = sig
  }
  return { pasos, parado: parado as Extract<Paso, { fase: 'parado' }> | null, fin: pasos.find((x) => x.fase === 'fin') as Extract<Paso, { fase: 'fin' }> | undefined }
}

const ctx = { cuenta: '00000000-0000-4000-8000-0000000000c1', usuarioId: '00000000-0000-4000-8000-0000000000b1', quien: 'Prueba', abrir, filasPorTrozo: 3 }

describe('IMP3 · la importación por trozos', () => {
  it('cada trozo en su llamada, con su texto; al final todo entra una vez y cuadra', async () => {
    const { base, guardados } = baseDeMentira()
    const r = await encadenar(importador(base, ctx), { fase: 'alta' })
    const trozos = r.pasos.filter((p) => p.fase === 'trozo') as Extract<Paso, { fase: 'trozo' }>[]
    expect(trozos.map((p) => p.texto)).toEqual([
      // En el orden de la clave (año, actividad, número): primero las cinco de 2020 y luego las de 2021.
      'Facturas recibidas de 2020 · trozo 1 de 5', 'Facturas emitidas de 2020 · trozo 2 de 5', 'Facturas emitidas de 2020 a 2021 · trozo 3 de 5',
      'Facturas emitidas de 2021 · trozo 4 de 5', 'Facturas emitidas de 2021 · trozo 5 de 5',
    ])
    expect(guardados.size).toBe(11)
    expect(r.fin?.resultado.ok).toBe(true)
    expect(r.fin?.resultado.comprobacion?.libros?.cuadra).toBe(true)
    expect(r.fin?.resultado.texto).toContain('10 emitidas · 145,00 €, igual que en ERP10')
  })

  it('un trozo que agota el tiempo PARA la importación ahí; seguir desde ahí acaba sin duplicar', async () => {
    // La 3.ª llamada de libros (trozo 3: emitidas) falla con un tiempo agotado.
    const { base, guardados, llamadas } = baseDeMentira({ falla: (n) => (n === 2 ? 'canceling statement due to statement timeout' : null) })
    const imp = importador(base, ctx)
    const a = await encadenar(imp, { fase: 'alta' })
    expect(a.fin).toBeUndefined()
    expect(a.parado?.texto).toBe('Se ha parado en «Facturas emitidas de 2020 a 2021 · trozo 3 de 5» (canceling statement due to statement timeout). Lo ya importado se queda y no se duplica: pulsa «Importar» para seguir desde ahí.')
    expect(a.parado?.reanudar).toMatchObject({ fase: 'libros', trozo: 2 })
    expect(llamadas).not.toContain('fin:false') // no se da por fallida: se sigue
    const antes = guardados.size
    expect(antes).toBe(4) // la recibida y el primer trozo de emitidas
    const b = await encadenar(imp, a.parado!.reanudar)
    expect(b.fin?.resultado.ok).toBe(true)
    expect(guardados.size).toBe(11)
    expect(b.fin?.resultado.comprobacion?.libros?.cuadra).toBe(true)
    // Repetir un trozo ya hecho (la pantalla lo repite si no contestó) no duplica: dice que ya estaba.
    const c = await encadenar(imp, { fase: 'libros', trozo: 1, estado: a.parado!.reanudar.estado })
    expect(guardados.size).toBe(11)
    expect(c.fin?.resultado.ok).toBe(true)
  })

  it('un fallo que no se arregla repitiendo: los libros no entran y lo dice la comprobación', async () => {
    const { base } = baseDeMentira({ falla: () => 'function public.conta_estimacion_traer_erp10 does not exist' })
    const r = await encadenar(importador(base, ctx), { fase: 'alta' })
    expect(r.parado).toBeNull()
    expect(r.fin?.resultado.comprobacion?.cuadra).toBe(false)
    expect(r.fin?.resultado.texto).toContain('Los libros no han entrado: Sumied aún no está preparado para traer los libros de esta empresa: avísanos')
  })

  it('el mismo fichero a medias: si es reciente, se dice; si lleva más de 10 minutos parado, se sigue en la misma empresa', async () => {
    const ahora = Date.parse('2026-12-14T14:00:00Z')
    const reciente = baseDeMentira({ aMedias: { registro_id: 'r0', ultimo: new Date(ahora - 60_000).toISOString() } })
    const a = await encadenar(importador(reciente.base, { ...ctx, ahora: () => ahora }), { fase: 'alta' })
    expect(a.fin?.resultado.ok).toBe(false)
    expect(a.fin?.resultado.texto).toMatch(/^Esta empresa se está importando ahora mismo \(lo último, a las 14:59\)/)
    expect(reciente.llamadas).not.toContain('conta_importar_empresa_erp10_alta')

    const vieja = baseDeMentira({ aMedias: { registro_id: 'r0', ultimo: new Date(ahora - PARADA_TRAS_MS - 1000).toISOString() } })
    const b = await encadenar(importador(vieja.base, { ...ctx, ahora: () => ahora }), { fase: 'alta' })
    expect(vieja.llamadas.slice(0, 3)).toEqual(['conta_importar_empresa_erp10_fin', 'fin:false', 'conta_importar_empresa_erp10_alta'])
    expect(b.fin?.resultado.ok).toBe(true)
  })
})

// ── La pantalla: repetir una vez lo que no contesta y, si no, pararse en ese trozo ────────────────────────────────────

const invoke = vi.fn()
vi.mock('@/lib/supabase', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }))
vi.mock('@/modules/conta/services/bd', () => ({ tabla: () => ({}) }))

const sse = (pasos: unknown[]) => ({ data: new Response(pasos.map((p) => `data: ${JSON.stringify(p)}\n\n`).join('')), error: null })
const campos = (f: FormData) => ({ fase: f.get('fase'), trozo: f.get('trozo') })

describe('IMP3 · la pantalla encadena, repite y se para', () => {
  it('repite una vez la llamada que no contesta y, si vuelve a no contestar, para en ese trozo con lo que hay que mandar', async () => {
    const { importarFichero } = await import('@/modules/conta/services/importarEmpresaService')
    const estado = { company_id: EMPRESA, registro_id: REGISTRO }
    const vistas: unknown[] = []
    invoke.mockReset()
    invoke
      .mockImplementationOnce(async (_n: string, o: { body: FormData }) => { vistas.push(campos(o.body)); return sse([{ fichero: 'E.zip', fase: 'siguiente', siguiente: 'libros', trozo: 0, estado }]) })
      .mockImplementationOnce(async (_n: string, o: { body: FormData }) => { vistas.push(campos(o.body)); return sse([{ fichero: 'E.zip', fase: 'trozo', trozo: 0, trozos: 2, texto: 'Facturas emitidas de 2019 · trozo 1 de 2' }, { fichero: 'E.zip', fase: 'siguiente', siguiente: 'libros', trozo: 1, estado }]) })
      // El trozo 2: la función se cae dos veces (sin decir nada).
      .mockImplementationOnce(async (_n: string, o: { body: FormData }) => { vistas.push(campos(o.body)); return { data: null, error: new Error('546') } })
      .mockImplementationOnce(async (_n: string, o: { body: FormData }) => { vistas.push(campos(o.body)); return sse([]) })
    const pasos: Paso[] = []
    const f = new File([new Uint8Array([1])], 'E.zip')
    const r = await importarFichero('00000000-0000-4000-8000-0000000000c1', f, (p) => pasos.push(p as never))
    expect(vistas).toEqual([{ fase: 'alta', trozo: null }, { fase: 'libros', trozo: '0' }, { fase: 'libros', trozo: '1' }, { fase: 'libros', trozo: '1' }])
    expect(r).toMatchObject({ fase: 'libros', trozo: 1, estado })
    const parado = pasos.find((p) => p.fase === 'parado') as Extract<Paso, { fase: 'parado' }>
    expect(parado.texto).toBe('Se ha parado en «trozo 2 de los libros» (la función no ha contestado). Lo ya importado se queda y no se duplica: pulsa «Importar» para seguir desde ahí.')
    expect(pasos.some((p) => p.fase === 'fin')).toBe(false)

    // «Importar» otra vez: sigue desde ese trozo (no vuelve a dar de alta).
    invoke.mockReset()
    invoke
      .mockImplementationOnce(async (_n: string, o: { body: FormData }) => { vistas.push(campos(o.body)); return sse([{ fichero: 'E.zip', fase: 'siguiente', siguiente: 'fin', estado }]) })
      .mockImplementationOnce(async (_n: string, o: { body: FormData }) => { vistas.push(campos(o.body)); return sse([{ fichero: 'E.zip', fase: 'fin', resultado: { fichero: 'E.zip', ok: true, texto: 'Hecho' } }]) })
    const r2 = await importarFichero('00000000-0000-4000-8000-0000000000c1', f, () => {}, r)
    expect(r2).toBeNull()
    expect(vistas.slice(4)).toEqual([{ fase: 'libros', trozo: '1' }, { fase: 'fin', trozo: null }])
  })

  it('si cae el alta, no hay nada que seguir: lo dice y pide volver a importarla', async () => {
    const { importarFichero } = await import('@/modules/conta/services/importarEmpresaService')
    invoke.mockReset()
    invoke.mockResolvedValue({ data: null, error: new Error('546') })
    const pasos: Paso[] = []
    const r = await importarFichero('00000000-0000-4000-8000-0000000000c1', new File([new Uint8Array([1])], 'E.zip'), (p) => pasos.push(p as never))
    expect(r).toBeNull()
    expect(invoke).toHaveBeenCalledTimes(2)
    expect((pasos.at(-1) as Extract<Paso, { fase: 'fin' }>).resultado.texto).toBe('Se ha parado al dar de alta la empresa (la función no ha contestado). Vuelve a importarla dentro de unos minutos: no se duplica nada.')
  })
})
