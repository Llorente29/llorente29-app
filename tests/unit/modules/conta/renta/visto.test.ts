// REN16 y REN17 · El visto bueno del cliente y los recordatorios, sin red ni pantalla. Datos inventados.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { siguienteDe, type ParaGuiar } from '@/modules/conta/renta/mesa/guia'
import { comoHaIdo, leerAjuste } from '@/modules/conta/renta/recordatorios/modelo'
import { estadoVisto, haCambiado, leerResultado, mensajeVisto, type Visto } from '@/modules/conta/renta/visto/modelo'

const v = (x: Partial<Visto> = {}): Visto => ({ id: 'v1', declaracion_id: 'd1', resultado_cents: -31240, precio_cents: 9000, modalidad: 'conjunta', nota: null, puesto_at: '2027-04-10T10:00:00Z', puesto_por: 'u1', visto_at: null, aprobado_at: null, duda: null, duda_at: null, ...x })

describe('REN16 · el visto bueno', () => {
  it('aprobada manda sobre la duda', () => {
    expect(estadoVisto(v())).toBe('espera'); expect(estadoVisto(v({ duda_at: '2027-04-11' }))).toBe('duda'); expect(estadoVisto(v({ duda_at: '2027-04-11', aprobado_at: '2027-04-12' }))).toBe('aprobada')
  })
  it('dice si lo que aprueba ya no es lo que hay', () => {
    expect(haCambiado(v(), { modalidad: 'conjunta', precio: 9000 })).toBeNull(); expect(haCambiado(v(), { modalidad: 'conjunta', precio: null })).toBeNull()
    expect(haCambiado(v(), { modalidad: 'individual', precio: 5500 })).toBe('Desde que se la enseñaste, ahora es individual y el precio es otro. Enséñasela otra vez.')
  })
  it('el resultado lleva su signo, y lo que no vale no pasa', () => {
    expect(leerResultado('devolver', '312,40')).toBe(-31240); expect(leerResultado('pagar', '1.200')).toBe(120000); expect(leerResultado('cero', '')).toBe(0)
    for (const x of ['', '0', '-3', 'x']) expect(leerResultado('pagar', x)).toBeNull()
    expect(leerResultado('', '10')).toBeNull()
  })
  it('el mensaje no lleva ninguna cifra suya', () => { expect(mensajeVisto('https://x/mi-renta.html#t', 2026)).not.toMatch(/€|312|90/) })
  it('en la guía: la duda va primero, y aprobada se pasa a presentar', () => {
    const x: ParaGuiar = { paso: { id: 'p4', clave: 'aprobar', nombre: 'Por aprobar el cliente', orden: 40, dias_max: 5, cierre: null }, dias: 2, situacion: 'confirmado', libros: false, pre: null, personal: { faltan: [], propone: { nacimiento: null, comunidad: null } }, empezada: true, empieza: null }
    expect(siguienteDe({ ...x, visto: v() })?.titulo).toBe('Espera su visto bueno')
    expect(siguienteDe({ ...x, visto: v({ duda_at: '2027-04-11' }) })?.accion).toBe('duda')
    expect(siguienteDe({ ...x, visto: v({ aprobado_at: '2027-04-11' }) })).toMatchObject({ accion: 'mover', titulo: 'Ya la ha aprobado' })
  })
})

describe('REN17 · los recordatorios', () => {
  it('los días y las veces, dentro de lo que deja la base', () => {
    expect(leerAjuste({ a_los_dias: '7', cada_dias: '10', veces: '2' })).toEqual({ ajuste: { a_los_dias: 7, cada_dias: 10, veces: 2 } })
    for (const mal of [{ a_los_dias: '1' }, { cada_dias: '61' }, { veces: '0' }, { veces: '6' }, { a_los_dias: '' }, { cada_dias: '3,5' }]) expect(leerAjuste({ a_los_dias: '7', cada_dias: '7', veces: '2', ...mal })).toHaveProperty('error')
  })
  it('uno que no sale se dice, con su porqué', () => {
    expect(comoHaIdo({ estado: 'fallido', fallo: 'Sin correo.' })).toBe('No ha salido: Sin correo.'); expect(comoHaIdo({ estado: 'pendiente', fallo: null })).toBe('Saliendo'); expect(comoHaIdo({ estado: 'leido', fallo: null })).toBe('Enviado')
  })
  it('nacen apagados', () => {
    const sql = readFileSync('supabase/migrations/20261225T1810_c47bxi_ren17_recordatorios.sql', 'utf8')
    expect(sql).toMatch(/encendido boolean not null default false/); expect(sql).toMatch(/from public\.conta_renta_recordar_ajuste where encendido for update/)
    expect(sql.match(/insert into public\.conta_renta_recordar_ajuste/g)).toHaveLength(1)
  })
})
