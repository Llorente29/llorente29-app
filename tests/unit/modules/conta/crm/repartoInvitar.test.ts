// tests/unit/modules/conta/crm/repartoInvitar.test.ts
//
// CRMREP B · Crear e invitar desde «Responsables de Bitrix24»: el pedido a invitar-persona (rol worker solo con sus
// accesos), los accesos de partida, los roles que se pueden dar, la frase del lote y los grupos de duplicados.
import { describe, expect, it } from 'vitest'
import { leerAcceso, leerInvitacion } from '../../../../../supabase/functions/invitar-persona/pedido'
import {
  accesoInicial, fraseDelLote, gruposDeDuplicados, motivoNoInvitable, rolesParaInvitar,
  type BitrixSinUsuario, type PersonasReparto, type UsuarioSumied,
} from '@/modules/conta/crm/reparto/modelo'
import { MODULOS_ACCESO } from '@/modules/conta/administracion/permisos'

const A = '11111111-1111-4111-8111-111111111111'

describe('invitar-persona · trabajador con sus accesos', () => {
  it('un trabajador sin accesos no se invita (sin fila de accesos se entra a todo)', () => {
    expect(leerInvitacion({ correo: 'a@prueba.test', cuentas: [{ account_id: A, rol: 'worker' }] }))
      .toEqual({ ok: false, error: 'A un trabajador hay que darle sus accesos al invitarlo.' })
  })
  it('con sus accesos, pasa', () => {
    const r = leerInvitacion({ correo: 'a@prueba.test', cuentas: [{ account_id: A, rol: 'worker', acceso: accesoInicial() }] })
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.pedido.cuentas[0].acceso).toMatchObject({ perfil: 'personalizado', modulos: { despacho: 2, contabilidad: 0 }, todasEmpresas: true })
  })
  it('unos accesos mal formados no pasan', () => {
    expect(leerAcceso({ perfil: 'personalizado', modulos: { despacho: 7 } })).toBe('mal')
    expect(leerAcceso({ perfil: 'x y', modulos: {} })).toBe('mal')
    expect(leerAcceso({ perfil: 'personalizado', modulos: {}, empresas: ['no-uuid'] })).toBe('mal')
    expect(leerAcceso(null)).toBeNull()
  })
})

describe('accesos de partida', () => {
  it('todo cerrado salvo Despacho en «Modificar», y solo módulos que existen', () => {
    const a = accesoInicial()
    expect(a.perfil).toBe('personalizado')
    expect(Object.keys(a.modulos).sort()).toEqual(MODULOS_ACCESO.map((m) => m.id).sort())
    expect(Object.entries(a.modulos).filter(([, v]) => v > 0)).toEqual([['despacho', 2]])
  })
})

describe('roles del CRM al invitar', () => {
  const roles = [
    { clave: 'administrador', ajustes: true }, { clave: 'comercial', ajustes: false },
    { clave: 'empleado', ajustes: false }, { clave: 'jefe_propio', ajustes: true },
  ]
  it('nunca uno con ajustes; «empleado» por defecto', () => {
    const r = rolesParaInvitar(roles)
    expect(r.elegibles.map((x) => x.clave)).toEqual(['comercial', 'empleado'])
    expect(r.porDefecto).toBe('empleado')
  })
  it('sin «empleado», el primero que se puede dar', () => {
    expect(rolesParaInvitar(roles.filter((x) => x.clave !== 'empleado')).porDefecto).toBe('comercial')
  })
})

describe('filas que se pueden invitar', () => {
  const b = (x: Partial<BitrixSinUsuario>): BitrixSinUsuario =>
    ({ bitrix_id: '1', nombre: 'Persona Inventada', correo: 'p@ejemplo.test', cargo: null, fichas: 0, persona: null, correo_ya_es: null, ...x })
  it('sin correo o con un correo que ya es de un usuario, no', () => {
    expect(motivoNoInvitable(b({}))).toBeNull()
    expect(motivoNoInvitable(b({ correo: null }))).toBe('Sin correo en Bitrix24')
    expect(motivoNoInvitable(b({ correo_ya_es: A }))).toMatch(/Recalcular/)
  })
})

describe('la frase del lote (regla 8)', () => {
  it('con cifras', () => {
    const rs = Array.from({ length: 9 }, (_, i) => ({ nombre: `P${i}`, ok: true, enviada: true, motivo: null }))
    expect(fraseDelLote(rs)).toEqual({ frase: 'Creados 9 usuarios. Invitaciones enviadas a 9 correos.', fallos: [] })
  })
  it('los fallos, con su motivo', () => {
    const r = fraseDelLote([
      { nombre: 'Uno', ok: true, enviada: true, motivo: null },
      { nombre: 'Dos', ok: false, enviada: false, motivo: 'No se han podido guardar sus accesos' },
      { nombre: 'Tres', ok: true, enviada: false, motivo: 'los correos de invitación están cerrados' },
    ])
    expect(r.frase).toBe('Creados 2 usuarios. Invitaciones enviadas a 1 correo.')
    expect(r.fallos).toEqual(['Dos: No se han podido guardar sus accesos', 'Tres: creado, pero el correo no ha salido (los correos de invitación están cerrados)'])
  })
  it('ninguno', () => {
    expect(fraseDelLote([{ nombre: 'Uno', ok: false, enviada: false, motivo: 'x' }]).frase).toBe('No se ha creado ningún usuario.')
  })
})

describe('posibles duplicados', () => {
  const u = (id: string, nombre: string): UsuarioSumied =>
    ({ user_id: id, nombre, correo: `${id}@ejemplo.test`, rol_app: 'worker', rol_crm: 'empleado', bitrix_id: null, tareas: 0, fichas: 0, clientes: 0 })
  it('agrupa, quita repetidos y los que ya no están', () => {
    const p: PersonasReparto = {
      puede: true, bitrix_sin_usuario: [], unidos: [],
      usuarios: [u('a', 'Mario Uno'), u('b', 'mario uno'), u('c', 'Mario Dos')],
      duplicados: [['a', 'b'], ['b', 'a'], ['c', 'z']],
    }
    expect(gruposDeDuplicados(p).map((g) => g.map((x) => x.user_id))).toEqual([['a', 'b']])
  })
})
