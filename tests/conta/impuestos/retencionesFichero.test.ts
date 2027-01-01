// El fichero del 111 y del 115, contra los diseños de registro de la AEAT.
//
// Las empresas son INVENTADAS (B00000000 y 00000000T). Las posiciones que se miran a mano
// salen de los Excel oficiales (regla 31: la prueba no es un espejo del generador).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { comprobarRetenciones, FicheroNoValeRetenciones, generarRetenciones, type DatosRetenciones } from '../../../supabase/functions/_shared/impuestos/modeloRetenciones'
import { DR_RETENCIONES } from '../../../supabase/functions/_shared/impuestos/drRetenciones'
import { queEsLaCasilla } from '../../../src/modules/conta/impuestos/casillasModelos'
import { ficheroRetenciones } from '../../../supabase/functions/_shared/hacienda/acciones'
import type { ClienteBase } from '../../../supabase/functions/_shared/certificados/almacen'
// @ts-expect-error: el script es .mjs sin tipos
import { MODULO, moduloTs, REFERENCIA } from '../../../scripts/conta/impuestos/retenciones.mjs'

const programa = { version: '0001', nifDesarrollo: 'B11111111' }
const d111 = (o: Partial<DatosRetenciones> = {}): DatosRetenciones => ({
  modelo: '111', ejercicio: 2026, periodo: '4T', nif: 'B00000000', nombre: 'Empresa de Prueba, S.L.', tipo: 'I', programa,
  casillas: { '01': 3, '02': 15000.5, '03': 1200.25, '07': 2, '08': 1000, '09': 150, '28': 1350.25, '30': 1350.25 }, ...o,
})
const d115 = (o: Partial<DatosRetenciones> = {}): DatosRetenciones => ({
  modelo: '115', ejercicio: 2026, periodo: '4T', nif: '00000000T', nombre: 'Muñoz Inventado', nombrePila: 'José', tipo: 'U', iban: 'ES00 0000 0000 0000 0000 0000', programa,
  casillas: { '01': 1, '02': 3000, '03': 570, '05': 570 }, ...o,
})
const CABECERA = 328
const en = (f: string, pos: number, lon: number) => f.slice(CABECERA + pos - 1, CABECERA + pos - 1 + lon)
const fallos = (d: DatosRetenciones) => { try { generarRetenciones(d); return [] } catch (e) { return (e as FicheroNoValeRetenciones).fallos } }

describe('los diseños, sacados de los Excel oficiales', () => {
  it('el módulo es el que sale de la referencia, y los campos van seguidos hasta su TOTAL', () => {
    expect(readFileSync(MODULO, 'utf8')).toBe(moduloTs(JSON.parse(readFileSync(REFERENCIA, 'utf8'))))
    for (const [m, total] of [['111', 1000], ['115', 500]] as const) {
      const { campos, total: dice } = DR_RETENCIONES[m].pagina
      campos.forEach((c, i) => { if (i) expect(c.pos, `${m} campo ${c.n}`).toBe((campos[i - 1].pos as number) + (campos[i - 1].lon as number)) })
      const u = campos[campos.length - 1]
      expect([(u.pos as number) + (u.lon as number) - 1, dice]).toEqual([total, total])
    }
  })

  it('la huella de cada diseño es la del Excel guardado', () => {
    const h = JSON.parse(readFileSync('docs/conta/fuentes/aeat/huellas.json', 'utf8')).ficheros as Record<string, { sha256: string }>
    expect(DR_RETENCIONES['111'].sha256).toBe(h['dr111e16v18.xls'].sha256)
    expect(DR_RETENCIONES['115'].sha256).toBe(h['DR115e15v13.xls'].sha256)
  })

  it('las treinta casillas del 111 van en el orden del impreso: cada una, con lo que dice el Excel', () => {
    const de = (k: string) => DR_RETENCIONES['111'].pagina.campos.find((c) => c.casilla === k)?.descripcion ?? ''
    const grupo = (k: string) => (k <= '06' ? /trabajo/ : k <= '12' ? /actividades económicas/ : k <= '18' ? /Premios/ : k <= '24' ? /Forestales/ : /imagen/)
    for (let i = 1; i <= 27; i++) {
      const k = String(i).padStart(2, '0')
      expect(de(k), k).toMatch(grupo(k))
      expect(de(k), k).toMatch([/perceptores/i, /percepciones|Contraprestaciones/i, /retenciones|ingresos a cuenta/i][(i - 1) % 3])
      expect(/especie/.test(de(k)), `${k}: ${queEsLaCasilla('111', k)}`).toBe(/especie/.test(queEsLaCasilla('111', k) ?? ''))
    }
    expect(de('28')).toMatch(/Suma retenciones/); expect(de('29')).toMatch(/anteriores declaraciones/); expect(de('30')).toMatch(/Resultado a ingresar/)
    expect(DR_RETENCIONES['115'].pagina.campos.filter((c) => c.casilla).map((c) => c.casilla)).toEqual(['01', '02', '03', '04', '05'])
  })
})

describe('el fichero', () => {
  it('el 111: posiciones del Excel, a mano', () => {
    const f = generarRetenciones(d111())
    expect(f.length).toBe(CABECERA + 1000 + 18)
    expect(f.startsWith('<T11102026' + '4T0000><AUX>')).toBe(true)
    expect(f.endsWith('</T11101000></T11102026' + '4T0000>')).toBe(true)
    expect([en(f, 1, 11), en(f, 13, 1), en(f, 14, 9), en(f, 23, 60).trimEnd(), en(f, 103, 6)]).toEqual(['<T11101000>', 'I', 'B00000000', 'EMPRESA DE PRUEBA S L', '20264T'])
    expect([en(f, 109, 8), en(f, 117, 17), en(f, 134, 17)]).toEqual(['00000003', '00000000001500050', '00000000000120025'])
    expect([en(f, 193, 8), en(f, 201, 17), en(f, 218, 17)]).toEqual(['00000002', '00000000000100000', '00000000000015000'])
    expect([en(f, 487, 17), en(f, 504, 17), en(f, 521, 17)]).toEqual(['00000000000135025', '0'.repeat(17), '00000000000135025'])
    expect(en(f, 553, 34)).toBe(' '.repeat(34)) // sin domiciliar no lleva cuenta
  })

  it('el 115 de una persona, domiciliado: apellidos y nombre aparte, con su Ñ, y la cuenta', () => {
    const f = generarRetenciones(d115())
    expect(f.length).toBe(CABECERA + 500 + 18)
    expect([en(f, 13, 1), en(f, 14, 9), en(f, 23, 60).trimEnd(), en(f, 83, 20).trimEnd()]).toEqual(['U', '00000000T', 'MUÑOZ INVENTADO', 'JOSE'])
    expect([en(f, 109, 15), en(f, 124, 17), en(f, 141, 17), en(f, 175, 17)]).toEqual(['000000000000001', '00000000000300000', '00000000000057000', '00000000000057000'])
    expect(en(f, 206, 34)).toBe('ES0000000000000000000000'.padEnd(34, ' '))
  })

  it('negativa: nóminas sin retención', () => {
    const f = generarRetenciones(d111({ tipo: 'N', casillas: { '01': 1, '02': 900, '03': 0, '28': 0, '30': 0 } }))
    expect([en(f, 13, 1), en(f, 521, 17)]).toEqual(['N', '0'.repeat(17)])
  })

  it('sin el NIF del programa, esas posiciones van en blanco (para subirlo a la web)', () => {
    expect(generarRetenciones(d111({ programa: { version: '0001', nifDesarrollo: '' } })).slice(100, 109)).toBe(' '.repeat(9))
  })

  it('no sale con lo que Hacienda rechazaría, y dice qué falla', () => {
    const mal = (c: Record<string, number>, o: Partial<DatosRetenciones> = {}) => fallos(d111({ casillas: { ...d111().casillas, ...c }, ...o })).join(' ')
    expect(mal({ '28': 1350.24 })).toMatch(/\[28\] dice 1350,24 € y las retenciones suman 1350,25 €/)
    expect(mal({ '01': 0 })).toMatch(/Falta a cuántas personas.*\[01\]/)
    expect(mal({ '01': 2.5 })).toMatch(/número entero/)
    expect(mal({ '08': -1000 })).toMatch(/\[08\] sale negativa/)
    expect(mal({ '08': 100 })).toMatch(/\[09\].*pasa de lo pagado en la \[08\]/)
    expect(mal({ '29': 10, '30': 1340.25 })).toMatch(/complementarias/)
    expect(mal({ '99': 1 })).toMatch(/no tiene casilla \[99\]/)
    expect(mal({}, { tipo: 'N' })).toMatch(/negativa/)
    expect(fallos(d115({ iban: null })).join(' ')).toMatch(/IBAN/)
    expect(fallos(d115({ nombrePila: null })).join(' ')).toMatch(/nombre aparte de los apellidos/)
  })

  it('la comprobación ve un fichero cambiado, aunque siga cumpliendo el diseño', () => {
    const d = d111(), f = generarRetenciones(d)
    const otro = f.slice(0, CABECERA + 520) + '00000000000135026' + f.slice(CABECERA + 537)
    expect(comprobarRetenciones(f, d)).toMatchObject({ ok: true, casillas: { '01': 3, '02': 15000.5, '30': 1350.25 } })
    expect(comprobarRetenciones(otro, d).fallos.join(' ')).toMatch(/\[30\]: en el fichero van 1350,26 €/)
    expect(comprobarRetenciones(f, { ...d, periodo: '3T' }).ok).toBe(false)
    expect(comprobarRetenciones(f.slice(0, -19) + f.slice(-18), d).ok).toBe(false)
  })
})

describe('bajarlo', () => {
  const base = (puede: boolean, error?: string): ClienteBase => ({
    rpc: (fn) => Promise.resolve(fn === 'conta_impuesto_gestiona' ? { data: puede, error: null }
      : error ? { data: null, error: { message: error } }
        : { data: { modelo: '115', ejercicio: 2026, periodo: '4T', nif: 'B00000000', nombre: 'Empresa de Prueba', nombre_pila: null, tipo: 'I', iban: null, casillas: { '01': 1, '02': '3000.00', '03': 570, '05': 570 } }, error: null }),
  })
  const a = { usuario: 'u', declaracion: 'd', empresa: 'e' }
  it('sale con su nombre, sin llamar a Hacienda', async () => {
    const s = await ficheroRetenciones(base(true), programa, a)
    expect(s).toMatchObject({ ok: true, nombre: 'B00000000_2026_4T.115' })
  })
  it('no sale sin permiso, ni cuando la base dice que no', async () => {
    expect(await ficheroRetenciones(base(false), programa, a)).toMatchObject({ ok: false, motivo: 'no_deja' })
    expect(await ficheroRetenciones(base(true, 'Antes, mira el aviso.'), programa, a)).toMatchObject({ ok: false, mensaje: 'Antes, mira el aviso.' })
  })
})
