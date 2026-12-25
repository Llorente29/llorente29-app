// tests/unit/modules/conta/renta/presentar.test.ts
//
// REN19 · El fichero oficial de la renta, validado contra el esquema de Hacienda (docs/conta/renta/aeat/Renta2025.xsd) con xmllint.
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { nifValido, nombreOficial } from '@/modules/conta/renta/presentar/declaracion'
import { aXml, poner, type Esquema } from '@/modules/conta/renta/presentar/xml'
import { CASOS, declarar } from './presentarCasos'

const carpeta = mkdtempSync(join(tmpdir(), 'ren19-')), xsd = join(carpeta, 'Renta2025.xsd')
// El esquema escribe «\·», que xmllint no entiende: es lo mismo que «·».
writeFileSync(xsd, readFileSync(resolve(__dirname, '../../../../../docs/conta/renta/aeat/Renta2025.xsd'), 'latin1').replace(/\\·/g, '·'), 'latin1')

describe('el fichero oficial', () => {
  it('todas las rentas de prueba cumplen el esquema de Hacienda', () => {
    const ficheros = Object.entries(CASOS).map(([nombre, caso]) => {
      const d = declarar(caso)
      expect(d, nombre).toMatchObject({ faltan: [], noCabe: [] })
      const f = join(carpeta, `${nombre.replace(/\W/g, '_')}.xml`)
      writeFileSync(f, d.xml!)
      return f
    })
    const r = spawnSync('xmllint', ['--nonet', '--noout', '--schema', xsd, ...ficheros], { encoding: 'utf8' })
    expect(r.error).toBeUndefined()
    expect(r.stderr.split('\n').filter((l) => l && !l.endsWith(' validates'))).toEqual([])
  })
  it('a devolver pide la devolución, y a pagar lo domicilia', () => {
    expect(declarar(CASOS.sueldoDevuelve).xml).toContain('<TIPODECLARACION>D</TIPODECLARACION><ADEVOLVER>')
    expect(declarar(CASOS.sueldo).xml).toContain('<TIPODECLARACION>U</TIPODECLARACION><AINGRESAR><PAGONOFRACC><ING_IMPORTE>110.53</ING_IMPORTE>')
  })
  it('sin lo que pide Hacienda no hay fichero, y dice qué falta', () => {
    const d = declarar(CASOS.sueldo, { iban: null, declarante: { nif: '12345678A', nombre: 'Prueba', nacimiento: '', sexo: null, estadoCivil: null } })
    expect(d.xml).toBeNull()
    expect(d.faltan).toEqual(['Su NIF', 'Su fecha de nacimiento', 'Su sexo, como consta en el DNI', 'Su estado civil el 31/12/2025', 'La cuenta para domiciliar el pago'])
  })
  it('lo que aún no se sabe escribir lo dice en vez de dejarlo fuera', () => {
    const d = declarar({ entrada: { ...CASOS.sueldo.entrada, '0004': 10_00 }, datos: { deduccionesMadrid: { gastosDeArrendador: 5_000 }, arrastres: [{ tipo: 'gasto_inmueble', ejercicioOrigen: 2024, importe: 10_000, clave: 'casa' }] } as never })
    expect(d).toMatchObject({ xml: null, faltan: [], noCabe: ['Sueldo en especie', 'Deducción de Madrid: gastos de alquilar una vivienda', 'Gastos o aportaciones que quedaron pendientes de otros años'] })
  })
  it('de un alquiler, la hipoteca, los donativos y los hijos pide lo que Hacienda va a pedir', () => {
    const d = declarar({ entrada: { ...CASOS.sueldo.entrada, '0723': 10_00 }, datos: { inmueblesAlquilados: [{ ingresos: 600_000, gastos: 0, reduccion: 60 }], viviendaHabitual: [{ pagado: 1_000 }], maternidad: [{ meses: 12 }] }, todoElAnio: 'cotizando' })
    expect(d.xml).toBeNull()
    expect(d.faltan).toHaveLength(4)
    expect(d.noCabe).toEqual([])
  })
  it('lo que se amortiza de un alquiler tiene que salir de lo que costó', () => {
    const a = CASOS.alquilerNuevo.alquileres![0]!
    expect(declarar({ ...CASOS.alquilerNuevo, alquileres: [{ ...a, coste: a.coste * 2 }] }).faltan[0]).toContain('Lo que se amortiza')
  })
  it('otro ejercicio no sale con el formato de 2025', () => {
    expect(declarar(CASOS.sueldo, { ejercicio: 2026 })).toMatchObject({ xml: null, noCabe: ['Hacienda aún no ha publicado el formato de la renta de 2026'] })
  })
})

describe('las piezas', () => {
  const esquema: Esquema = { raiz: 0, tipos: ['A B:1', 'C D'] }
  it('escribe en el orden del esquema, y un nombre que no está es un error', () => {
    const t = { '@x': '1"' }
    poner(t, 'B/D', 'a & b'); poner(t, 'B/C', '1'); poner(t, 'A', ['1', '2'])
    expect(aXml(esquema, 'R', t)).toBe('<?xml version="1.0" encoding="UTF-8"?><R x="1&quot;"><A>1</A><A>2</A><B><C>1</C><D>a &amp; b</D></B></R>')
    expect(() => aXml(esquema, 'R', { Z: '1' })).toThrow('«Z» no está en el esquema de Hacienda')
  })
  it('el NIF con su letra, y el nombre con las letras que admite', () => {
    expect([nifValido('12345678Z'), nifValido('12345678A'), nifValido('X0000000T'), nifValido('')]).toEqual([true, false, true, false])
    expect(nombreOficial('  Muñoz  D’Ávila, 3 ')).toBe('MUÑOZ D ÁVILA,')
  })
})
