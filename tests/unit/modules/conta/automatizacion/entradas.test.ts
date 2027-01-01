// AUT1 · Ajustes › Automatización: qué dice cada entrada y cuándo avisa de que se ha parado.
import { describe, expect, it } from 'vitest'
import { estadoBanco, estadoCorreo, estadoDrive, estadoProveedores, repartirSolas, textoEsperas } from '@/modules/conta/automatizacion/entradas'
import type { CarpetaDrive } from '@/modules/conta/services/driveService'
import type { DatosFuentes } from '@/modules/conta/lib/puerta'

const AHORA = new Date('2027-01-01T12:00:00Z')
const c = (x: Partial<CarpetaDrive> = {}): CarpetaDrive => ({
  id: 'a', folder_id: 'f', nombre: 'GASTOS', desde: '2026-10-01', activa: true, ultima_pasada_at: '2027-01-01T11:50:00Z',
  ultimo_texto: 'Nada nuevo.', ultimo_fallo: null, facturas: 3, vistos: 5, ...x,
})
const cuando = (iso: string) => iso.slice(0, 10)

describe('AUT1 · Drive', () => {
  it('sin carpeta, encendida y apagada', () => {
    expect(estadoDrive([], AHORA)).toMatchObject({ tono: 'sin', chip: 'Sin carpeta' })
    expect(estadoDrive([c()], AHORA)).toEqual({ tono: 'bien', chip: 'Funciona', texto: 'GASTOS · 3 facturas traídas' })
    expect(estadoDrive([c({ activa: false })], AHORA)).toMatchObject({ tono: 'falta', chip: 'Apagada' })
  })
  it('una que falla o se ha parado no se tapa con otra que va bien', () => {
    expect(estadoDrive([c(), c({ id: 'b', nombre: 'OTRA', ultimo_fallo: 'x', ultimo_texto: 'Google no deja leerla.' })], AHORA)).toEqual({ tono: 'falta', chip: 'Ha fallado', texto: 'OTRA: Google no deja leerla.' })
    expect(estadoDrive([c({ ultima_pasada_at: '2027-01-01T05:00:00Z' })], AHORA)).toMatchObject({ tono: 'duda', chip: 'Parada' })
    expect(estadoDrive([c({ ultima_pasada_at: null })], AHORA)).toMatchObject({ tono: 'duda', chip: 'Sin mirar aún' })
  })
  it('lo que falló en una apagada no cuenta', () => {
    expect(estadoDrive([c(), c({ id: 'b', activa: false, ultimo_fallo: 'x' })], AHORA).tono).toBe('bien')
  })
})

describe('AUT1 · correo, proveedores y banco', () => {
  it('correo', () => {
    expect(estadoCorreo({ direccion: null }, cuando).chip).toBe('Sin crear')
    expect(estadoCorreo({ direccion: 'bar@entrada.ejemplo', activa: false }, cuando).tono).toBe('falta')
    expect(estadoCorreo({ direccion: 'bar@entrada.ejemplo', activa: true, ultimo: null }, cuando).chip).toBe('Nada aún')
    expect(estadoCorreo({ direccion: 'bar@entrada.ejemplo', ultimo: '2026-12-30T10:00:00Z' }, cuando).texto).toBe('bar@entrada.ejemplo · último correo 2026-12-30')
  })
  it('lo que hay que aclarar va delante de lo apuntado', () => {
    expect(estadoProveedores(['@a.es', '@b.es', '@c.es'], 0).texto).toBe('@a.es, @b.es y 1 más')
    expect(estadoProveedores(['@a.es'], 2)).toMatchObject({ tono: 'duda', chip: '2 por aclarar' })
  })
  it('banco: la cuenta peor es la que manda', () => {
    const b = (estado: string, ultima: string | null) => ({ proveedor: 'enable_banking', estado, ultima })
    expect(estadoBanco([], AHORA, cuando).tono).toBe('sin')
    expect(estadoBanco([b('activo', '2027-01-01T02:00:00Z')], AHORA, cuando)).toEqual({ tono: 'bien', chip: 'Funciona', texto: '1 cuenta · última vez 2027-01-01' })
    expect(estadoBanco([b('activo', '2027-01-01T02:00:00Z'), b('caducado', '2026-12-01T02:00:00Z')], AHORA, cuando)).toMatchObject({ tono: 'falta', chip: 'Sin permiso' })
    expect(estadoBanco([b('activo', '2027-01-01T02:00:00Z'), b('activo', '2026-12-20T02:00:00Z')], AHORA, cuando).chip).toBe('Parado')
    expect(estadoBanco([b('activo', null)], AHORA, cuando).chip).toBe('Sin traer aún')
  })
})

describe('AUT1 · lo que queda y el reparto del despacho', () => {
  const d = (n: number, avisa: boolean) => ({ ajustes: { lo_que_falta: avisa, margen: 5 }, fuentes: Array.from({ length: n }, () => ({ activa: true })) }) as unknown as DatosFuentes
  it('qué esperas', () => {
    expect(textoEsperas(d(0, true))).toBe('No se espera ningún documento concreto cada mes.')
    expect(textoEsperas(d(8, true))).toBe('8 documentos cada mes · avisa si se retrasa más de 5 días')
    expect(textoEsperas(d(1, false))).toBe('1 documento cada mes · los avisos están apagados')
  })
  it('cada empresa en una lista y solo en una; sin ajuste guardado, solo prepara', () => {
    const r = repartirSolas([{ id: '1' }, { id: '2' }, { id: '3' }], new Set(['2', 'de-otra']))
    expect(r).toEqual({ solas: [{ id: '2' }], preparan: [{ id: '1' }, { id: '3' }] })
  })
})
