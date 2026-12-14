// tests/unit/modules/conta/age1/agenteEstimacion.test.ts
//
// AGE1 (Julio, 13/12) · El agente de conciliación, apagado en estimación y encendido solo en plan general. Se decide en el
// motor (conciliarPendientes, supabase/functions/_shared/bancos/nucleo.ts), que llaman igual la app y la lectura de cada
// noche (pasarElMotor, agente.ts). Con una base falsa: cada tabla da las filas que se le den, y se apunta qué se ha leído y
// a qué funciones se ha llamado.
//
// Regla 31 · La población de verdad: company_tax_profile.tax_regime admite nulo, plan_general, directa_normal,
// directa_simplificada y objetiva (CHECK de la 0745). En producción, el 14/12 (solo leyendo): 8 empresas con nulo y 1 con
// directa_simplificada (la de la autónoma, dc43e21d-…). Se prueban los cinco valores.

import { describe, expect, it } from 'vitest'
import { pasarElMotor, type ClienteBase } from '../../../../../supabase/functions/_shared/bancos/agente'
import { crearBancos, regimenSinAgente, type Bd, type Consulta } from '../../../../../supabase/functions/_shared/bancos/nucleo'
import { CUENTAS_DEL_AGENTE, fraseNoAplica, sinCuentasDelAgente } from '@/modules/conta/lib/pasadaAgente'
import { esPestanaDelAgente } from '@/modules/conta/estimacion/regimen'
import { fraseDeLaPasada } from '@/modules/conta/nucleo/bancos/pasada'

type Llamada = { nombre: string; args: Record<string, unknown> }

/** Una base falsa: `from(tabla)` encadena cualquier filtro y da las filas de esa tabla; `rpc` apunta y contesta. */
function baseFalsa(filas: Record<string, unknown[]>, errores: Record<string, string> = {}) {
  const llamadas: Llamada[] = []
  const consultas: { tabla: string; filtros: string[] }[] = []
  const cliente: ClienteBase = {
    from(tabla: string) {
      const q = { tabla, filtros: [] as string[] }
      consultas.push(q)
      const resultado = errores[tabla] ? { data: null, error: { message: errores[tabla] } } : { data: filas[tabla] ?? [], error: null }
      const cadena: Record<string, unknown> = new Proxy({}, {
        get(_, prop) {
          if (prop === 'then') return (ok: (v: unknown) => unknown) => Promise.resolve(resultado).then(ok)
          return (...args: unknown[]) => { q.filtros.push(`${String(prop)}(${args.map((a) => JSON.stringify(a)).join(',')})`); return cadena }
        },
      })
      return cadena
    },
    rpc(nombre: string, args: Record<string, unknown>) {
      llamadas.push({ nombre, args })
      return Promise.resolve({ data: [], error: null })
    },
  }
  const bd: Bd = {
    tabla: (t) => cliente.from(t) as Consulta,
    rpc: async <T,>(nombre: string, args: Record<string, unknown>) => (await cliente.rpc(nombre, args)).data as T,
  }
  return { cliente, bd, llamadas, consultas }
}

const AHORA = new Date('2026-12-14T02:02:00Z')
const ESTIMACION = ['directa_normal', 'directa_simplificada', 'objetiva'] as const
const PLAN_GENERAL = [null, 'plan_general'] as const
const perfil = (r: string | null) => ({ company_tax_profile: [{ account_id: 'cuenta', company_id: 'empresa', tax_regime: r }] })

describe('AGE1 · el régimen decide si el agente actúa', () => {
  it('con estimación no actúa; con plan general (o sin poner) sí, como hasta hoy', () => {
    for (const r of ESTIMACION) expect(regimenSinAgente(r)).toBe(r)
    for (const r of PLAN_GENERAL) expect(regimenSinAgente(r)).toBeNull()
    expect(regimenSinAgente(undefined)).toBeNull()
  })
})

describe('AGE1 · conciliarPendientes (el motor, donde decide)', () => {
  for (const r of ESTIMACION) {
    it(`con ${r}: no lee movimientos ni reglas, no casa, no propone y lo dice en noAplica`, async () => {
      const { bd, llamadas, consultas } = baseFalsa({ ...perfil(r), bank_movement: [{ id: 'm1', treasury_account_id: 'b1', op_date: '2026-11-17', amount: 4645.96, status: 'pendiente' }] })
      const res = await crearBancos(bd).conciliarPendientes('cuenta', 'empresa', '2026-12-14')
      expect(res.noAplica).toEqual({ regimen: r })
      expect(res).toMatchObject({ casadosSolos: 0, propuestos: 0, porAclarar: 0, antesDelCorte: 0, fallos: [], decisiones: [] })
      expect(consultas.map((q) => q.tabla)).toEqual(['company_tax_profile'])
      expect(llamadas).toEqual([])
      // Regla 9: el régimen, de esta cuenta Y esta empresa.
      expect(consultas[0].filtros).toEqual(expect.arrayContaining(['eq("account_id","cuenta")', 'eq("company_id","empresa")']))
    })
  }

  for (const r of PLAN_GENERAL) {
    it(`con ${r ?? 'el régimen sin poner'}: pasa el motor, como hasta hoy`, async () => {
      const { bd, consultas } = baseFalsa(perfil(r))
      const res = await crearBancos(bd).conciliarPendientes('cuenta', 'empresa', '2026-12-14')
      expect(res.noAplica).toBeUndefined()
      expect(consultas.map((q) => q.tabla)).toEqual(expect.arrayContaining(['company_tax_profile', 'bank_movement', 'bank_rule']))
    })
  }

  it('sin fila de impuestos: plan general (como aRegimen)', async () => {
    const { bd, consultas } = baseFalsa({})
    const res = await crearBancos(bd).conciliarPendientes('cuenta', 'empresa', '2026-12-14')
    expect(res.noAplica).toBeUndefined()
    expect(consultas.some((q) => q.tabla === 'bank_rule')).toBe(true)
  })

  it('si el régimen no se puede leer, falla y lo dice: nunca casa a ciegas', async () => {
    const { bd, llamadas, consultas } = baseFalsa({}, { company_tax_profile: 'permission denied' })
    await expect(crearBancos(bd).conciliarPendientes('cuenta', 'empresa', '2026-12-14')).rejects.toThrow(/el régimen de la empresa/)
    expect(consultas.map((q) => q.tabla)).toEqual(['company_tax_profile'])
    expect(llamadas).toEqual([])
  })

  it('se lee en cada pasada: al cambiar el régimen, el agente cambia solo (sin recordar el de antes)', async () => {
    const filas: Record<string, unknown[]> = perfil('directa_simplificada')
    const { bd } = baseFalsa(filas)
    const bancos = crearBancos(bd)
    expect((await bancos.conciliarPendientes('cuenta', 'empresa', '2026-12-14')).noAplica).toBeDefined()
    filas.company_tax_profile = [{ tax_regime: 'plan_general' }]
    expect((await bancos.conciliarPendientes('cuenta', 'empresa', '2026-12-14')).noAplica).toBeUndefined()
    filas.company_tax_profile = [{ tax_regime: 'objetiva' }]
    expect((await bancos.conciliarPendientes('cuenta', 'empresa', '2026-12-14')).noAplica).toEqual({ regimen: 'objetiva' })
  })
})

describe('AGE1 · la lectura de cada noche (pasarElMotor)', () => {
  it('con estimación: ni casa, ni registra la pasada del día, ni avisa de lo pendiente', async () => {
    const { cliente, llamadas, consultas } = baseFalsa({ ...perfil('directa_simplificada'),
      bank_movement: [{ op_date: '2026-11-07', amount: -30, treasury_account: { name: 'CaixaBank' } }] })
    const p = await pasarElMotor(cliente, 'cuenta', 'empresa', '2026-12-14', AHORA)
    expect(p).toEqual({ empresa: 'empresa', resultado: null, sinProponer: 0, error: null, noAplica: 'directa_simplificada' })
    expect(llamadas).toEqual([])
    expect(consultas.map((q) => q.tabla)).toEqual(['company_tax_profile'])
  })

  it('con plan general: registra la pasada del día, como hasta hoy', async () => {
    const { cliente, llamadas } = baseFalsa(perfil('plan_general'))
    const p = await pasarElMotor(cliente, 'cuenta', 'empresa', '2026-12-14', AHORA)
    expect(p.noAplica).toBeUndefined()
    expect(llamadas.some((l) => l.nombre === 'bank_agente_registrar')).toBe(true)
  })
})

describe('AGE1 · lo que ve quien lleva una empresa en estimación', () => {
  it('la frase dice el régimen y a dónde ir, no «he casado 0»', () => {
    expect(fraseNoAplica('directa_simplificada')).toBe('Esta empresa lleva estimación directa simplificada: Sumied no concilia su banco con asientos. Los movimientos se revisan en Ingresos / Gastos › Revisar el banco.')
    expect(fraseNoAplica('objetiva')).toContain('estimación objetiva (módulos)')
    const resultado = { casadosSolos: 0, propuestos: 0, porAclarar: 0, antesDelCorte: 0, fallos: [], decisiones: [], noAplica: { regimen: 'directa_normal' as const } }
    expect(fraseDeLaPasada({ resultado, cobros: { resumen: null, error: null } }, 'dia', { propuestos: 0, sinContabilizar: 0 })).toBe(fraseNoAplica('directa_normal'))
  })

  it('el menú, las pestañas y el «Te toca hoy» no cuentan lo del agente con estimación (no aplica: se quita, no es null)', () => {
    const c = { bancos: 116, bancosConfirmar: 3, bancosAclarar: 113, recibidas: 2, libros: null }
    const fuera = sinCuentasDelAgente(c, true)
    for (const k of CUENTAS_DEL_AGENTE) expect(k in fuera).toBe(false)
    expect(fuera).toEqual({ recibidas: 2, libros: null })
    expect(sinCuentasDelAgente(c, false)).toBe(c)
  })

  it('Bancos: Movimientos, Reglas y «Hecho por Sumied» son del agente; el extracto, las cuentas y los préstamos no', () => {
    for (const p of [undefined, 'movimientos', 'reglas', 'hecho', 'otra']) expect(esPestanaDelAgente(p)).toBe(true)
    for (const p of ['subir', 'cuentas', 'prestamos']) expect(esPestanaDelAgente(p)).toBe(false)
  })
})
