// tests/unit/modules/conta/erp10/urlDocumento.test.ts
//
// X36b · El PDF de cada emitida que sale a ERP10 por Excel, por «Url documento» (columna 39, Campo056). La llave la da la
// base: su prueba es supabase/staging/sql/20261130_x36b_url_documento_prueba.sql.
import { describe, expect, it } from 'vitest'
import { columnas } from '../../../../../supabase/functions/_shared/diezExcel.ts'
import { XML_EXPEDIDAS } from '@/modules/conta/erp10/configuracion'
import { COLUMNA_URL_DOCUMENTO, conUrlDocumento, cuentaUrls, urlDelPdf, XML_EXPEDIDAS_CON_URL } from '@/modules/conta/erp10/urlDocumento'
import { prepararDescarga } from '@/modules/conta/erp10/salida'
import { huellaFila } from '@/modules/conta/erp10/ficheros'
import type { Salida } from '@/modules/conta/erp10/salida'

const LLAVE = '0123456789abcdef0123456789abcdef'

describe('X36b · «Url documento» en las emitidas', () => {
  it('la configuración que se carga en ERP10 lleva «Url documento» (056) en la columna 39, y lo de antes igual (X36c: más NIF, nombre y retención detrás)', () => {
    const antes = columnas(XML_EXPEDIDAS)
    const ahora = columnas(XML_EXPEDIDAS_CON_URL)
    expect(ahora['056']).toBe(COLUMNA_URL_DOCUMENTO)
    expect(ahora['057']).toBe(antes['057'])   // «Ruta documento», donde estaba
    const nuevos = ['056', '003', '005', '034', '035', '036', '037', '038']
    expect(Object.fromEntries(Object.entries(ahora).filter(([k]) => !nuevos.includes(k)))).toEqual(antes)
    expect(Object.values(antes)).not.toContain(COLUMNA_URL_DOCUMENTO)   // la 39 estaba libre
  })
  it('la dirección es la de conta-pdf con su llave; una base sin https o una llave rara no dan dirección', () => {
    expect(urlDelPdf('https://abc.supabase.co/', LLAVE)).toBe(`https://abc.supabase.co/functions/v1/conta-pdf/${LLAVE}`)
    expect(urlDelPdf('http://abc.supabase.co', LLAVE)).toBeNull()
    expect(urlDelPdf('https://abc.supabase.co', 'XYZ')).toBeNull()
    expect(urlDelPdf('', LLAVE)).toBeNull()
  })
  it('la URL va en la columna 39 del libro y la fila de origen no cambia', () => {
    const fila = ['a', 'b', 3]
    const con = conUrlDocumento(fila, 'https://x/functions/v1/conta-pdf/' + LLAVE)
    expect(con).toHaveLength(39)
    expect(con[38]).toBe('https://x/functions/v1/conta-pdf/' + LLAVE)
    expect(con.slice(0, 3)).toEqual(['a', 'b', 3])
    expect(fila).toEqual(['a', 'b', 3])
    expect(conUrlDocumento(fila, null)[38]).toBe('')
  })
  it('cuenta las que van con su PDF y dice cuáles no', () => {
    const urls = new Map([['e1', 'https://x/1']])
    expect(cuentaUrls([{ entryId: 'e1', numero: '2026/1/1' }, { entryId: 'e2', numero: '2026/S/4' }], urls)).toEqual({ con: 1, sin: ['2026/S/4'] })
  })
  it('el libro lleva la URL; la huella de la fila con la que se apunta lo que sale, no (lo ya salido no se ve distinto)', async () => {
    const fila = ['2026-11-29', '43000361', '2026/1/1', 121]
    const x = { ficheros: { subcuentas: [], expedidas: [{ entryId: 'e1', fila }], recibidas: [], asientos: [], dias: [], pdfs: [] } } as unknown as Salida
    const sin = await prepararDescarga(x)
    const con = await prepararDescarga(x, new Map([['e1', `https://x/functions/v1/conta-pdf/${LLAVE}`]]))
    expect(con.partidas).toEqual(sin.partidas)
    expect(con.partidas[0].huella).toBe(await huellaFila(fila))
    expect(con.libros[0].huella).not.toBe(sin.libros[0].huella)
  })
})
