// WAF1 · Los ficheros que los clientes mandan por WhatsApp. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import { ficherosDeHistorial, mensajesDeHistorial, paginaSiguiente } from '../../../supabase/functions/conta-crm-bitrix-copia/copia'
import { adjuntosDelChat, bajarDeBitrix } from '../../../supabase/functions/_shared/drive/whatsapp'
import { destino } from '../../../supabase/functions/_shared/drive/guardar'
import { estadoDe, soloMirar } from '../../../supabase/functions/_shared/drive/control'
import { juntar, type CorreoControl } from '../../../src/modules/conta/services/driveControlService'

const historial = (params: (id: number) => unknown, clave = 'senderid') => ({ result: {
  users: { 7: { id: 7, connector: true }, 1: { id: 1, connector: false } },
  message: {
    10: { id: 10, [clave]: 7, date: '2026-12-10T09:00:00+01:00', text: '', params: params(500) },
    11: { id: 11, [clave]: 7, date: '2026-12-10T09:01:00+01:00', text: 'La factura', params: params(501) },
    12: { id: 12, [clave]: 1, date: '2026-12-10T09:02:00+01:00', text: 'Gracias', params: params(502) },
    13: { id: 13, [clave]: 7, date: '2026-12-10T09:03:00+01:00', text: 'Ya está', params: [] },
  },
  files: {
    500: { id: 500, name: 'ticket.jpg', size: 90000, date: '2026-12-10T09:00:00+01:00', authorid: 7 }, 501: { id: 501, name: 'factura.pdf', size: 1200, date: '2026-12-10T09:01:00+01:00', authorid: 7 },
    502: { id: 502, name: 'del-despacho.pdf', size: 10, date: '2026-12-10T09:02:00+01:00', authorid: 1 },
  },
} })

describe('WAF1 · los ficheros de una conversación', () => {
  for (const [que, p] of [['FILE_ID', (id: number) => ({ FILE_ID: [id] })], ['fileId', (id: number) => ({ fileId: [id] })], ['FILE_ID como objeto', (id: number) => ({ FILE_ID: { 0: id } })]] as const) {
    it(`salen los del cliente, también sin texto (${que})`, () => {
      const r = ficherosDeHistorial(historial(p))
      expect(r.map((m) => [m.id, m.ficheros.map((f) => f.nombre)])).toEqual([['10', ['ticket.jpg']], ['11', ['factura.pdf']]])
    })
  }
  it('el mensaje con solo un fichero no salía en la copia del texto: por eso va aparte', () => {
    expect(mensajesDeHistorial(historial((id) => ({ FILE_ID: [id] }))).map((m) => m.id)).not.toContain('10')
  })
  it('un fichero del cliente que ningún mensaje reclama no se pierde; el del despacho no cuenta', () => {
    expect(ficherosDeHistorial(historial(() => ({}))).map((m) => m.ficheros[0].nombre)).toEqual(['ticket.jpg', 'factura.pdf'])
  })
  it('un historial sin ficheros o vacío no da nada', () => {
    expect(ficherosDeHistorial({ result: { message: [], users: [], files: [] } })).toEqual([])
    expect(ficherosDeHistorial(null)).toEqual([])
  })
  it('sigue a la página siguiente mientras la haya', () => {
    expect(paginaSiguiente({ result: { hasNextPage: true, nextId: 9, nextDate: 'd' } })).toEqual({ LAST_ID: 9, LAST_DATE: 'd' })
    expect(paginaSiguiente({ result: { hasNextPage: false, nextId: 9 } })).toBeNull()
    expect(paginaSiguiente({ result: {} })).toBeNull()
  })
})

describe('WAF1 · qué se guarda', () => {
  it('fotos, PDF, Excel y ZIP; las notas de voz, los vídeos y las pegatinas no son documentos', () => {
    const a = adjuntosDelChat(['a.pdf', 'b.jpg', 'c.xlsx', 'd.zip', 'voz.ogg', 'v.mp4', 's.webp'].map((nombre, i) => ({ id: String(i), nombre, bytes: 50_000 })))
    expect(a.map((x) => x.nombre)).toEqual(['a.pdf', 'b.jpg', 'c.xlsx', 'd.zip'])
    expect(estadoDe(soloMirar(a, 'sin_cliente'))).toBe('falta')
    expect(estadoDe(soloMirar(adjuntosDelChat([{ id: '1', nombre: 'voz.ogg', bytes: 9 }]), 'sin_cliente'))).toBe('completo')
  })
  it('una foto pequeña del chat es una foto, no un logo', () => {
    expect(soloMirar(adjuntosDelChat([{ id: '1', nombre: 'ticket.jpg', bytes: 2_000 }]), 'sin_cliente')[0]).toMatchObject({ e: 'falta', m: 'sin_cliente' })
  })
  it('van a la carpeta del mes, con «whatsapp» en el nombre', () => {
    expect(destino('2026-12-10T09:00:00+01:00', 'whatsapp', 'a.pdf').nombre).toBe('2026-12-10 whatsapp - a.pdf')
  })
})

describe('WAF1 · bajar de Bitrix24', () => {
  const portal = 'https://inventado.bitrix24.es/rest/1/clave/'
  const nada = async () => {}
  const red = (json: unknown, fichero = new Uint8Array([1, 2, 3]), estado = 200) => {
    const pedidos: string[] = []
    return { pedidos, pedir: async (u: string) => { pedidos.push(u); return u.includes('disk.file.get') ? new Response(JSON.stringify(json)) : new Response(fichero, { status: estado }) } }
  }
  const bien = { result: { NAME: 'a.pdf', SIZE: '3', DOWNLOAD_URL: 'https://inventado.bitrix24.es/disk/baja?x=1' } }
  it('baja el fichero entero y solo lee', async () => {
    const r = red(bien)
    expect(await bajarDeBitrix(r.pedir, portal, nada, '5')).toEqual(new Uint8Array([1, 2, 3]))
    expect(r.pedidos).toEqual([`${portal}disk.file.get.json`, 'https://inventado.bitrix24.es/disk/baja?x=1'])
  })
  it('si no está o no deja leerlo, falta; si Bitrix24 falla o llega a medias, se vuelve a probar', async () => {
    expect(await bajarDeBitrix(red({ error: 'ERROR_NOT_FOUND' }).pedir, portal, nada, '5')).toBeNull()
    expect(await bajarDeBitrix(red({ error: 'ACCESS_DENIED' }).pedir, portal, nada, '5')).toBeNull()
    await expect(bajarDeBitrix(red({ error: 'INTERNAL_SERVER_ERROR' }).pedir, portal, nada, '5')).rejects.toThrow()
    await expect(bajarDeBitrix(red(bien, new Uint8Array([1])).pedir, portal, nada, '5')).rejects.toThrow(/entero/)
    await expect(bajarDeBitrix(red(bien, undefined, 502).pedir, portal, nada, '5')).rejects.toThrow(/502/)
  })
  it('no baja nada de otro sitio', async () => {
    await expect(bajarDeBitrix(red({ result: { DOWNLOAD_URL: 'https://otro.example/a' } }).pedir, portal, nada, '5')).rejects.toThrow(/otro sitio/)
  })
})

it('WAF1 · la lista junta el correo y WhatsApp, por fecha y con las cuentas sumadas', () => {
  const f = (gmail_id: string, momento_at: string, buzon: string | null) => ({ gmail_id, momento_at, buzon }) as CorreoControl
  const r = juntar({ hay: true, cuentas: { completo: 2, 'falta:sin_cliente': 1 }, lista: [f('a', '2026-12-02T00:00:00Z', 'b')] }, { cuentas: { completo: 3, otros: 1 }, lista: [f('bitrix:1', '2026-12-03T00:00:00Z', null)] })
  expect(r.cuentas).toEqual({ completo: 5, 'falta:sin_cliente': 1, otros: 1 })
  expect(r.lista!.map((x) => x.gmail_id)).toEqual(['bitrix:1', 'a'])
})
