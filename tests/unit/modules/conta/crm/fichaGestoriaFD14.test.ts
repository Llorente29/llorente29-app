// FD14 · Documentos de la ficha: el modelo (sin red ni pantalla) y las piezas que deben estar. Datos inventados (T11).
// Nombres de función, tabla y bucket entre comillas comprobados contra supabase/migrations/20261217T2113_fd14_documentos.sql
// y 20261211T2010_crm05_tareas.sql (regla 40).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  contarRequeridos, diasParaCaducar, lineaRequerido, MAX_DOCUMENTO, ordenarRequeridos, pedibles, problemaArchivo, proximoLunes,
  repartirArchivos, sugerirRequerido, textoPeticion, tipoPorContenido, type ArchivoCliente, type RequeridoCliente,
} from '@/modules/conta/crm/clientes/ficha/modeloDocumentos'

const HOY = '2026-12-17'
const req = (id: string, estado: RequeridoCliente['estado'], o: Partial<RequeridoCliente> = {}): RequeridoCliente => ({
  id, nombre: `Documento ${id}`, tipo_cliente: null, caduca_meses: null, estado, archivo_id: estado === 'tiene' || estado === 'caducado' ? `a-${id}` : null,
  caduca_el: null, pedido_at: null, ...o,
})
const arch = (id: string, o: Partial<ArchivoCliente> = {}): ArchivoCliente => ({
  id, nombre: `${id}.pdf`, ruta: `x/cliente/y/${id}.pdf`, tipo_mime: 'application/pdf', bytes: 100, subido_por: null, creado_at: '2026-12-01T10:00:00Z',
  requerido_id: null, caduca_el: null, origen: 'subido', origen_mensaje_id: null, archivado_at: null, archivado_por: null, sustituido_por: null, ...o,
})
const bytes = (...b: number[]) => new Uint8Array(b)
const PDF = bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31)
const ZIP = bytes(0x50, 0x4b, 0x03, 0x04, 0, 0)

describe('FD14 · requeridos', () => {
  it('regla 7: se ven todos, con caducado y falta arriba y lo que tiene abajo', () => {
    const l = [req('t', 'tiene'), req('p', 'pedido'), req('f', 'falta'), req('c', 'caducado', { caduca_el: '2026-12-01' })]
    expect(ordenarRequeridos(l, HOY).map((r) => r.id)).toEqual(['c', 'f', 'p', 't'])
  })
  it('dentro de «tiene», el que caduca antes va primero', () => {
    const l = [req('a', 'tiene', { caduca_el: '2027-06-01' }), req('b', 'tiene', { caduca_el: '2026-12-30' }), req('c', 'tiene')]
    expect(ordenarRequeridos(l, HOY).map((r) => r.id)).toEqual(['b', 'a', 'c'])
  })
  it('«3 de 6 requeridos»', () => {
    const l = [req('1', 'tiene'), req('2', 'tiene'), req('3', 'tiene'), req('4', 'falta'), req('5', 'pedido'), req('6', 'caducado')]
    expect(contarRequeridos(l).texto).toBe('3 de 6 requeridos')
    expect(contarRequeridos([req('1', 'falta')]).texto).toBe('0 de 1 requerido')
  })
  it('caduca en N días solo a 30 días o menos; caducado en rojo con su fecha', () => {
    expect(diasParaCaducar('2026-12-29', HOY)).toBe(12)
    expect(lineaRequerido(req('a', 'tiene', { caduca_el: '2026-12-29' }), HOY)).toBe('Caduca en 12 días')
    expect(lineaRequerido(req('a', 'tiene', { caduca_el: '2026-12-18' }), HOY)).toBe('Caduca en 1 día')
    expect(lineaRequerido(req('a', 'tiene', { caduca_el: '2026-12-17' }), HOY)).toBe('Caduca hoy')
    expect(lineaRequerido(req('a', 'tiene', { caduca_el: '2027-03-01' }), HOY)).toBe('Vale hasta el 01/03/2027')
    expect(lineaRequerido(req('a', 'caducado', { caduca_el: '2026-12-03' }), HOY)).toBe('Caducó el 03/12/2026')
    expect(lineaRequerido(req('a', 'pedido', { pedido_at: '2026-12-15T09:00:00Z' }), HOY)).toBe('Pedido el 15/12/2026')
    expect(lineaRequerido(req('a', 'falta'), HOY)).toBeNull()
  })
  it('se piden los que faltan o caducaron, no los pedidos ni los que tiene', () => {
    expect(pedibles([req('t', 'tiene'), req('p', 'pedido'), req('f', 'falta'), req('c', 'caducado')]).map((r) => r.id)).toEqual(['f', 'c'])
  })
})

describe('FD14 · archivos', () => {
  it('nada se esconde: vigentes, versiones anteriores y archivados por separado', () => {
    const r = repartirArchivos([arch('v'), arch('ant', { sustituido_por: 'v' }), arch('arc', { archivado_at: '2026-12-10T10:00:00Z' })])
    expect([r.vigentes.length, r.anteriores.length, r.archivados.length]).toEqual([1, 1, 1])
  })
  it('el tipo se mira por el contenido', () => {
    expect(tipoPorContenido(PDF)).toBe('pdf')
    expect(tipoPorContenido(bytes(0x89, 0x50, 0x4e, 0x47))).toBe('png')
    expect(tipoPorContenido(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('jpeg')
    expect(tipoPorContenido(ZIP)).toBe('zip')
    expect(tipoPorContenido(bytes(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1))).toBe('office')
    expect(tipoPorContenido(bytes(0x4d, 0x5a, 0x90, 0x00, 0x03))).toBe('desconocido')
  })
  it('un .pdf que por dentro no lo es no se guarda, y lo dice', () => {
    expect(problemaArchivo('factura.pdf', 10, ZIP)).toMatch(/dice ser \.pdf pero por dentro es un zip/)
    expect(problemaArchivo('programa.pdf', 10, bytes(0x4d, 0x5a, 0x90, 0x00, 0x03))).toMatch(/no es un PDF, una imagen/)
    expect(problemaArchivo('escritura.pdf', 10, PDF)).toBeNull()
    expect(problemaArchivo('nominas.xlsx', 10, ZIP)).toBeNull()
  })
  it('tope de tamaño con contenido (regla 8)', () => {
    expect(problemaArchivo('grande.pdf', MAX_DOCUMENTO + 1, PDF)).toMatch(/^«grande\.pdf» ocupa 25 MB y el máximo es 25 MB/)
    expect(problemaArchivo('correo.pdf', 21 * 1024 * 1024, PDF, 20 * 1024 * 1024)).toMatch(/ocupa 21 MB y el máximo es 20 MB/)
    expect(problemaArchivo('vacio.pdf', 0, PDF)).toBe('«vacio.pdf» está vacío.')
  })
})

describe('FD14 · del correo a los documentos', () => {
  const lista = [
    { id: 'hoja', nombre: 'Hoja de encargo firmada', estado: 'falta' as const },
    { id: 'dni', nombre: 'DNI o NIE del titular o administrador', estado: 'tiene' as const },
    { id: 'escr', nombre: 'Escritura de constitución', estado: 'falta' as const },
    { id: 'cert', nombre: 'Certificado digital de la sociedad', estado: 'caducado' as const },
  ]
  it('sugiere el requerido por el nombre del adjunto', () => {
    expect(sugerirRequerido('DNI_inventado_frontal.jpg', lista)).toBe('dni')
    expect(sugerirRequerido('Escritura Constitución.pdf', lista)).toBe('escr')
    expect(sugerirRequerido('hoja-de-encargo-firmada.pdf', lista)).toBe('hoja')
    expect(sugerirRequerido('certificado.p12', lista)).toBe('cert')
    expect(sugerirRequerido('foto-vacaciones.jpg', lista)).toBeNull()
  })
})

describe('FD14 · pedir al cliente', () => {
  it('el recordatorio por defecto es el lunes, al menos a 3 días', () => {
    expect(proximoLunes('2026-12-17')).toBe('2026-12-21') // jueves → lunes
    expect(proximoLunes('2026-12-19')).toBe('2026-12-28') // sábado → el lunes siguiente (el 21 está a 2 días)
    expect(proximoLunes('2026-12-21')).toBe('2026-12-28') // lunes → el siguiente
  })
  it('el texto nombra lo que falta', () => {
    const t = textoPeticion('Cliente Inventado SL', ['Escritura de constitución', 'Poderes del administrador'])
    expect(t.asunto).toBe('Nos faltan 2 documentos')
    expect(t.texto).toContain('· Escritura de constitución\n· Poderes del administrador')
    expect(t.texto).toContain('{enlace}')
    expect(textoPeticion('X', ['Estatutos']).asunto).toBe('Nos falta un documento: Estatutos')
  })
})

describe('FD14 · piezas', () => {
  const sql = readFileSync('supabase/migrations/20261217T2113_fd14_documentos.sql', 'utf8')
  const api = readFileSync('src/modules/conta/crm/clientes/ficha/apiDocumentos.ts', 'utf8')
  it('regla 40: cada función que llama el cliente existe en la migración', () => {
    for (const f of [...api.matchAll(/rpc<[^>]*>\('([a-z_]+)'/g)].map((m) => m[1])) {
      expect(sql, f).toMatch(new RegExp(`create or replace function public\\.${f}\\(`))
    }
  })
  it('regla 9: las funciones con p_party comprueban cuenta y cliente', () => {
    for (const f of ['conta_crm_documentos_cliente', 'conta_crm_documento_guardar', 'conta_crm_documentos_pedir']) {
      const cuerpo = sql.slice(sql.indexOf(`function public.${f}(`))
      expect(cuerpo.slice(0, cuerpo.indexOf('end $$')), f).toContain('_conta_crm_doc_cliente_ok(p_cuenta, p_party)')
    }
  })
  it('nada sale solo: el repaso solo crea tareas, no correos', () => {
    const repaso = sql.slice(sql.indexOf('function public.conta_crm_documentos_repasar('))
    expect(repaso.slice(0, repaso.indexOf('end $$'))).not.toMatch(/mandar_correo|mandar_mensaje/)
  })
  it('ninguna tarjeta de la sección se llama «Documentos»: duplicaría la región de la sección (e2e ficha.spec.ts:79)', () => {
    expect(readFileSync('src/modules/conta/crm/clientes/ficha/secciones/SeccionDocumentos.tsx', 'utf8')).not.toContain('titulo="Documentos"')
  })
  it('la ficha y la bandeja usan las piezas', () => {
    expect(readFileSync('src/modules/conta/crm/clientes/ficha/secciones/SeccionDocumentos.tsx', 'utf8')).toContain('pedirPapeles')
    // Los adjuntos de la Bandeja (y del chat de una tarea) viven en correoPiezas.tsx desde TAUTO (19/12).
    expect(readFileSync('src/modules/conta/crm/correoPiezas.tsx', 'utf8')).toContain('<GuardarAdjunto')
    expect(readFileSync('src/modules/conta/crm/Bandeja.tsx', 'utf8')).toContain("import { Adjuntos, MarcoCorreo, TextoPlano } from '@/modules/conta/crm/correoPiezas'")
  })
})
