// tests/conta/a02/eliminarEmpresa.test.ts
//
// A02 · «Eliminar empresa»: lo que decide la pantalla (el nombre tal cual, la lista de lo que tiene)
// y que está en su sitio de la cinta de Administración. Lo que decide si se puede eliminar es de la
// base (supabase/staging/sql/20261211_a02_eliminar_empresa_prueba.sql).

import { describe, expect, it, vi } from 'vitest'

const rpc = vi.fn()
vi.mock('@/modules/conta/services/bd', () => ({ rpc: (...a: unknown[]) => rpc(...a), tabla: vi.fn() }))

import {
  ayudaNombre, eliminarEmpresa, eliminarYComprobar, esDeOtraCuenta, estadoEliminar, filasEnPalabras, nombreCoincide, nombreTabla, sePuedeEliminar, sinPrefijo, textoOtraCuenta, verEliminarEmpresa, type VistaEliminar,
} from '@/modules/conta/services/eliminarEmpresaService'
import { MODULOS, sitioDe } from '@/modules/conta/nucleo/mapa'

const VISTA: VistaEliminar = {
  id: 'c1', nombre: 'EMPRESA A ELIMINAR A02, S.L.', nif: 'B99101017', activa: false, puede: true, motivos: [],
  filas: { company: 1, journal_line: 4, journal_entry: 2, company_account: 2, treasury_account: 1, fiscal_year: 1, conta_pago_lote: 0 }, total: 11,
}

describe('A02 · el nombre, tal cual', () => {
  it('solo con el nombre exacto: ni mayúsculas, ni espacios de más', () => {
    expect(nombreCoincide('EMPRESA A ELIMINAR A02, S.L.', VISTA.nombre)).toBe(true)
    expect(nombreCoincide('empresa a eliminar a02, s.l.', VISTA.nombre)).toBe(false)
    expect(nombreCoincide('EMPRESA A ELIMINAR A02, S.L. ', VISTA.nombre)).toBe(false)
    expect(nombreCoincide('', '')).toBe(false)
  })
  it('«Eliminar» solo se enciende si la base dice que se puede y el nombre está bien', () => {
    expect(sePuedeEliminar(VISTA, VISTA.nombre)).toBe(true)
    expect(sePuedeEliminar({ ...VISTA, puede: false, motivos: ['Tiene 1 asiento hecho en Sumied.'] }, VISTA.nombre)).toBe(false)
    expect(sePuedeEliminar(VISTA, 'otra')).toBe(false)
    expect(sePuedeEliminar(null, VISTA.nombre)).toBe(false)
  })
})

describe('A02 · lo que tiene, en palabras', () => {
  it('la empresa primero, luego las que más filas; sin las vacías', () => {
    const f = filasEnPalabras(VISTA.filas)
    expect(f.map((x) => x.nombre)).toEqual(['La empresa', 'Apuntes', 'Asientos', 'Subcuentas', 'Bancos', 'Ejercicios'])
    expect(f.find((x) => x.tabla === 'conta_pago_lote')).toBeUndefined()
  })
  it('una tabla sin nombre en palabras sale con el suyo', () => {
    expect(nombreTabla('journal_entry')).toBe('Asientos')
    expect(nombreTabla('conta_algo_nuevo')).toBe('conta_algo_nuevo')
  })
})

describe('A02 · las llamadas a la base', () => {
  it('ver y eliminar llaman a sus funciones con la empresa y el nombre escrito', async () => {
    rpc.mockResolvedValueOnce({ ...VISTA, motivos: null, filas: null })
    const v = await verEliminarEmpresa('c1')
    expect(rpc).toHaveBeenLastCalledWith('conta_empresa_eliminar_ver', { p_company: 'c1' })
    expect(v.motivos).toEqual([]); expect(v.filas).toEqual({})
    rpc.mockResolvedValueOnce({ id: 'c1', nombre: VISTA.nombre, filas: {}, total: 11, texto: 'x' })
    await eliminarEmpresa('c1', VISTA.nombre)
    expect(rpc).toHaveBeenLastCalledWith('conta_empresa_eliminar', { p_company: 'c1', p_confirmacion_nombre: VISTA.nombre })
  })
  it('la frase de la base llega sin el nombre de la función', async () => {
    expect(sinPrefijo(new Error('conta_empresa_eliminar: No se elimina: Tiene 1 asiento hecho en Sumied.')).message).toBe('No se elimina: Tiene 1 asiento hecho en Sumied.')
    rpc.mockRejectedValueOnce(new Error('conta_empresa_eliminar: Para eliminarla, escribe su nombre tal cual: X.'))
    await expect(eliminarEmpresa('c1', 'x')).rejects.toThrow(/^Para eliminarla, escribe su nombre tal cual: X\.$/)
  })
})

describe('A02 · en la cinta de Administración', () => {
  it('«Eliminar empresa» va en Utilidades empresas, después de «Importación empresa», y funciona', () => {
    const a = MODULOS.find((m) => m.id === 'administracion')!
    const g = a.pestanas[0].grupos.find((x) => x.titulo === 'Utilidades empresas')!
    expect(g.botones.map((x) => x.etiqueta)).toEqual(['Exportación empresa', 'Importación empresa', 'Eliminar empresa', 'Certificados digitales'])
    expect(g.botones[2].apagado).toBeFalsy()
    const s = sitioDe('administracion/eliminar-empresa')
    expect(s?.tipo === 'cinta' && s.boton.id).toBe('eliminarEmpresa')
  })
})

describe('A02 · la pantalla dice siempre si se ha eliminado o no', () => {
  it('va bien: la frase de la base', async () => {
    rpc.mockReset(); rpc.mockResolvedValueOnce({ id: 'c1', nombre: VISTA.nombre, filas: {}, total: 11, texto: 'X eliminada: 11 filas.' })
    expect(await eliminarYComprobar(VISTA, VISTA.nombre)).toEqual({ eliminada: true, texto: 'X eliminada: 11 filas.' })
    expect(rpc).toHaveBeenCalledTimes(1)
  })
  it('falla y la empresa sigue: lo dice, con el motivo', async () => {
    rpc.mockReset(); rpc.mockRejectedValueOnce(new Error('Está tardando más de lo normal.')).mockResolvedValueOnce(VISTA)
    expect(await eliminarYComprobar(VISTA, VISTA.nombre)).toEqual({ eliminada: false, texto: 'No se ha eliminado: la empresa sigue entera. Está tardando más de lo normal.' })
  })
  it('se corta la conexión pero la base la ha eliminado: eliminada', async () => {
    rpc.mockReset(); rpc.mockRejectedValueOnce(new Error('No llega la respuesta del servidor.')).mockRejectedValueOnce(new Error('conta_empresa_eliminar_ver: Esa empresa no está.'))
    expect(await eliminarYComprobar(VISTA, VISTA.nombre)).toEqual({ eliminada: true, texto: `${VISTA.nombre} eliminada.` })
  })
  it('sin conexión para comprobarlo: no afirma ni una cosa ni la otra', async () => {
    rpc.mockReset(); rpc.mockRejectedValue(new Error('No llega la respuesta del servidor.'))
    const x = await eliminarYComprobar(VISTA, VISTA.nombre)
    expect(x.eliminada).toBe(false); expect(x.texto).toMatch(/^No se sabe si se ha eliminado/)
  })
  it('antes de pulsar y mientras; y por qué está apagado el botón', () => {
    expect(estadoEliminar(false, null)).toBe('Sin eliminar: la empresa sigue en Sumied.')
    expect(estadoEliminar(true, null)).toMatch(/^Eliminando…/)
    expect(ayudaNombre('', VISTA.nombre)).toMatch(/al escribir el nombre/)
    expect(ayudaNombre('otra', VISTA.nombre)).toMatch(/no es igual/)
    expect(ayudaNombre(VISTA.nombre, VISTA.nombre)).toBeNull()
  })
})

describe('A02 · un enlace a una empresa de otra cuenta', () => {
  const lista = [{ id: 'c1', nombre: 'UNA A02, S.L.', nif: null, activa: true }]
  it('lo dice solo con la lista leída, y nunca si la empresa es de la cuenta', () => {
    expect(esDeOtraCuenta('c9', lista, true)).toBe(true)
    expect(esDeOtraCuenta('c9', [], true)).toBe(true)
    expect(esDeOtraCuenta('c1', lista, true)).toBe(false)
    expect(esDeOtraCuenta('', lista, true)).toBe(false)
    expect(esDeOtraCuenta('c9', null, false)).toBe(false)
    expect(esDeOtraCuenta('c9', [], false)).toBe(false) // la lista no se ha podido leer
  })
  it('la nombra, nombra la cuenta abierta y dice que no se ha eliminado nada', () => {
    const t = textoOtraCuenta('OTRA A02, S.L.', 'Cuenta A')
    expect(t).toContain('«OTRA A02, S.L.» es de otra cuenta, no de la que tienes abierta («Cuenta A»)')
    expect(t).toContain('No se ha eliminado nada.')
    expect(textoOtraCuenta('OTRA A02, S.L.', null)).toContain('abierta. No se')
    expect(textoOtraCuenta(null, 'Cuenta A')).toContain('ya no está en esta cuenta')
  })
})
