// tests/unit/modules/conta/d5inicio/administracion.test.ts
//
// D5 · El Inicio de Administración (modulos/administracion/vista.ts): usuarios, permisos por perfil y la conexión con ERP10.

import { describe, expect, it } from 'vitest'
import { estadoErp10, porPerfil, resumenUsuarios } from '@/modules/conta/inicio/modulos/administracion/vista'
import type { UsuarioDespacho } from '@/modules/conta/administracion/usuarios'
import type { PersonaAcceso } from '@/modules/conta/administracion/permisos'
import type { ConexionErp10 } from '@/modules/conta/services/erp10ApiService'

const u = (x: Partial<UsuarioDespacho>): UsuarioDespacho => ({ id: 'u', numero: 1, nombre: 'A', apellidos: null, nif: null, correo: null, categoria: null, cargo: null, area: null, clave_temporal: false,
  caduca_el: null, alta_el: '2026-01-01', baja_el: null, notas_agenda: false, rol: 'worker', ultima_entrada: '2026-12-01T09:00:00Z', ...x })

describe('D5 · Administración', () => {
  it('usuarios: activos, de baja, administradores, clave provisional, caducidad y sin entrar', () => {
    expect(resumenUsuarios([u({ rol: 'admin' }), u({ clave_temporal: true, ultima_entrada: null }), u({ caduca_el: '2026-12-20' }), u({ caduca_el: '2026-12-01' }), u({ baja_el: '2026-06-30' }), u({ baja_el: '2027-01-31' })], '2026-12-08'))
      .toEqual({ activos: 5, deBaja: 1, administradores: 1, clavePorCambiar: 1, caduca: 1, caducada: 1, nuncaEntro: 1 })
  })
  it('permisos: cuántos activos con cada perfil, sin ceros, personalizado al final', () => {
    const p = (perfil: string, activo = true) => ({ perfil, activo } as PersonaAcceso)
    expect(porPerfil([p('personalizado'), p('contable'), p('administrador'), p('contable'), p('laboral', false)])).toEqual([
      { perfil: 'administrador', etiqueta: 'Administrador', n: 1 }, { perfil: 'contable', etiqueta: expect.any(String), n: 2 }, { perfil: 'personalizado', etiqueta: 'Personalizado', n: 1 }])
  })
  it('ERP10: sin claves, sin código, conectada o con fallo', () => {
    const c = (x: Partial<ConexionErp10>) => ({ connectorId: 'c', cuentaId: 'a', conClaves: true, nombreBd: 'X', config: {}, sociedadId: 's', codigo: '7', estado: 'connected', ultimoFallo: null, ...x } as ConexionErp10)
    expect(estadoErp10(null, 'E').nivel).toBe('no')
    expect(estadoErp10(c({ conClaves: false }), 'E').nivel).toBe('no')
    expect(estadoErp10(c({ codigo: '' }), 'E').nivel).toBe('aviso')
    expect(estadoErp10(c({}), 'E')).toEqual({ nivel: 'ok', texto: 'Conectada · E, código 7' })
    expect(estadoErp10(c({ estado: 'error', ultimoFallo: 'Clave incorrecta' }), 'E')).toEqual({ nivel: 'error', texto: 'E: Clave incorrecta' })
  })
})
