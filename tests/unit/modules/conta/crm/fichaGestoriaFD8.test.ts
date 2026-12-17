// FD8 · Personas y empresas: filas con contexto de la otra ficha, propuestas arriba, correos con su para qué y la lectura
// con account_id (regla 9). Tablas y columnas comprobadas contra las migraciones (regla 40). Datos inventados (T11).
import { readFileSync, readdirSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { textoPaga, contextoDeLaOtra, correosDe, filasPersonas, fraseDecision, resumenPersonas, type EstadoOtraFicha } from '@/modules/conta/crm/clientes/ficha/modeloPersonas'
import type { RelacionDeFicha } from '@/modules/conta/crm/clientes/relaciones/modelo'
import type { FilaFuente } from '@/modules/conta/crm/clientes/ficha/modelo'

const est = (o: Partial<EstadoOtraFicha> = {}): EstadoOtraFicha => ({ party_id: 'x', estado: 'activo', revisar: false, solo_renta: false, ...o })
const rel = (o: Partial<RelacionDeFicha>): RelacionDeFicha => ({
  id: 'r1', nombre: 'Ana Prueba', otraFicha: null, papel: 'Administrador y socio · 100 %', detalle: null, propuesta: false, origen: 'a_mano',
  papelId: 'admin_socio', porcentaje: 100, desdeLaOtra: false, ...o,
})
const fuente = (o: Partial<FilaFuente>): FilaFuente => ({ tipo: 'contact', externo_id: '1', nombre: null, nif: null, correo: null, telefono: null, url: null, como: null, visto_at: null, creado_externo: null, borrado_externo_at: null, ...o } as FilaFuente)

describe('contexto de la otra ficha', () => {
  it('sin ficha propia no hay línea', () => expect(contextoDeLaOtra(null, undefined).texto).toBeNull())
  it('activo', () => expect(contextoDeLaOtra('p', est()).texto).toBe('También cliente · activo · sin nota de cargo'))
  it('solo renta e inactivo', () => expect(contextoDeLaOtra('p', est({ estado: 'inactivo', solo_renta: true })).texto).toBe('También cliente · solo renta · inactivo · sin nota de cargo'))
  it('por revisar pasa a ámbar', () => { const c = contextoDeLaOtra('p', est({ revisar: true })); expect(c.tono).toBe('aviso'); expect(c.texto).toContain('por revisar') })
  it('con ficha pero sin estado lo dice, no lo inventa', () => expect(contextoDeLaOtra('p', undefined).texto).toBe('También cliente · estado sin calcular todavía'))
})

describe('lo que paga: la última nota de cargo, no GoCardless', () => {
  const nota = (o: object) => ({ mes: '2026-12', numero: null, estado: 'preparado', total_cent: 12100, cobrar_cent: null, ...o }) as never
  it('con nota: su total y su mes', () => expect(textoPaga([nota({})])).toBe('paga 121,00 € (nota de diciembre)'))
  it('usa cobrar_cent si lo hay y salta las canceladas', () => expect(textoPaga([nota({ mes: '2026-12', estado: 'cancelado' }), nota({ mes: '2026-11', cobrar_cent: 9000 })])).toBe('paga 90,00 € (nota de noviembre)'))
  it('sin nota o solo canceladas: lo dice, nunca un 0', () => { expect(textoPaga(undefined)).toBe('sin nota de cargo'); expect(textoPaga([nota({ estado: 'cancelado' })])).toBe('sin nota de cargo') })
  it('entra en la línea de contexto', () => expect(contextoDeLaOtra('p', est(), [nota({})]).texto).toBe('También cliente · activo · paga 121,00 € (nota de diciembre)'))
})

describe('filas', () => {
  it('las propuestas suben y ninguna se esconde (regla 7)', () => {
    const f = filasPersonas([rel({ id: 'a', nombre: 'Zoe Prueba' }), rel({ id: 'b', nombre: 'Bruno Prueba', propuesta: true, origen: 'bitrix' }), rel({ id: 'c', nombre: 'Ana Prueba' })], new Map())
    expect(f.map((x) => x.id)).toEqual(['b', 'c', 'a'])
    expect(f[0].quienPropone).toBe('Propuesta de Bitrix24')
    expect(f[1].quienPropone).toBeNull()
  })
  it('el contexto sale de la ficha de la otra', () => {
    const f = filasPersonas([rel({ otraFicha: 'p9' })], new Map([['p9', est({ party_id: 'p9' })]]))
    expect(f[0].contexto).toBe('También cliente · activo · sin nota de cargo')
  })
  it('frase de decisión con contenido', () => {
    expect(fraseDecision({ nombre: 'Ana Prueba', relacion: 'Socio · 50 %' }, true)).toBe('Confirmada: Ana Prueba (Socio · 50 %). Ya cuenta como relación del cliente.')
    expect(fraseDecision({ nombre: 'Ana Prueba', relacion: 'Socio' }, false)).toContain('no la volverá a proponer')
  })
})

describe('resumen', () => {
  it('vacío', () => { expect(resumenPersonas(0, 0, 0)).toBe('Socios, administradores, grupo y contactos') })
  it('con propuestas', () => { expect(resumenPersonas(2, 1, 1)).toBe('3 personas y empresas · 1 propuesta por decidir') })
  it('singular', () => expect(resumenPersonas(1, 0, 0)).toBe('1 persona o empresa'))
})

describe('correos', () => {
  it('empresa primero, sin repetir, con su para qué; sin los borrados', () => {
    const c = correosDe([
      fuente({ tipo: 'contact', externo_id: '2', nombre: 'Ana Prueba', correo: 'ana@ejemplo.test' }),
      fuente({ tipo: 'company', externo_id: '1', correo: 'info@ejemplo.test' }),
      fuente({ tipo: 'contact', externo_id: '3', nombre: 'Otra', correo: 'ANA@ejemplo.test' }),
      fuente({ tipo: 'contact', externo_id: '4', correo: 'baja@ejemplo.test', borrado_externo_at: '2026-01-01' }),
    ])
    expect(c).toEqual([{ correo: 'info@ejemplo.test', paraQue: 'Empresa en Bitrix24' }, { correo: 'ana@ejemplo.test', paraQue: 'Contacto: Ana Prueba' }])
  })
})

describe('lectura (regla 9 y 40)', () => {
  it('lee conta_crm_cliente_estado con account_id y las columnas que existen', async () => {
    const pedidas: { t: string; sel?: string; filtros: string[] }[] = []
    vi.resetModules()
    vi.doMock('@/modules/conta/services/bd', () => ({
      mensaje: (p: string) => p,
      tabla: (t: string) => {
        const reg = { t, sel: undefined as string | undefined, filtros: [] as string[] }; pedidas.push(reg)
        const q: Record<string, unknown> = {}
        q.select = (s: string) => { reg.sel = s; return q }
        for (const m of ['eq', 'in']) q[m] = (...a: unknown[]) => { reg.filtros.push(`${m}:${String(a[0])}`); return q }
        q.order = () => q; q.limit = () => q
        q.then = (ok: (v: unknown) => unknown) => ok({ data: [{ party_id: 'p9', estado: 'activo', revisar: false, solo_renta: false, mes: '2026-12', numero: null, total_cent: 100, cobrar_cent: null }], error: null })
        return q
      },
    }))
    const { leerEstadosOtras } = await import('@/modules/conta/crm/clientes/ficha/datosPersonas')
    const m = await leerEstadosOtras('cuenta-1', ['p9'])
    expect(m.estados.get('p9')?.estado).toBe('activo')
    expect(pedidas.map((x) => x.t).sort()).toEqual(['conta_crm_cliente_estado', 'conta_recibo'])
    for (const x of pedidas) expect(x.filtros).toContain('eq:account_id')
    const vacio = await leerEstadosOtras('cuenta-1', [])
    expect(vacio.estados.size + vacio.notas.size).toBe(0)
    expect(pedidas).toHaveLength(2)
    vi.doUnmock('@/modules/conta/services/bd')
  })
  it('las columnas pedidas están en la migración de CRM21', () => {
    const dir = 'supabase/migrations'
    const sql = readdirSync(dir).filter((f) => f.includes('crm21_identidad')).map((f) => readFileSync(`${dir}/${f}`, 'utf8')).join('\n')
    const cuerpo = sql.slice(sql.indexOf('create table if not exists public.conta_crm_cliente_estado'))
    for (const c of ['party_id', 'account_id', 'estado', 'revisar', 'solo_renta']) expect(cuerpo.slice(0, 900)).toContain(c)
  })
})
