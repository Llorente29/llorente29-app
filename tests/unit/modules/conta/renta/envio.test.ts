// tests/unit/modules/conta/renta/envio.test.ts
//
// REN24 · Presentar una renta: nunca dos veces, nunca otro cliente, y lo que no se sabe se dice. Con el doble de Hacienda, sin red.
import { describe, expect, it } from 'vitest'
import { HaciendaDoble } from '../../../../../supabase/functions/_shared/hacienda/doble'
import { leerXml } from '../../../../../supabase/functions/conta-renta-hacienda/leerXml'
import { presentar, type Dependencias } from '../../../../../supabase/functions/conta-renta-hacienda/presentar'

const NIF = '12345678Z'
const xml = (o: { nif?: string; sale?: string; tipo?: string; ejercicio?: string } = {}) =>
  `<?xml version="1.0" encoding="UTF-8"?><Declaracion modelo="100" ejercicio="${o.ejercicio ?? '2025'}"><DPNIF_D>${o.nif ?? NIF}</DPNIF_D><DP_APENOM_D>DE PRUEBA PERSONA</DP_APENOM_D><DatosEconomicos TIPOTRIBUTACION="${o.tipo ?? '1'}"><RESINGDEV>${o.sale ?? '-450.10'}</RESINGDEV></DatosEconomicos></Declaracion>`
const yaEsta = { ejercicio: '2025', modelo: '100', periodo: '0A', nif: NIF, csv: 'ABCD1234EFGH5678', expediente: 'X', justificante: '1', justificanteAnterior: null, fechaHora: '2026-05-01T10:00:00' }

/** Hacienda admite lo que le llega, salvo que se le diga otra cosa. */
function montar(o: { escenario?: HaciendaDoble['escenario']; ya?: boolean; pendiente?: boolean; alPresentar?: () => void; errores?: { codigo: string; texto: string }[] } = {}) {
  const h = new HaciendaDoble({ presentadas: o.ya ? [yaEsta] : [] }), pasos: string[] = []
  h.presentar = () => {
    pasos.push('presentar')
    if (o.escenario) { h.escenario = o.escenario; return (HaciendaDoble.prototype.presentar).call(h, { cert: 'c', key: 'k' }, { modelo: '100', ejercicio: 2025, periodo: '0A', fichero: '', firmante: { nif: NIF, nombre: 'X' } }) }
    if (o.errores) return Promise.resolve({ ok: false, errores: o.errores })
    h.presentadas.push(yaEsta)
    return Promise.resolve({ ok: true, csv: yaEsta.csv, fecha: '', hora: '', expediente: '', justificante: '', nifPresentador: '', tipoRepresentacion: '', nifDeclarante: NIF, nrc: null, importe: null, urlPdf: h.urlPdfDeCsv(yaEsta.csv), avisos: [], advertencias: [] })
  }
  const d: Dependencias = {
    hacienda: h, material: { cert: 'c', key: 'k' }, firmante: { nif: '00000000T', nombre: 'DESPACHO DE PRUEBA' },
    abrir: async (f) => { pasos.push(`abrir ${f.resultadoCents} ${f.modalidad}`); return { id: 'e1', pendiente: !!o.pendiente } },
    cerrar: async (_, estado, csv) => { pasos.push(`cerrar ${estado}${csv ? ` ${csv}` : ''}`) },
    guardarPdf: async () => { pasos.push('pdf') },
  }
  return { h, pasos, ya: (x = xml()) => presentar(x, { nif: NIF, ejercicio: 2025 }, d) }
}

describe('leer el fichero', () => {
  it('de quién es, qué sale y cómo', () => {
    expect(leerXml(xml())).toEqual({ nif: NIF, nombre: 'DE PRUEBA PERSONA', ejercicio: 2025, resultadoCents: -45_010, modalidad: 'individual' })
    expect(leerXml(xml({ sale: '19.99', tipo: '2' }))).toMatchObject({ resultadoCents: 1_999, modalidad: 'conjunta' })
  })
  it('uno a medias, repetido o con saltos no vale', () => {
    for (const x of ['', xml().replace(/<DP_APENOM_D>.*<\/DP_APENOM_D>/, ''), xml().replace('</Declaracion>', ''), xml().replace('modelo="100"', 'modelo="130"'), xml().replace('</DPNIF_D>', '</DPNIF_D><DPNIF_D>00000000T</DPNIF_D>'), xml({ sale: '1,00' }), xml().replace('<DPNIF_D>', '\n<DPNIF_D>')]) expect(leerXml(x)).toBeNull()
  })
})

describe('presentar', () => {
  it('bien: reserva, pregunta, manda, apunta y guarda el justificante', async () => {
    const m = montar()
    expect(await m.ya()).toMatchObject({ estado: 'presentada', csv: yaEsta.csv })
    expect(m.pasos).toEqual(['abrir -45010 individual', 'presentar', 'cerrar presentada ABCD1234EFGH5678', 'pdf'])
    expect(m.h.llamadas[0]).toMatchObject({ servicio: 'consultar', peticion: { NIF, ANR: 'DE PRUEBA PERSONA', MOD: '100', EJF: '2025', PER: '0A' } })
  })
  it('de otro cliente o de otro año: ni se reserva', async () => {
    const m = montar()
    expect(await m.ya(xml({ nif: '00000000T' }))).toMatchObject({ estado: 'no_enviada' })
    expect(await m.ya(xml({ ejercicio: '2024' }))).toMatchObject({ estado: 'no_enviada' })
    expect(m.pasos).toEqual([])
  })
  it('si Hacienda ya la tiene, no se manda otra', async () => {
    const m = montar({ ya: true })
    expect(await m.ya()).toMatchObject({ estado: 'rechazada' })
    expect(m.pasos).toEqual(['abrir -45010 individual', 'cerrar rechazada'])
  })
  it('si no se puede preguntar antes, no se manda', async () => {
    for (const [escenario, dice] of [['tiempo', 'Hacienda no contesta.'], ['rara', 'Hacienda ha contestado a la consulta algo que no se entiende.']] as const) {
      const m = montar(); m.h.escenario = escenario
      expect(await m.ya()).toEqual({ estado: 'no_enviada', mensaje: `${dice} No se ha enviado nada: prueba más tarde.` })
      expect(m.pasos).not.toContain('presentar')
    }
  })
  it('con errores, se dicen y se puede volver a mandar', async () => {
    const m = montar({ errores: [{ codigo: 'E254', texto: 'No cuadra la cuota.' }] }), r = await m.ya()
    expect(r.estado).toBe('rechazada'); expect(r.mensaje).toContain('No cuadra la cuota.')
    expect(m.pasos.at(-1)).toBe('cerrar rechazada')
  })
  it('si corta a medias o contesta algo raro, no se sabe; con el certificado roto, no ha salido', async () => {
    for (const e of ['tiempo', 'rara'] as const) { const m = montar({ escenario: e }); expect((await m.ya()).estado).toBe('sin_saber'); expect(m.pasos.at(-1)).toBe('cerrar sin_saber') }
    const m = montar({ escenario: 'certificado' }); expect((await m.ya()).estado).toBe('no_enviada'); expect(m.pasos.at(-1)).toBe('cerrar rechazada')
  })
  it('una a medias: se pregunta antes, y nunca se manda en la misma vez', async () => {
    const llego = montar({ pendiente: true, ya: true })
    expect(await llego.ya()).toMatchObject({ estado: 'presentada', csv: yaEsta.csv })
    const no = montar({ pendiente: true })
    expect((await no.ya()).estado).toBe('no_enviada')
    const nada = montar({ pendiente: true }); nada.h.escenario = 'tiempo'
    expect((await nada.ya()).estado).toBe('sin_saber')
    for (const m of [llego, no, nada]) expect(m.pasos).not.toContain('presentar')
    expect(nada.pasos).toHaveLength(1)
  })
  it('sin el PDF, la renta queda presentada igual', async () => {
    const m = montar(); m.h.pdf = () => Promise.reject(new Error('x'))
    expect(await m.ya()).toMatchObject({ estado: 'presentada' })
    expect(m.pasos.at(-1)).toBe('cerrar presentada ABCD1234EFGH5678')
  })
})
