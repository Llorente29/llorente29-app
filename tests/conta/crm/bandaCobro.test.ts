// CB2 · La banda de «Revisar el cobro»: el modelo puro sobre lo que devuelve conta_cobro_comprobar. Datos INVENTADOS (T11).
import { describe, expect, it } from 'vitest'
import { bandaCobro, fraseBanda } from '@/modules/conta/gestoria/g05/bandaCobro'
import type { FichaCobro } from '@/modules/conta/crm/clientes/ficha/modeloAsiSeCobra'

const ficha = (id: string, nombre: string, estado: FichaCobro['estado'], comp: Partial<FichaCobro['comprobaciones'][number]>[]): FichaCobro => ({
  party_id: id, nombre, nif: null, tipo: null, tipo_dicho: null, cuotas: 1, mes_cent: 100, correo: null, retencion: null, emite: 'Emisora Inventada', dia_cargo: 4,
  pagador: null, nota: null, frenan: estado === 'frena' ? 1 : 0, avisos: 0, estado,
  comprobaciones: comp.map((c, i) => ({ orden: i + 1, clave: 'x', nivel: 'frena', ok: false, titulo: 'T', detalle: null, arreglo: null, ...c })),
})

describe('bandaCobro', () => {
  const filas = [
    ficha('a', 'Alfa Inventada SL', 'lista', []),
    ficha('d', 'Delta Inventada SL', 'frena', [{ titulo: 'Hay correo para la factura', nivel: 'frena_envio', detalle: 'La ficha no tiene correo de facturas.' }, { titulo: 'Tipo de cliente dicho', nivel: 'aviso' }]),
    ficha('f', 'Fox Inventada SL', 'frena', [{ titulo: 'Hay mandato firmado y vivo' }]),
    ficha('g', 'Gamma Inventada SL', 'aviso', [{ titulo: 'Mismo titular', nivel: 'aviso' }]),
  ]
  const recibos = [{ partyId: 'd', id: 'r-d', numero: null, decision: 'aprobado' }, { partyId: 'f', id: 'r-f', numero: 'NC-2027-00001', decision: 'aprobado' }]
  const b = bandaCobro(filas, recibos)

  it('solo las que frenan, sin contar los avisos como motivos', () => {
    expect(b.fichas).toBe(4)
    expect(b.avisos).toBe(1)
    expect(b.frenan.map((f) => f.nombre)).toEqual(['Delta Inventada SL', 'Fox Inventada SL'])
    expect(b.frenan[0].motivos.map((m) => m.titulo)).toEqual(['Hay correo para la factura'])
    expect(b.frenan[0].motivos[0].soloEnvio).toBe(true)
  })
  it('lleva el recibo y el número para saber si se puede dejar fuera', () => {
    expect(b.frenan[0]).toMatchObject({ reciboId: 'r-d', numero: null, yaFuera: false })
    expect(b.frenan[1]).toMatchObject({ reciboId: 'r-f', numero: 'NC-2027-00001' })
  })
  it('una ficha sin recibo preparado no tiene a qué dejar fuera', () => {
    expect(bandaCobro([filas[1]], []).frenan[0].reciboId).toBeNull()
  })
  it('las ya dejadas fuera no cuentan en la frase', () => {
    expect(fraseBanda(b, 'enero de 2027')).toBe('2 fichas frenan el cobro de enero de 2027: no se les dará número de nota hasta arreglarlas.')
    const fuera = bandaCobro(filas, [{ partyId: 'd', id: 'r-d', numero: null, decision: 'este_mes_no' }, { partyId: 'f', id: 'r-f', numero: null, decision: 'este_mes_no' }])
    expect(fraseBanda(fuera, 'enero de 2027')).toBe('Las 2 fichas que frenaban el cobro de enero de 2027 ya están fuera de este mes.')
    expect(fraseBanda(bandaCobro([filas[1]], []), 'enero de 2027')).toBe('1 ficha frena el cobro de enero de 2027: no se le dará número de nota hasta arreglarla.')
  })
})
