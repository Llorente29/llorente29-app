// El 130 y el 131 contra el diseño oficial de la AEAT: cada posición, longitud, tipo y constante se lee del Excel oficial (su texto, en
// docs/conta/fuentes/textos) y se compara con el fichero que sale. El mismo fichero se sube a mano o lo manda Sumied.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { calcular130, CASILLAS_130, fichero130, type Casillas, type DatosFichero } from '@/modules/conta/estimacion/modelo130'
import { envio130, envio131, fallos130, fallos131, generar130, generar131, nifDePersona, detalle131 } from '@/modules/conta/estimacion/ficheroFraccionado'
import type { DatosFichero131 } from '@/modules/conta/estimacion/modelo131Fichero'
import { CASILLAS_131, type Casillas131 } from '@/modules/conta/estimacion/modulos'
import { camposDe, filasDe } from '../../../../../scripts/conta/impuestos/retenciones.mjs'

interface Campo { n: number; pos: number; lon: number; tipo: string; descripcion: string; constante: string | null; validacion: string | null }
const texto = (m: string) => readFileSync(`docs/conta/fuentes/textos/aeat-diseno-${m}.txt`, 'utf8')
const hoja = (m: string, h: string) => camposDe(m, filasDe(texto(m), h), false) as { campos: Campo[]; total: number | null }

/** Lo que no cumple un trozo del fichero de una hoja del diseño. */
function contra(m: string, h: string, trozo: string): string[] {
  const { campos, total } = hoja(m, h)
  const mal: string[] = []
  let sigue = 1
  if (total !== trozo.length) mal.push(`mide ${trozo.length} y son ${total}`)
  for (const c of campos) {
    if (c.pos !== sigue) mal.push(`${c.n}: el diseño salta de ${sigue} a ${c.pos}`)
    sigue = c.pos + c.lon
    const v = trozo.slice(c.pos - 1, c.pos - 1 + c.lon)
    const cte = c.constante ?? c.validacion?.match(/"([^"]{2,})"$/)?.[1] ?? null
    if (cte && !/… |\.\./.test(c.validacion ?? '') && cte.length === c.lon && v !== cte) mal.push(`${c.n} (${c.pos}): «${v}», y es «${cte}»`)
    else if (c.tipo.startsWith('Num') && !/^\d+$/.test(v)) mal.push(`${c.n} (${c.pos}) ${c.descripcion}: «${v}» no es un número sin signo`)
    else if (c.tipo === 'N' && !/^[N\d]\d*$/.test(v)) mal.push(`${c.n} (${c.pos}) ${c.descripcion}: «${v}» no es un número`)
    else if (!cte && c.tipo.startsWith('A') && !/^[A-Z0-9ÑÇ ]*$/.test(v)) mal.push(`${c.n} (${c.pos}) ${c.descripcion}: «${v}»`)
    else if (/reservado|sello/i.test(c.descripcion) && v.trim()) mal.push(`${c.n} (${c.pos}): reservado y lleva «${v}»`)
  }
  return mal
}
const campo = (m: string, h: string, trozo: string, re: RegExp) => {
  const c = hoja(m, h).campos.find((x) => re.test(x.descripcion))!
  return trozo.slice(c.pos - 1, c.pos - 1 + c.lon)
}

const C130: Casillas = calcular130({ regimen: 'directa_simplificada', ejercicio: 2026, trimestre: 4, ingresosComputables: 4000000, retenciones: 100000, gastosComputables: 1000000, amortizacionAnual: 0, anteriores: [], rendimientoAnterior: 850000 }).casillas
const d130 = (p: Partial<DatosFichero> = {}): DatosFichero => ({ ejercicio: 2026, trimestre: 4, nif: '00000000T', nombre: 'MUÑOZ INVENTADO, JOSÉ-MARÍA', casillas: C130, tipo: 'U', iban: 'ES00 0000 0000 0000 0000 0000', ...p })

const C131: Casillas131 = { ...(Object.fromEntries(CASILLAS_131.map((k) => [k, 0])) as Casillas131), '01': 1000000, '02': 40000, '07': 40000, '08': 5000, '09': 7500, '10': 27500, '13': 27500, '15': 27500 }
const d131 = (p: Partial<DatosFichero131> = {}): DatosFichero131 => ({
  ejercicio: 2026, trimestre: 4, nif: '00000000T', nombre: 'PEREZ INVENTADO, ANA', tipo: 'U', iban: 'ES0000000000000000000000', casillas: C131, tramoDeduccion: 2, ingresosSinDatosBase: 0,
  actividades: [{ epigrafe: '722', rendimiento: 1000000, porcentaje: 400, resultado: 40000 }],
  detalle: [{ epigrafe: '722', vehiculos: 1, modulos: [{ unidades: 150, rendimiento: 409289 }, { unidades: 100, rendimiento: 1009099 }] }], ...p,
})
/** Lo que ocupa el sobre antes de la primera página. */
const CABECERA = 328

describe('los diseños guardados son los que se bajaron de la AEAT', () => {
  const sha = (f: string) => createHash('sha256').update(readFileSync(`docs/conta/fuentes/${f}`)).digest('hex')
  it('el Excel del 130 y el texto del 131 tienen la huella apuntada', () => {
    const { ficheros } = JSON.parse(readFileSync('docs/conta/fuentes/aeat/huellas.json', 'utf8')) as { ficheros: Record<string, { sha256: string }> }
    expect(sha('aeat/DR130e15v12.xls')).toBe(ficheros['DR130e15v12.xls'].sha256)
    const { fuentes } = JSON.parse(readFileSync('docs/conta/fuentes/registro.json', 'utf8')) as { fuentes: Record<string, { sha256: string }> }
    for (const m of ['130', '131']) expect(sha(`textos/aeat-diseno-${m}.txt`)).toBe(fuentes[`aeat-diseno-${m}`].sha256)
  })
})

describe('el 130 del 4T, posición a posición', () => {
  const f = generar130(d130())
  it('la página cumple el diseño oficial, y cada casilla está en la suya', () => {
    const pagina = f.slice(CABECERA, CABECERA + 600)
    expect(contra('130', 'DR 13001', pagina)).toEqual([])
    for (const k of CASILLAS_130) {
      const v = campo('130', 'DR 13001', pagina, new RegExp(`\\[${k} ?\\]`))
      expect([k, v]).toEqual([k, C130[k] < 0 ? `N${String(-C130[k]).padStart(16, '0')}` : String(C130[k]).padStart(17, '0')])
    }
    expect(campo('130', 'DR 13001', pagina, /IBAN/).trim()).toBe('ES0000000000000000000000')
    expect(campo('130', 'DR 13001', pagina, /Apellidos/).trim()).toBe('MUÑOZ INVENTADO')
    expect(campo('130', 'DR 13001', pagina, /Nombre/).trim()).toBe('JOSE MARIA')
    expect(campo('130', 'DR 13001', pagina, /Tipo de declaración/)).toBe('U')
  })
  it('lo que Hacienda rechazaría no sale, y se dice qué es', () => {
    const dice = (p: Partial<DatosFichero>) => fallos130(d130(p)).join(' ')
    expect(dice({})).toBe('')
    expect(dice({ nif: '' })).toMatch(/Falta el NIF/)
    expect(dice({ nif: '00000000A' })).toMatch(/no es el de una persona/)
    expect(dice({ nombre: 'JOSE MUÑOZ INVENTADO' })).toMatch(/«APELLIDOS, NOMBRE»/)
    expect(dice({ iban: null })).toMatch(/hace falta la cuenta/)
    expect(dice({ tipo: 'N' })).toMatch(/no casa con el resultado/)
    expect(dice({ casillas: { ...C130, '06': -100 } })).toMatch(/La casilla 06 sale negativa/)
    expect(dice({ casillas: { ...C130, '19': C130['19'] + 1 } })).toMatch(/La casilla 19 .* no es 17 − 18/)
    // Sin la comprobación saldría: es ella la que lo para.
    expect(fichero130(d130({ nombre: 'JOSE MUÑOZ INVENTADO' })).length).toBe(f.length)
    expect(() => generar130(d130({ nif: '' }))).toThrow(/Falta el NIF/)
  })
  it('en el 4T, un resultado negativo es N y no lleva cuenta; antes, B', () => {
    const neg = calcular130({ regimen: 'directa_simplificada', ejercicio: 2026, trimestre: 4, ingresosComputables: 100000, retenciones: 50000, gastosComputables: 10000, amortizacionAnual: 0, anteriores: [], rendimientoAnterior: 850000 }).casillas
    expect(neg['19']).toBeLessThan(0)
    expect(fallos130(d130({ casillas: neg, tipo: 'N', iban: null }))).toEqual([])
    expect(contra('130', 'DR 13001', generar130(d130({ casillas: neg, tipo: 'N', iban: null })).slice(CABECERA, CABECERA + 600))).toEqual([])
    expect(fallos130(d130({ casillas: neg, tipo: 'B' })).length).toBe(1)
    expect(fallos130(d130({ casillas: neg, tipo: 'B', trimestre: 3 }))).toEqual([])
  })
  it('el que manda Sumied, con los datos de la base, es el mismo', () => {
    const x = { ejercicio: 2026, periodo: '4T', nif: '00000000T', nombre: 'MUÑOZ INVENTADO', nombre_pila: 'JOSÉ-MARÍA', tipo: 'U', iban: 'ES0000000000000000000000', casillas: Object.fromEntries(CASILLAS_130.map((k) => [k, C130[k] / 100])) }
    expect(envio130(x, { version: '', nifDesarrollo: '' })).toBe(f)
    expect(() => envio130({ ...x, casillas: {} }, { version: '', nifDesarrollo: '' })).toThrow(/Faltan casillas/)
  })
})

describe('el NIF escrito con guion, puntos o espacios', () => {
  it('sale limpio en el 130 y en el 131', () => {
    for (const nif of ['00000000-T', '00.000.000-t', ' 00000000 T']) {
      expect(generar130(d130({ nif }))).toBe(generar130(d130()))
      expect(generar131(d131({ nif }))).toBe(generar131(d131()))
    }
  })
})

describe('el 131 del 4T, posición a posición', () => {
  const f = generar131(d131())
  it('sus tres páginas cumplen el diseño oficial', () => {
    expect(contra('131', 'Pág. 1', f.slice(CABECERA, CABECERA + 831))).toEqual([])
    expect(contra('131', 'DPA', f.slice(CABECERA + 831, CABECERA + 831 + 598))).toEqual([])
    expect(contra('131', 'DID', f.slice(CABECERA + 831 + 598, -18))).toEqual([])
    expect(f.endsWith('</T131020264T0000>')).toBe(true)
    for (const k of CASILLAS_131) expect([k, campo('131', 'Pág. 1', f.slice(CABECERA), new RegExp(`\\[${k}\\]`))]).toEqual([k, String(C131[k]).padStart(17, '0')])
  })
  it('lo que no cuadra no sale', () => {
    const dice = (p: Partial<DatosFichero131>) => fallos131(d131(p)).join(' ')
    expect(dice({})).toBe('')
    expect(dice({ nombre: 'ANA PEREZ' })).toMatch(/«APELLIDOS, NOMBRE»/)
    expect(dice({ actividades: [] })).toMatch(/La casilla 01 .* suma de los rendimientos/)
    expect(dice({ detalle: [] })).toMatch(/Falta el detalle/)
    expect(dice({ iban: '' })).toMatch(/hace falta la cuenta/)
    expect(dice({ casillas: { ...C131, '10': 1 } })).toMatch(/La casilla 10/)
  })
  it('el que manda Sumied, con los datos de la base, es el mismo', () => {
    const x = { ejercicio: 2026, periodo: '4T', nif: '00000000T', nombre: 'PEREZ INVENTADO', nombre_pila: 'ANA', tipo: 'U', iban: 'ES0000000000000000000000', casillas: Object.fromEntries(CASILLAS_131.map((k) => [k, C131[k] / 100])), detalle: JSON.parse(JSON.stringify(detalle131(d131()))) }
    expect(envio131(x, { version: '', nifDesarrollo: '' })).toBe(f)
    expect(() => envio131({ ...x, detalle: null }, { version: '', nifDesarrollo: '' })).toThrow(/Falta el detalle/)
    // El detalle lo manda la pantalla: no puede cambiar quién, cuánto ni con qué cuenta.
    const ajeno = { ...(x.detalle as object), iban: 'ES1111111111111111111111', nif: '11111111H', tipo: 'I', casillas: { ...C131, '15': 1 } }
    expect(envio131({ ...x, detalle: ajeno }, { version: '', nifDesarrollo: '' })).toBe(f)
  })
})

it('el NIF de una persona: DNI, NIE y los K, L, M; el de una sociedad, no', () => {
  expect(['00000000T', 'X0000000T', 'K0000000A'].map(nifDePersona)).toEqual([true, true, true])
  expect(['B00000000', '00000000A', '0000000T', ''].map(nifDePersona)).toEqual([false, false, false, false])
})
