// tests/conta/alt7c2/causaDe.test.ts
// ALT7c2 · causaDe (catálogo cerrado de causas, §6), la marca «en prueba» que hacerAlta pasa a ALT2 y la edge de la noche (solo GET a ERP10).
// Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { causaDe, causaDeError, causaDeFreno } from '../../../supabase/functions/_shared/erp10AltaCausa'
import { hacerAlta, type ContextoAlta, type SalidaAlta } from '../../../supabase/functions/_shared/erp10AltaHacer'

// El mismo catálogo que valida la base (conta_alta_bloque_item_causa_ck).
const CATALOGO = /^(erp10_claves|cuenta_demo|ok_sin_permiso|sin_cron_secret|base_caida|erp10_tarde|erp10_5xx|erp10_repetidas|erp10_no_existe|cortada|ya_en_sumied|nif_en_cuenta|territorio|modalidad_600k|modulos|cambio_desde_ok|propuesta_[a-z0-9_]+|alta_[0-9a-z]{5}|traer_(recibidas|ingresos|bienes)_[0-9a-z]{5}|cuadre_[a-z_]+)$/
const PASO_NO = { ok: false, n: 0 }
const PASO_OK = { ok: true, n: 3 }
const salida = (status: number, body: Record<string, unknown>, pasos: Partial<Record<'alta' | 'recibidas' | 'ingresos' | 'bienes', { ok: boolean; n: number; sqlstate?: string; http?: number }>> = {}): SalidaAlta => ({
  status, body,
  resultado: { company_id: null, pasos: { alta: PASO_NO, recibidas: PASO_NO, ingresos: PASO_NO, bienes: PASO_NO, ...pasos }, frenosPropuesta: [], avisos: [] },
})
const todoOk = { alta: PASO_OK, recibidas: PASO_OK, ingresos: PASO_OK, bienes: PASO_OK }

describe('causaDe', () => {
  it('todo hecho: ok', () => {
    expect(causaDe(salida(200, { ok: true }, todoOk))).toEqual({ tipo: 'ok' })
  })

  it('los frenos de la propuesta: lo que necesita una persona se salta; lo demás cuenta', () => {
    const casos: [string, string, string][] = [
      ['Ya está: 9301 es Fulano.', 'saltado', 'ya_en_sumied'],
      ['El NIF ya está en una empresa de la cuenta (Mengano). ¿Es esta? Atarla al código 9301.', 'saltado', 'nif_en_cuenta'],
      ['Está en módulos en ERP10; Sumied aún no lleva módulos (131 ni IVA simplificado).', 'saltado', 'modulos'],
      ['ERP10 trae un tipo de contabilidad que Sumied no conoce (7).', 'fallo', 'propuesta_tipo_contabilidad'],
      ['ERP10 no da el CIF de la empresa.', 'fallo', 'propuesta_sin_cif'],
      ['ERP10 no trae ninguna actividad.', 'fallo', 'propuesta_sin_actividad'],
      ['La actividad 2: el epígrafe no está en el catálogo.', 'fallo', 'propuesta_iae'],
      ['Algo que nadie previó.', 'fallo', 'propuesta_otro'],
    ]
    for (const [freno, tipo, causa] of casos) {
      const v = causaDeFreno(freno)
      expect([v.tipo, 'causa' in v ? v.causa : '']).toEqual([tipo, causa])
    }
    // Con varios frenos manda el que necesita una persona.
    const v = causaDe(salida(409, { error: 'x', frenos: ['ERP10 no da el CIF de la empresa.', 'Está en módulos en ERP10; Sumied aún no lleva módulos (131 ni IVA simplificado).'] }))
    expect(v).toMatchObject({ tipo: 'saltado', causa: 'modulos' })
  })

  it('modalidad de más de 600.000 € y territorio sin IVA: saltados', () => {
    expect(causaDe(salida(409, { error: 'Más de 600.000 € de cifra de negocios el año anterior: la modalidad es la normal.' }))).toMatchObject({ tipo: 'saltado', causa: 'modalidad_600k' })
    expect(causaDe(salida(409, { error: 'x', pideTerritorio: true }))).toMatchObject({ tipo: 'saltado', causa: 'territorio' })
  })

  it('lecturas de ERP10: tarde, 5xx y 400 (LOTE22) pasajeros; no existe, repetidas y claves fijos', () => {
    expect(causaDe(salida(504, { error: 'ERP10 tarda más de 2 minutos' }))).toMatchObject({ tipo: 'fallo', causa: 'erp10_tarde', pasajero: true })
    expect(causaDe(salida(502, { error: 'ERP10 contesta 503 al leer la empresa 9301: ¿es el código correcto?' }))).toMatchObject({ causa: 'erp10_5xx', pasajero: true })
    expect(causaDe(salida(502, { error: 'ERP10 contesta 429 al leer la empresa 9301: ¿es el código correcto?' }))).toMatchObject({ causa: 'erp10_5xx', pasajero: true })
    expect(causaDe(salida(502, { error: 'ERP10 contesta 404 al leer la empresa 9301: ¿es el código correcto?' }))).toMatchObject({ causa: 'erp10_no_existe', pasajero: false })
    expect(causaDe(salida(502, { error: 'ERP10 contesta 400 al leer la empresa 9301: ¿es el código correcto?' }))).toMatchObject({ causa: 'erp10_5xx', pasajero: true })
    expect(causaDe(salida(502, { error: 'ERP10 ha dado filas repetidas al paginar (así que puede faltar alguna): no se ha traído nada. Vuelve a intentarlo.' }))).toMatchObject({ causa: 'erp10_repetidas', pasajero: false })
    expect(causaDe(salida(502, { error: 'ERP10 contesta 401 al leer la empresa 9301: ¿es el código correcto?' }))).toMatchObject({ causa: 'erp10_claves' })
  })

  it('el alta: 42501 es de lote; otro SQLSTATE, alta_<sqlstate>; 57014 pasajero; frenos 1 y 2 de ALT2 saltados', () => {
    expect(causaDe(salida(403, { error: 'No se ha dado de alta: x' }, { alta: { ok: false, n: 0, sqlstate: '42501' } }))).toMatchObject({ causa: 'ok_sin_permiso', pasajero: false })
    expect(causaDe(salida(409, { error: 'x' }, { alta: { ok: false, n: 0, sqlstate: '23505' } }))).toMatchObject({ causa: 'alta_23505', pasajero: false })
    expect(causaDe(salida(409, { error: 'x' }, { alta: { ok: false, n: 0, sqlstate: '57014' } }))).toMatchObject({ causa: 'alta_57014', pasajero: true })
    expect(causaDe(salida(409, { error: 'x', freno: 1 }))).toMatchObject({ tipo: 'saltado', causa: 'ya_en_sumied' })
    expect(causaDe(salida(409, { error: 'x', freno: 2 }))).toMatchObject({ tipo: 'saltado', causa: 'nif_en_cuenta' })
  })

  it('un paso de traer que falla con el alta hecha: traer_<paso>_<sqlstate>; por HTTP de ERP10, su causa', () => {
    expect(causaDe(salida(200, { ok: true }, { ...todoOk, ingresos: { ok: false, n: 0, sqlstate: '22P02' } }))).toMatchObject({ causa: 'traer_ingresos_22p02', pasajero: false })
    expect(causaDe(salida(200, { ok: true }, { ...todoOk, recibidas: { ok: false, n: 0, sqlstate: '57014' } }))).toMatchObject({ causa: 'traer_recibidas_57014', pasajero: true })
    expect(causaDe(salida(200, { ok: true }, { ...todoOk, bienes: { ok: false, n: 0, http: 503 } }))).toMatchObject({ causa: 'erp10_5xx', pasajero: true })
    expect(causaDe(salida(200, { ok: true }, { ...todoOk, bienes: { ok: false, n: 0 } }))).toMatchObject({ causa: 'traer_bienes_00000', pasajero: false })
  })

  it('los errores lanzados: claves, red, HTTP y SQL', () => {
    expect(causaDeError(Object.assign(new Error('Faltan las claves de ERP10: escríbelas'), { name: 'FrenoErp10' }))).toMatchObject({ causa: 'erp10_claves', pasajero: false })
    expect(causaDeError(Object.assign(new Error('x'), { name: 'ErrorErp10', status: 503 }))).toMatchObject({ causa: 'erp10_5xx', pasajero: true })
    expect(causaDeError(new TypeError('fetch failed'))).toMatchObject({ causa: 'erp10_tarde', pasajero: true })
    expect(causaDeError(Object.assign(new Error('x'), { code: '08006' }))).toMatchObject({ causa: 'base_caida' })
  })

  it('NUNCA devuelve el texto del error ni nada fuera del catálogo; el texto no lleva NIF ni nombres', () => {
    const todos = [
      causaDe(salida(409, { error: 'Ya está: 9301 es Ficticia Uno, X1234567L.', frenos: ['Ya está: 9301 es Ficticia Uno, X1234567L.'] })),
      causaDe(salida(502, { error: 'ERP10 contesta 500 al leer la empresa 9301: Ficticia Uno' })),
      causaDeError(new Error('secreto-que-no-debe-salir X1234567L')),
      causaDe(salida(200, { ok: true }, { ...todoOk, ingresos: { ok: false, n: 0, sqlstate: '22P02' } })),
    ]
    for (const v of todos) {
      expect(v.tipo).not.toBe('ok')
      if (v.tipo === 'ok') continue
      expect(v.causa).toMatch(CATALOGO)
      expect(v.texto.length).toBeLessThanOrEqual(300)
      expect(v.texto).not.toMatch(/X1234567L|Ficticia|secreto/)
    }
  })
})

describe('hacerAlta · la marca «en prueba»', () => {
  const llamadas: { fn: string; args: Record<string, unknown> }[] = []
  const srv = {
    from: (t: string) => { const m: unknown = new Proxy({}, { get: (_x, k) => k === 'then' ? (ok: (v: unknown) => void) => ok({ data: t === 'iae_heading' ? [{ code: '1_844' }] : [], error: null }) : k === 'maybeSingle' ? () => Promise.resolve({ data: null, error: null }) : () => m }); return m },
    rpc: async (fn: string, args: Record<string, unknown>) => { llamadas.push({ fn, args }); return { data: { hecho: false, freno: 1, texto: 'x' }, error: null } },
  }
  const cliente = {
    get: async () => ({ status: 200, json: { CIF: 'X1234567L', NombreFiscal: 'Ficticia Uno', TipoContabilidad: 1, DigitosPlanContable: 0 } }),
    todas: async (ruta: string) => ruta.includes('/actividades') ? [{ Codigo: 1, Epigrafe: '844', TipoActividad: 1, NombreFiscal: '', FechaInicio: 20180101, FechaFin: 0, GrupoIngresos: 0, GrupoGastos: 0, RecargoEquivalencia: 0 }] : [],
  } as never
  const ctx = (extra: Partial<ContextoAlta>): ContextoAlta => ({
    srv, cliente, quien: '00000000-0000-0000-0000-000000000001', quienNombre: null, topeLecturaMs: 5000, pasos: {},
    rpcTraer: async () => ({ data: {}, error: null }), leerActividades: async () => ({ data: [], error: null }), ...extra,
  })

  it('de noche, ALT2 recibe elegido.en_prueba_item; de día, no', async () => {
    llamadas.length = 0
    const x = await hacerAlta(ctx({ enPruebaItem: '11111111-1111-4111-8111-111111111111' }), { despacho: 'd5ac0000-0000-4000-8000-0000000000a0', codigo: '9301', accion: 'dar_de_alta', regimen: 'simplificada', territorio: 'peninsula_baleares' })
    await hacerAlta(ctx({}), { despacho: 'd5ac0000-0000-4000-8000-0000000000a0', codigo: '9301', accion: 'dar_de_alta', regimen: 'simplificada', territorio: 'peninsula_baleares' })
    expect(x.status).toBe(409)
    const alta = llamadas.filter((l) => l.fn === 'conta_alta_erp10_codigo')
    expect(alta).toHaveLength(2)
    expect((alta[0].args.p_propuesta as { elegido: Record<string, unknown> }).elegido.en_prueba_item).toBe('11111111-1111-4111-8111-111111111111')
    expect('en_prueba_item' in (alta[1].args.p_propuesta as { elegido: Record<string, unknown> }).elegido).toBe(false)
  })
})

describe('la edge de la noche', () => {
  const fuente = readFileSync('supabase/functions/conta-erp10-alta-bloque/index.ts', 'utf8')
  it('solo usa clienteErp10Alta (solo GET): ningún POST ni PUT a ERP10', () => {
    expect(fuente).toMatch(/clienteErp10Alta/)
    expect(fuente).not.toMatch(/clienteErp10\(/)
    expect(fuente).not.toMatch(/\.post\(|\.put\(|method:\s*['"](POST|PUT)/i)
  })
  it('exige x-cron-secret y reserva y apunta por las RPC del lote', () => {
    expect(fuente).toMatch(/x-cron-secret/)
    expect(fuente).toMatch(/conta_alta_bloque_reservar/)
    expect(fuente).toMatch(/conta_alta_bloque_apuntar/)
    expect(fuente).toMatch(/conta_alta_bloque_traer/)
  })
  it('lee con tope de 90 s, coge otro ítem hasta los 40 s y corta a los 135 s', () => {
    expect(fuente).toMatch(/LECTURA_MS = 90_000/)
    expect(fuente).toMatch(/TOPE_MS = 40_000/)
    expect(fuente).toMatch(/LIMITE_MS = 135_000/)
  })
})
