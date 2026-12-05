// Usuarios y entrada (05/12): lo puro de la entrada de un despacho (_shared/despacho.ts) y la marca por su dirección.
import { describe, expect, it } from 'vitest'
import {
  FALLOS_POR_USUARIO, MENSAJE_NO_ENTRA, claveTemporal, correoInterno, direccionDeHost, esCorreoInterno, esDireccionValida,
  leerUsuario, normalizarNombre, paradoHasta, porQueNoValeLaClave, porQueNoValeLaDireccion, puedeEntrar, urlDelDespacho,
} from '../../../../../supabase/functions/_shared/despacho'
import { resolverMarca, esHostDeProduccion } from '../../../../../supabase/functions/_shared/marcas'
import { despachoDeEstaEntrada } from '../../../../../src/marca/despachoEntrada'
import { fecha, rolEnPalabras } from '../../../../../src/modules/conta/administracion/usuarios'

const CUENTA = 'f4e8032d-510a-4e57-914c-4b67732d8655'

describe('la dirección del despacho', () => {
  it('sale del subdominio de sumied.com; app, www, staging y otros dominios no son despachos', () => {
    expect(direccionDeHost('qbo.sumied.com')).toBe('qbo')
    expect(direccionDeHost('QBO.Sumied.com.')).toBe('qbo')
    expect(direccionDeHost('asesoria-perez.sumied.com')).toBe('asesoria-perez')
    expect(direccionDeHost('app.sumied.com')).toBeNull()
    expect(direccionDeHost('www.sumied.com')).toBeNull()
    expect(direccionDeHost('staging.sumied.com')).toBeNull()
    expect(direccionDeHost('sumied.com')).toBeNull()
    expect(direccionDeHost('a.b.sumied.com')).toBeNull()
    expect(direccionDeHost('qbo.sumied.com.evil.com')).toBeNull()
    expect(direccionDeHost('localhost')).toBeNull()
  })
  it('solo letras, cifras y guiones, de 2 a 30, sin reservadas', () => {
    expect(esDireccionValida('qbo')).toBe(true)
    expect(esDireccionValida('q')).toBe(false)
    expect(esDireccionValida('-qbo')).toBe(false)
    expect(esDireccionValida('qbo sl')).toBe(false)
    expect(esDireccionValida('app')).toBe(false)
    expect(porQueNoValeLaDireccion('app')).toMatch(/reservada/)
    expect(porQueNoValeLaDireccion('Asesoría')).toBeNull()
    expect(urlDelDespacho('QBO')).toBe('https://qbo.sumied.com')
  })
  it('la marca: <dirección>.sumied.com es Sumied y es producción (?marca= no manda)', () => {
    expect(resolverMarca({ host: 'qbo.sumied.com', buscar: '?marca=folvy', recordada: null })).toEqual({ id: 'sumied', recordar: undefined, por: 'dominio' })
    expect(esHostDeProduccion('qbo.sumied.com')).toBe(true)
    expect(resolverMarca({ host: 'app.sumied.com', buscar: '', recordada: null }).id).toBe('sumied')
  })
  it('la entrada: la del subdominio manda; en app.sumied.com, la recordada si vale', () => {
    expect(despachoDeEstaEntrada('qbo.sumied.com', 'otra')).toEqual({ direccion: 'qbo', fija: true })
    expect(despachoDeEstaEntrada('app.sumied.com', 'qbo')).toEqual({ direccion: 'qbo', fija: false })
    expect(despachoDeEstaEntrada('app.sumied.com', 'app')).toEqual({ direccion: null, fija: false })
    expect(despachoDeEstaEntrada('app.sumied.com', null)).toEqual({ direccion: null, fija: false })
  })
})

describe('el usuario y su clave', () => {
  it('el correo interno: único por cuenta y número, nunca se enseña', () => {
    expect(correoInterno(CUENTA, 7)).toBe(`u7.${CUENTA}@usuario.sumied.app`)
    expect(esCorreoInterno(correoInterno(CUENTA, 7))).toBe(true)
    expect(esCorreoInterno('julio@asesoriaqbo.es')).toBe(false)
    expect(() => correoInterno(CUENTA, 0)).toThrow()
    expect(() => correoInterno('no-es-una-cuenta', 1)).toThrow()
  })
  it('se entra con el número o con el nombre (sin tildes ni mayúsculas)', () => {
    expect(leerUsuario(' 6 ')).toEqual({ numero: 6 })
    expect(leerUsuario('0')).toBeNull()
    expect(leerUsuario('Jenny')).toEqual({ nombre: 'jenny' })
    expect(leerUsuario('MARÍA  Zueleima')).toEqual({ nombre: 'maria zueleima' })
    expect(leerUsuario('')).toBeNull()
    expect(normalizarNombre('  César   Abán ')).toBe('cesar aban')
  })
  it('la clave: 8 o más, con letras y cifras, sin el nombre', () => {
    expect(porQueNoValeLaClave('corta1')).toMatch(/8/)
    expect(porQueNoValeLaClave('soloLetrasLargas')).toMatch(/letras y cifras/)
    expect(porQueNoValeLaClave('jenny2026x', 'Jenny')).toMatch(/nombre/)
    expect(porQueNoValeLaClave('Montaña2026')).toBeNull()
  })
  it('la clave temporal: 10 caracteres, fácil de dictar, con dos cifras', () => {
    const c = claveTemporal((n) => Uint8Array.from({ length: n }, (_, i) => i * 37))
    expect(c).toHaveLength(10)
    expect(c).not.toMatch(/[01OolIi]/)
    expect(c.replace(/\D/g, '')).toHaveLength(2)
    expect(porQueNoValeLaClave(c)).toBeNull()
  })
  it('de baja o caducado no entra; la víspera de la baja, sí', () => {
    expect(puedeEntrar({ baja_el: null, caduca_el: null }, '2026-12-05')).toBe(true)
    expect(puedeEntrar({ baja_el: '2026-12-06', caduca_el: null }, '2026-12-05')).toBe(true)
    expect(puedeEntrar({ baja_el: '2026-12-05', caduca_el: null }, '2026-12-05')).toBe(false)
    expect(puedeEntrar({ baja_el: null, caduca_el: '2026-12-05' }, '2026-12-05')).toBe(true)
    expect(puedeEntrar({ baja_el: null, caduca_el: '2026-12-04' }, '2026-12-05')).toBe(false)
  })
})

describe('el bloqueo por intentos', () => {
  const ahora = new Date('2026-12-05T20:00:00Z')
  const hace = (min: number, ok = false) => ({ ok, at: new Date(ahora.getTime() - min * 60_000).toISOString() })
  it('5 fallos en 15 minutos paran 15 minutos desde el último', () => {
    const cinco = [hace(10), hace(8), hace(6), hace(4), hace(2)]
    expect(paradoHasta(cinco.slice(0, 4), FALLOS_POR_USUARIO, ahora)).toBeNull()
    expect(paradoHasta(cinco, FALLOS_POR_USUARIO, ahora)?.toISOString()).toBe('2026-12-05T20:13:00.000Z')
  })
  it('un acierto pone el contador a cero; los fallos viejos no cuentan', () => {
    expect(paradoHasta([hace(12), hace(11), hace(10), hace(9), hace(8, true), hace(2)], FALLOS_POR_USUARIO, ahora)).toBeNull()
    expect(paradoHasta([hace(40), hace(35), hace(30), hace(25), hace(20)], FALLOS_POR_USUARIO, ahora)).toBeNull()
  })
  it('el mensaje de siempre no dice si el usuario existe', () => {
    expect(MENSAJE_NO_ENTRA).toBe('Usuario o clave no válidos.')
  })
})

describe('Mantenimiento de usuarios', () => {
  it('fechas y permisos en palabras', () => {
    expect(fecha('2026-12-05')).toBe('05/12/2026')
    expect(fecha(null)).toBe('')
    expect(rolEnPalabras('admin')).toBe('Administrador')
    expect(rolEnPalabras('manager')).toBe('Encargado')
    expect(rolEnPalabras('worker')).toBe('Usuario')
  })
})
