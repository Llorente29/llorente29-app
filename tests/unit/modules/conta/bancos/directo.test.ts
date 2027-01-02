// tests/unit/modules/conta/bancos/directo.test.ts
//
// CNX1 · Conectar el banco sin ayuda: el fichero que vale y el que no, con qué
// banco va cada cuenta, y lo que se dice. Claves e IBAN inventados (T11).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { credencialObi, cuentasConectadas, esDeOpenBankingIo, nombreDeLosBancos, textoDelFallo, textoDeLaLectura } from '../../../../../supabase/functions/_shared/bancos/credencialObi.ts'
import type { ParteCuenta } from '../../../../../supabase/functions/_shared/bancoAgregador.ts'
import { destinoDeCuenta, lineaDirecta, primerDiaPosible } from '@/modules/conta/bancos/directo/bancoDirecto'

const CLAVE = 'clave-inventada', PRIVADA = 'privada-inventada'
const bueno = { service: 'x', apiBaseUrl: 'https://open-banking.io', apiKey: CLAVE, encryptionKey: { privateKey: PRIVADA }, otro: 'sobra' }

describe('el fichero de open-banking.io', () => {
  it('vale el suyo, y se guarda solo lo que hace falta', () => {
    const r = credencialObi('\uFEFF' + JSON.stringify(bueno))
    expect(r.ok && JSON.parse(r.fichero)).toEqual({ service: 'x', apiBaseUrl: 'https://open-banking.io', apiKey: CLAVE, encryptionKey: { privateKey: PRIVADA } })
  })
  it('no llama a otra web que no sea la suya', () => {
    for (const mala of ['http://open-banking.io', 'https://open-banking.io.malo.test', 'https://malo.test/open-banking.io', 'https://open-banking.io@malo.test', 'https://open-banking.io:8443', 'https://127.0.0.1', 'no es nada']) {
      expect(esDeOpenBankingIo(mala), mala).toBe(false)
      expect(credencialObi(JSON.stringify({ ...bueno, apiBaseUrl: mala })).ok, mala).toBe(false)
    }
    expect(esDeOpenBankingIo('https://api.open-banking.io/v1')).toBe(true)
  })
  it('otro fichero, uno sin clave o uno enorme: dice qué hacer y no repite nada de dentro', () => {
    for (const t of [null, '', '{', '[]', 'null', '{"a":1}', JSON.stringify({ ...bueno, apiKey: '' }), JSON.stringify({ ...bueno, encryptionKey: { privateKey: '' } }), `"${'x'.repeat(30_000)}"`]) {
      const r = credencialObi(t)
      expect(r.ok).toBe(false)
      if (!r.ok) { expect(r.texto).toContain('open-banking.io'); expect(r.texto).not.toContain(PRIVADA); expect(r.texto).not.toContain(CLAVE) }
    }
  })
  it('un fallo de la librería nunca enseña su texto', () => {
    expect(textoDelFallo(new Error('GET /api/accounts failed: 401 Unauthorized'))).toContain('no acepta la clave')
    expect(textoDelFallo(new Error('GET /x failed: 503 '))).toContain('no contesta')
    expect(textoDelFallo(new Error(`bad key ${PRIVADA}`))).not.toContain(PRIVADA)
  })
})

describe('con qué banco va cada cuenta', () => {
  const cs = cuentasConectadas(
    [{ id: 'a', iban: 'ES9921000000000000000001', titular: 'Empresa Inventada', divisa: 'EUR' }, { id: 'b', iban: 'ES9901820000000000000002', titular: null, divisa: 'EUR' },
      { id: 't', iban: '', titular: null, divisa: 'EUR', tipo: 'tarjeta', ultimos4: '4321' }],
    [{ id: 'a', aspspName: 'CaixaBank' }, { id: 'b', aspspName: 'BBVA' }, { id: 't', aspspName: 'CaixaBank' }],
    [{ id: 'x', nombre: 'Mi Caixa', iban: 'ES99 2100 0000 0000 0000 0001', tipo: 'bank', ultimos4: null }])
  it('por el IBAN; la que no es de la empresa se ofrece dar de alta, la tarjeta no', () => {
    expect(cs.map((c) => c.va)).toEqual(['Mi Caixa', null, null])
    expect(cs.map((c) => destinoDeCuenta(c).alta)).toEqual([false, true, false])
    expect(nombreDeLosBancos(cs)).toBe('CaixaBank')
    expect(nombreDeLosBancos(cs.map((c) => ({ ...c, va: 'sí' })))).toBe('CaixaBank y BBVA')
  })
})

describe('lo que se dice', () => {
  const parte = (p: Partial<ParteCuenta>) => ({ banco: 'Mi Caixa', estado: 'al_dia', mensaje: '', nuevos: 0, tarde: 0, ...p }) as ParteCuenta
  it('después de leer: cuántos han entrado, y lo que ha fallado', () => {
    expect(textoDeLaLectura([parte({ nuevos: 3 }), parte({ estado: 'sin_banco_en_folvy' })])).toEqual({ bien: true, texto: 'Han entrado 3 movimientos nuevos.' })
    expect(textoDeLaLectura([parte({ nuevos: 1 }), parte({ estado: 'permiso_caducado', mensaje: 'Hay que renovarlo.' })])).toEqual({ bien: false, texto: 'Ha entrado 1 movimiento nuevo. Mi Caixa: Hay que renovarlo.' })
    expect(textoDeLaLectura([]).bien).toBe(false)
  })
  it('la línea: sin conectar, al día y con fallo', () => {
    const c = { banco: 'BBVA', encendida: true, leida: '2027-01-01T02:00:00Z', error: null, conectadaPor: null }
    expect(lineaDirecta(null, () => '').conectada).toBe(false)
    expect(lineaDirecta({ ...c, encendida: false }, () => '').conectada).toBe(false)
    expect(lineaDirecta(c, () => 'hoy a las 3:00').texto).toBe('BBVA · se lee solo cada noche. Última lectura, hoy a las 3:00.')
    expect(lineaDirecta({ ...c, error: 'No contesta.' }, () => '')).toMatchObject({ nivel: 'error', conectada: true })
  })
  it('el primer día que ofrece la pantalla lo acepta la función', () => { expect(primerDiaPosible('2027-01-01')).toBe('2026-10-05') })
})

describe('la función', () => {
  const f = readFileSync('supabase/functions/conta-banco-conectar/index.ts', 'utf8')
  it('mira quién lo pide y si es una demo antes de hacer nada', () => {
    const hace = f.indexOf('switch (accion)')
    expect(f.indexOf('current_user_is_admin_or_manager_of')).toBeLessThan(hace)
    expect(f.lastIndexOf('cuentaPuedeSalir(srv')).toBeLessThan(hace)
  })
  it('no registra ni devuelve el fichero', () => {
    for (const l of f.split('\n').filter((x) => /console\.|json\(\{/.test(x))) expect(l).not.toMatch(/fichero|credencial/i)
  })
})
