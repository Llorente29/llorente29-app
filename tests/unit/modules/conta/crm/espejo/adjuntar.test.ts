// ESPJ2 · Dejar un archivo en una tarea desde el servidor: lo que se pide se comprueba entero, el Excel lleva lo que se
// mandó y la misma petición dos veces deja un solo archivo.
import * as XLSX from 'xlsx'
import { describe, expect, it } from 'vitest'
import { adjuntar, hacerLibro, leerPeticion, type LibreriaExcel, type Sitio } from '../../../../../../supabase/functions/conta-crm-tarea-espejo/adjuntar'

const TAREA = '00000000-0000-4000-8000-0000000000a1'
const CUENTA = '00000000-0000-4000-8000-0000000000c1'
const DOC = '00000000-0000-4000-8000-0000000000d1'
const hojas = [{ nombre: 'QBO', filas: [['Proveedor', 'Importe', 'Nº'], ['Proveedor Uno', 3485.65, 12], ['Proveedor Dos', 180, 13]] }]
const pide = (c: Record<string, unknown> = {}) => leerPeticion({ tarea: TAREA, nombre: 'Documentos que faltan (25-12).xlsx', texto: 'La lista.', hojas, ...c })
const libro = async (h: Parameters<typeof hacerLibro>[1]) => hacerLibro(XLSX as unknown as LibreriaExcel, h)

function falso(o: { existe?: boolean; documento?: Uint8Array } = {}) {
  const visto = { archivos: [] as Parameters<Sitio['apuntar']>[0][], subidos: new Map<string, Uint8Array>(), mensajes: [] as string[] }
  const s: Sitio = {
    tarea: async () => (o.existe === false ? null : { cuenta: CUENTA }),
    hay: async (_t, n) => visto.archivos.some((a) => a.nombre === n),
    documento: async () => o.documento ?? new Uint8Array([1, 2, 3]),
    subir: async (r, b) => { visto.subidos.set(r, b) },
    mensaje: async (_c, _t, x) => { visto.mensajes.push(x); return `m${visto.mensajes.length}` },
    apuntar: async (a) => { visto.archivos.push(a); return `a${visto.archivos.length}` },
  }
  return { s, visto }
}

describe('dejar un archivo en una tarea', () => {
  it('con filas: hace el Excel, escribe el mensaje y lo ata a él', async () => {
    const { s, visto } = falso()
    expect(await adjuntar(pide(), s, libro, () => 'x1')).toMatchObject({ archivo: 'a1', ya_estaba: false })
    const [a] = visto.archivos
    expect(a).toMatchObject({ cuenta: CUENTA, tarea: TAREA, comentario: 'm1', nombre: 'Documentos que faltan (25-12).xlsx', ruta: `${CUENTA}/tarea/${TAREA}/x1-Documentos_que_faltan_25-12_.xlsx`, tipo: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
    expect(visto.mensajes).toEqual(['La lista.'])
    const l = XLSX.read(visto.subidos.get(a.ruta)!, { type: 'array', cellNF: true })
    expect(XLSX.utils.sheet_to_json(l.Sheets.QBO, { header: 1 })).toEqual(hojas[0].filas)
    expect([l.Sheets.QBO.B2.z, l.Sheets.QBO.B3.z, l.Sheets.QBO.C2.z]).toEqual(['#,##0.00', '#,##0.00', 'General'])
  })
  it('la misma petición dos veces deja un solo archivo y un solo mensaje', async () => {
    const { s, visto } = falso()
    await adjuntar(pide(), s, libro, () => 'x1')
    expect(await adjuntar(pide(), s, libro, () => 'x2')).toEqual({ archivo: null, ya_estaba: true, bytes: 0 })
    expect([visto.archivos.length, visto.mensajes.length, visto.subidos.size]).toEqual([1, 1, 1])
  })
  it('con un documento de Sumied, lo copia tal cual', async () => {
    const { s, visto } = falso({ documento: new Uint8Array([7, 7]) })
    await adjuntar(leerPeticion({ tarea: TAREA, nombre: 'factura.pdf', documento: DOC }), s, libro, () => 'x1')
    expect(visto.archivos[0]).toMatchObject({ tipo: 'application/pdf', bytes: 2, comentario: null })
    expect(visto.mensajes).toEqual([])
  })
  it('no deja nada a medias si la tarea no existe, el documento está vacío o pesa demasiado', async () => {
    const de = (o: Parameters<typeof falso>[0]) => { const f = falso(o); return { f, p: adjuntar(leerPeticion({ tarea: TAREA, nombre: 'a.pdf', texto: 'Hola', documento: DOC }), f.s, libro, () => 'x') } }
    for (const [o, frase] of [[{ existe: false }, 'no existe'], [{ documento: new Uint8Array() }, 'vacío'], [{ documento: new Uint8Array(26_214_401) }, '25 MB']] as const) {
      const { f, p } = de(o)
      await expect(p).rejects.toThrow(frase)
      expect([f.visto.archivos.length, f.visto.mensajes.length, f.visto.subidos.size]).toEqual([0, 0, 0])
    }
  })
  it('una petición mala se dice antes de tocar nada', () => {
    const mala = (c: Record<string, unknown>) => () => pide(c)
    expect(() => leerPeticion(null)).toThrow('No se entiende')
    expect(mala({ tarea: 'x' })).toThrow('Falta la tarea')
    expect(mala({ nombre: '../a.xlsx' })).toThrow('nombre')
    expect(mala({ nombre: 'a.pdf' })).toThrow('.xlsx')
    expect(mala({ documento: DOC })).toThrow('una de las dos')
    expect(mala({ hojas: undefined })).toThrow('una de las dos')
    expect(mala({ hojas: [] })).toThrow('ninguna hoja')
    expect(mala({ hojas: [{ nombre: 'A', filas: [['Solo títulos']] }] })).toThrow('debajo de los títulos')
    expect(mala({ hojas: [{ nombre: 'A', filas: [['T'], [{}]] }] })).toThrow('ni texto ni número')
    expect(mala({ hojas: [...hojas, ...hojas] })).toThrow('mismo nombre')
  })
})
