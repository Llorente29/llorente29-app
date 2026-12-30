// FIR1, CAR1 y VER1 · Los textos para el cliente y «¿Es de verdad?». Todo inventado (T11).
import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { FilaDehu } from '@/modules/conta/certificados/firmas'
import { pasoDe, quienFirma, redactar, type Peticion } from '@/modules/conta/certificados/firmas/modelo'
import { redactarCarta } from '@/modules/conta/notificaciones/cliente/carta'
import { dominios, examinar, imita, oficial, repetidas } from '@/modules/conta/notificaciones/cliente/sospecha'
import type { Notificacion } from '@/modules/conta/notificaciones/modelo'

const AHORA = new Date('2026-12-30T12:00:00Z')
const fila = (x: Partial<FilaDehu> = {}): FilaDehu => ({ party_id: 'p', cliente: 'Panadería Inventada', nif: 'B00000000', estado: 'sin_pedir', pedida_el: null, firmada_el: null, retirada_el: null, correcta_at: null, fallo: null, certificado_hasta: null, ...x })
const nota = (x: Partial<Notificacion> = {}): Notificacion => ({
  id: 'n', party_id: 'p', cliente: 'Panadería Inventada', nif: 'B00000000', notificado: null, organismo: 'Agencia Tributaria', via: 'dehu', tipo: 'requerimiento', asunto: 'IVA inventado', detalle: null, referencia: null,
  puesta_at: '2026-12-28T09:00:00Z', abrir_hasta: '2027-01-07T22:59:00Z', estado: 'sin_abrir', estado_origen: null, abierta_at: null, abierta_por: null, plazo_hasta: null, contestada_at: null, responsable_id: null, responsable: null, tarea_id: null, origen: 'manual', creado_at: '2026-12-28T09:00:00Z', documentos: 0, ...x })
const R = { nombre: 'Despacho Inventado SL', nif: 'B00000000', contacto: 'Ana Inventada' }

describe('FIR1 · la petición de firma', () => {
  it('firma el despacho solo si custodia un certificado en vigor', () => {
    const c = (donde: 'cliente' | 'despacho' | 'no_se', caduca_el = '2027-05-01') => [{ party_id: 'p', donde, caduca_el }]
    expect([quienFirma([], AHORA), quienFirma(c('cliente'), AHORA), quienFirma(c('no_se'), AHORA), quienFirma(c('despacho', '2026-12-01'), AHORA), quienFirma(c('despacho'), AHORA)]).toEqual(['cliente', 'cliente', 'cliente', 'cliente', 'despacho'])
  })
  it('si firma el despacho pide permiso; si firma el cliente, los pasos y nunca su clave', () => {
    const d = redactar(fila(), 'despacho', R, AHORA), c = redactar(fila({ certificado_hasta: '2026-12-01' }), 'cliente', R, AHORA)
    expect(d).toContain('No lo haremos sin tu permiso')
    expect(d).not.toContain('Gran Destinatario')
    expect(c).toContain('caducó el')
    expect(c).toContain('No nos mandes tu certificado ni tu contraseña')
  })
  it('cada cliente está en un solo paso', () => {
    const p = { party_id: 'p', quien: 'cliente', texto: 'x', preparada_at: '', revisada_at: null } as Peticion
    expect([pasoDe(fila({ nif: null }), undefined, AHORA), pasoDe(fila(), undefined, AHORA), pasoDe(fila(), p, AHORA), pasoDe(fila({ estado: 'retirada' }), { ...p, revisada_at: 'x' }, AHORA), pasoDe(fila({ estado: 'pedida', pedida_el: '2026-12-20' }), p, AHORA),
      pasoDe(fila({ estado: 'pedida', pedida_el: '2026-12-01' }), p, AHORA), pasoDe(fila({ estado: 'firmada' }), p, AHORA)]).toEqual(['sin_nif', 'sin_preparar', 'por_revisar', 'revisada', 'pedida', 'insistir', 'firmada'])
  })
})

describe('CAR1 · la carta en sencillo', () => {
  it('dice el plazo que consta y cambia cuando cambia la notificación', () => {
    expect(redactarCarta(nota())).toContain('Todavía no se ha abierto')
    expect(redactarCarta(nota({ estado: 'abierta', plazo_hasta: '2027-01-15' }))).toMatch(/El plazo termina el .*15/)
    expect(redactarCarta(nota({ estado: 'abierta' }))).toContain('no consta ningún plazo')
    expect(redactarCarta(nota({ estado: 'contestada', contestada_at: '2026-12-29T09:00:00Z' }))).not.toContain('Si es grave')
  })
  it('con el documento leído dice qué piden y los importes, sin darlos por debidos; cerrada, no', () => {
    const l = { modelo: '303', impuesto: 'IVA', ejercicio: 2025, periodos: ['1T'], pide: ['Las facturas recibidas'], facturas: [], importes: [{ concepto: 'Cuota', importe: 1234.5, periodo: null, casilla: null, declarado: null, comprobado: null }], motivos: [], recurso: [], donde: null, resumen: null }
    const t = redactarCarta(nota({ tipo: 'algo_nuevo' }), l)
    expect(t).toContain('IVA, 1.º trimestre de 2025.')
    expect(redactarCarta(nota(), { ...l, periodos: ['03'] })).toContain('IVA, marzo de 2025.')
    expect(t).toContain('- Las facturas recibidas')
    expect(t).toMatch(/No quiere decir que haya que pagarlos[^]*Cuota: 1\.234,50/)
    expect(t).not.toContain('Todavía tenemos que ver')
    expect(redactarCarta(nota({ estado: 'archivada' }), l)).not.toContain('Qué piden')
  })
  it('un embargo dice que no pague; un tipo desconocido no supone nada', () => {
    expect(redactarCarta(nota({ tipo: 'embargo' }))).toContain('No pagues a quien aparece en ella')
    expect(redactarCarta(nota({ tipo: 'algo_nuevo' }))).toContain('Todavía tenemos que ver qué piden')
  })
})

describe('VER1 · ¿es de verdad?', () => {
  it('distingue lo oficial de lo que lo imita', () => {
    expect(['correo.gob.es', 'sede.agenciatributaria.gob.es', 'dehu.redsara.es', 'gob.es'].map(oficial)).toEqual([true, true, true, true])
    expect(['correo-gob.es', 'correo.gob.app', 'agenciatributaria.gob.es.inventado.example', 'dehu-avisos.example'].map(imita)).toEqual([true, true, true, true])
    expect(['correo.gob.es', 'panaderia.example', 'dogobar.example'].map(imita)).toEqual([false, false, false])
  })
  it('saca los dominios de enlaces y direcciones, también el que se esconde tras una arroba', () => {
    expect(dominios('Entra en https://dehu.redsara.es@malo.example/x o escribe a a@correo-gob.es.')).toEqual(expect.arrayContaining(['malo.example', 'correo-gob.es']))
  })
  it('el caso que publica Hacienda (noreply-dehu en correo-gob.es) sale como falso', () => {
    expect(examinar({ remitente: 'DEHú <noreply-dehu@correo-gob.es>', texto: 'Aviso de cortesía de una nueva notificación' }, []).propuesta).toBe('falsa')
    expect(examinar({ remitente: '', texto: 'Su devolución: https://bit.ly/inventado' }, []).propuesta).toBe('falsa')
  })
  it('un remitente oficial no basta: solo se confirma con la referencia en el buzón', () => {
    const m = { remitente: 'noreply.dehu@correo.gob.es', texto: 'Tiene una notificación con identificador INV-2026/0001.' }
    expect(examinar(m, []).propuesta).toBe('sin_confirmar')
    expect(examinar(m, [nota({ referencia: 'INV20260001' })])).toMatchObject({ propuesta: 'en_buzon', notificacion_id: 'n' })
    expect(examinar({ ...m, remitente: 'x@correo-gob.es' }, [nota({ referencia: 'INV20260001' })]).propuesta).toBe('falsa')
  })
  it('ve una campaña cuando otro cliente trae el mismo remitente', () => {
    const f = (id: string, party_id: string, remitente: string) => ({ id, party_id, remitente })
    const filas = [f('1', 'a', 'x@malo.example'), f('2', 'b', 'y@malo.example'), f('3', 'a', 'z@malo.example'), f('4', 'c', 'w@correo.gob.es')]
    expect([repetidas(filas, filas[0]), repetidas(filas, filas[3])]).toEqual([1, 0])
  })
})

it('nada de esto envía: ni funciones de envío, ni tareas, ni avisos', () => {
  const de = (d: string) => readdirSync(d).map((f) => readFileSync(`${d}/${f}`, 'utf8'))
  const sql = readFileSync('supabase/migrations/20261230T2320_lxwlr8_fir1_firmas_carta_sospecha.sql', 'utf8')
  for (const t of [...de('src/modules/conta/notificaciones/cliente'), ...de('src/modules/conta/certificados/firmas')]) expect(t).not.toMatch(/functions\.invoke|mailto:|wa\.me|fetch\(/)
  expect(sql.replace(/--.*$/gm, '')).not.toMatch(/http_post|conta_crm_tarea|conta_crm_aviso|pg_notify|cron\./i)
})
