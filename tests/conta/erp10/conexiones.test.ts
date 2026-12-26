// tests/conta/erp10/conexiones.test.ts — X10 · La conexión «erp10» no es la de Diez.
//
// diezDespacho.ts busca UNA conexión por sociedad (maybeSingle) con connector.code = 'diez'.
// Con la de ERP10 en la misma cuenta y la misma sociedad, el traspaso de Diez tiene que seguir
// cogiendo la suya, y el cliente de ERP10 la suya. Un Supabase de mentira que aplica los
// filtros de verdad (también el de la relación embebida) y, como PostgREST, falla en
// maybeSingle si encuentra más de una fila. Datos inventados (T11).

import { describe, expect, it } from 'vitest'
import { clienteDiezParaLeer } from '../../../supabase/functions/_shared/diezDespacho'
import { avisoNoRenueva, clienteErp10, hayQueEsperar, sociedadesConectadas } from '../../../supabase/functions/_shared/erp10Despacho'

const CUENTA = 'cuenta-inventada'
const SOC = 'sociedad-a'
type Fila = Record<string, unknown>

function supabaseDeMentira(tablas: Record<string, Fila[]>, rpcs: Record<string, (a: Record<string, unknown>) => unknown> = {}) {
  const vale = (f: Fila, campo: string, v: unknown) => {
    const [a, b] = campo.split('.')
    return b ? (f[a] as Fila | undefined)?.[b] === v : f[a] === v
  }
  const desde = (tabla: string) => {
    const filtros: ((f: Fila) => boolean)[] = []
    const q = {
      select: () => q,
      eq: (c: string, v: unknown) => { filtros.push((f) => vale(f, c, v)); return q },
      in: (c: string, vs: unknown[]) => { filtros.push((f) => vs.includes(f[c])); return q },
      filas: () => (tablas[tabla] ?? []).filter((f) => filtros.every((p) => p(f))),
      maybeSingle: async () => {
        const r = q.filas()
        return r.length > 1 ? { data: null, error: { message: 'JSON object requested, multiple (or no) rows returned' } } : { data: r[0] ?? null, error: null }
      },
      then: (ok: (x: { data: Fila[]; error: null }) => unknown) => Promise.resolve({ data: q.filas(), error: null }).then(ok),
    }
    return q
  }
  return {
    from: desde,
    rpc: async (fn: string, a: Record<string, unknown>) => ({ data: rpcs[fn]?.(a) ?? null, error: null }),
  }
}

const diez = { code: 'diez' }
const erp10 = { code: 'erp10' }
const TABLAS = {
  account_connector: [
    { id: 'con-diez', account_id: CUENTA, company_id: SOC, scope: 'company', status: 'connected', external_account_id: 'C0009', config: {}, connector: diez },
    { id: 'con-erp10-cuenta', account_id: CUENTA, company_id: null, scope: 'account', status: 'connected', external_account_id: null, config: { nombre_bd: 'DESPACHO_INVENTADO' }, connector: erp10 },
    { id: 'con-erp10-a', account_id: CUENTA, company_id: SOC, scope: 'company', status: 'connected', external_account_id: '101', config: {}, connector: erp10 },
    // De otra cuenta: no entra en la lista de esta.
    { id: 'con-erp10-otra', account_id: 'otra-cuenta', company_id: 'sociedad-z', scope: 'company', status: 'connected', external_account_id: '555', config: {}, connector: erp10 },
  ],
  company: [
    { id: SOC, account_id: CUENTA, tax_id: 'B00000000' },
    { id: 'sociedad-z', account_id: 'otra-cuenta', tax_id: 'B99999999' },
  ],
}
const SECRETOS = { secrets: { client_id: 'cliente-inventado', client_secret: 'x', username: 'x', password: 'codigo-inventado' }, config: {} }

describe('Diez y ERP10 en la misma sociedad', () => {
  it('el traspaso de Diez sigue cogiendo la suya (C0009), no la de ERP10', async () => {
    const pedidas: unknown[] = []
    const srv = supabaseDeMentira(TABLAS, { connector_secret_read: (a) => { pedidas.push(a.p_account_connector_id); return SECRETOS } })
    const r = await clienteDiezParaLeer(srv as unknown as Parameters<typeof clienteDiezParaLeer>[0], CUENTA, SOC)
    expect(r?.nombreBd).toBe('C0009')
    expect(pedidas).toEqual(['con-diez'])
  })
  it('sin el filtro por conector, maybeSingle encontraría dos (por eso no se reutiliza la conexión «diez»)', async () => {
    const srv = supabaseDeMentira(TABLAS)
    const r = await srv.from('account_connector').select().eq('account_id', CUENTA).eq('company_id', SOC).eq('scope', 'company').maybeSingle()
    expect(r.error).not.toBeNull()
  })
  it('el cliente de ERP10 coge la suya: las claves de la cuenta y el código de la sociedad', async () => {
    const pedidas: unknown[] = []
    const srv = supabaseDeMentira(TABLAS, { connector_secret_read: (a) => { pedidas.push(a.p_account_connector_id); return SECRETOS } })
    const r = await clienteErp10(srv, CUENTA, SOC)
    expect(r?.conexion.id).toBe('con-erp10-a')
    expect(r?.cliente.codEmpresa).toBe('101')
    expect(pedidas).toEqual(['con-erp10-cuenta'])
  })
  it('la lista cerrada es solo la de la cuenta: la sociedad de otra cuenta no entra', async () => {
    const srv = supabaseDeMentira(TABLAS)
    expect((await sociedadesConectadas(srv, CUENTA)).map((x) => x.codEmpresa)).toEqual(['101'])
    expect(await clienteErp10(srv, CUENTA, 'sociedad-z')).toBeNull()
  })
})

describe('SOC5 · ERP10 niega las entradas', () => {
  const AHORA = Date.parse('2026-12-31T12:00:00Z')
  const hace = (min: number) => new Date(AHORA - min * 60_000).toISOString()
  const negada = (id: string, min: number) => ({ id, last_error: 'Renovación negada: ERP10 no reconoce las claves', updated_at: hace(min) })
  it('la negada espera tres horas; las demás siguen, hasta que en una hora se lo niega a tres', () => {
    expect(hayQueEsperar([negada('a', 170)], 'a', AHORA)).toBe(true)
    expect(hayQueEsperar([negada('a', 190)], 'a', AHORA)).toBe(false)
    expect(hayQueEsperar([negada('a', 10), negada('b', 20)], 'c', AHORA)).toBe(false)
    expect(hayQueEsperar([negada('a', 10), negada('b', 20), negada('d', 59)], 'c', AHORA)).toBe(true)
    expect(hayQueEsperar([negada('a', 10), negada('b', 20), negada('d', 61)], 'c', AHORA)).toBe(false)
  })
  it('otro fallo (el NIF, ERP10 caído) no frena', () => {
    expect(hayQueEsperar([{ id: 'a', last_error: 'El NIF de la empresa de ERP10 no es el de esta sociedad', updated_at: hace(1) }, { id: 'b', last_error: null, updated_at: hace(1) }], 'a', AHORA)).toBe(false)
  })
  it('el correo: cuántas siguen, cuándo cae la primera (hora de Madrid) y cuántas ya no tienen', () => {
    const vivas = avisoNoRenueva(['2027-01-05T10:00:00Z', '2026-12-31T21:58:00Z', '2027-01-09T10:00:00Z'], AHORA)
    expect(vivas.asunto).toBe('ERP10 no renueva los permisos de Sumied')
    expect(vivas.texto).toContain('Siguen conectadas: 3 empresas. La primera se queda sin permiso el 31/12 a las 22:58; en los próximos siete días, 2 empresas.')
    const caidas = avisoNoRenueva(['1970-01-01T00:00:00Z', '2027-01-05T10:00:00Z'], AHORA)
    expect(caidas.asunto).toBe('ERP10 no deja entrar a Sumied: 1 empresa ya sin conexión')
    expect(caidas.texto).toContain('Ya sin conexión: 1 empresa.')
  })
})
