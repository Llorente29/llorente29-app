// tests/unit/modules/conta/notificaciones/trabajo.test.ts
//
// NOT5 · «Mi trabajo», las semanas y las personas: qué toca, qué va primero, qué cifra manda y que ninguna carta se pierda. Datos inventados.
import { describe, expect, it } from 'vitest'
import { apartadoDe, subapartadoDe } from '@/modules/conta/notificaciones/modulo/apartados'
import type { Comprobacion } from '@/modules/conta/notificaciones/comprobar/modelo'
import type { Estado, Notificacion } from '@/modules/conta/notificaciones/modelo'
import type { Fuera } from '@/modules/conta/crm/equipo/horarios'
import { ausentes, cifra, cola, lunes, porPersona, proximos, recientes, semanas, titular, toca } from '@/modules/conta/notificaciones/trabajo/modelo'

// Miércoles 30/12/2026, 23:30 en Madrid.
const AHORA = new Date('2026-12-30T22:30:00Z')
const n = (id: string, estado: Estado, x: Partial<Notificacion> = {}): Notificacion => ({
  id, party_id: 'p', cliente: 'Bar Inventado SL', nif: 'B00000000', notificado: null, organismo: 'Agencia Tributaria', via: 'dehu', tipo: 'requerimiento', asunto: 'Asunto inventado',
  detalle: null, referencia: null, puesta_at: '2026-12-20T08:00:00Z', abrir_hasta: '2027-01-08T10:00:00Z', estado, estado_origen: null, abierta_at: null, abierta_por: null,
  plazo_hasta: null, contestada_at: null, responsable_id: null, responsable: null, tarea_id: null, origen: 'manual', creado_at: '2026-12-20T08:00:00Z', documentos: 0, ...x })
const filas = [
  n('hecha', 'contestada', { responsable_id: 'eva' }), n('lejos', 'abierta', { plazo_hasta: '2027-02-20', responsable_id: 'eva' }), n('manana', 'abierta', { plazo_hasta: '2026-12-31', responsable_id: 'eva' }),
  n('sabado', 'abierta', { plazo_hasta: '2027-01-02', responsable_id: 'luis', responsable: 'Luis Inventado' }), n('abrir', 'sin_abrir'), n('revisar', 'por_revisar', { party_id: null, cliente: null, creado_at: '2026-12-30T10:00:00Z' }),
  n('vencida', 'abierta', { plazo_hasta: '2026-12-28', responsable_id: 'eva' }), n('sinplazo', 'abierta')]

describe('las ausencias', () => {
  const f = (user_id: string, x: Partial<Fuera> = {}): Fuera => ({ user_id, motivo: 'ausencia', texto: 'De vacaciones hasta el 08/01', hasta: '2027-01-08', suplente: null, cubre: null, ausencia_id: 'a', ...x })
  it('quien cubre a alguien ve lo suyo y lo de esa persona, por orden; quien no tiene suplente sale aparte', () => {
    const eva = cola(filas, 'eva', ausentes([f('luis', { cubre: 'eva' })]))
    expect(eva.mias.map((x) => x.id)).toEqual(expect.arrayContaining(['sabado', 'manana', 'vencida', 'lejos'])); expect(eva.mias).toHaveLength(4); expect(eva.sinSuplente).toEqual([])
    const solo = cola(filas, 'eva', ausentes([f('luis')]))
    expect(solo.mias).toHaveLength(3); expect(solo.sinSuplente.map((x) => x.id)).toEqual(['sabado'])
    expect(cola(filas, 'luis', ausentes([f('luis')])).sinSuplente).toEqual([])
  })
  it('estar fuera de horario o el despacho cerrado no es una ausencia', () => { expect(ausentes([f('luis', { motivo: 'horario' }), f('eva', { motivo: 'cerrado' })]).size).toBe(0); expect(ausentes(undefined).size).toBe(0) })
})

describe('qué toca', () => {
  it('sin cliente, lo primero es de quién es; después, según cómo esté', () => {
    expect(toca(n('a', 'por_revisar', { party_id: null })).boton).toBe('Ver de quién es')
    expect(toca(n('a', 'por_revisar', { propuesta: { plazo: '10 días hábiles' } })).que).toBe('Confirmar el plazo: la carta dice «10 días hábiles»')
    expect(toca(n('a', 'por_revisar', { origen: 'correo', tipo: 'otra' })).que).toBe('Comprobar que no hay que contestarla')
    expect(toca(n('a', 'caducada')).que).toContain('ya está corriendo')
    expect(toca(n('a', 'abierta', { plazo_hasta: '2027-01-02' })).boton).toBe('Seguir')
    expect(toca(n('a', 'abierta')).que).toContain('archivarla')
  })
})

describe('la cola', () => {
  it('lo mío y lo que no lleva nadie, por lo que vence antes; lo cerrado no', () => {
    const c = cola(filas, 'eva')
    expect(c.mias.map((f) => f.id)).toEqual(['vencida', 'manana', 'lejos'])
    expect(c.sinDueno.map((f) => f.id)).toEqual(['revisar', 'abrir', 'sinplazo'])
    expect(c.todas).toHaveLength(7)
    expect(cola(filas, null).mias).toEqual([])
  })
  it('el titular dice lo que hay', () => {
    expect(titular(cola(filas, 'eva').mias, AHORA, false)).toBe('2 cartas no pueden esperar')
    expect(titular([filas[2]], AHORA, false)).toBe('Hay una carta que no puede esperar')
    expect(titular([filas[1]], AHORA, false)).toBe('Tienes una carta pendiente, sin prisa hoy')
    expect(titular([filas[1], filas[4]], AHORA, true)).toBe('2 cartas pendientes, sin prisa hoy')
    expect(titular([], AHORA, false)).toBe('No llevas ninguna carta pendiente')
  })
  it('las nuevas son las de las últimas 24 horas', () => expect(recientes(filas, AHORA).map((f) => f.id)).toEqual(['revisar']))
})

describe('el calendario', () => {
  it('ninguna pendiente se pierde: las sin fecha o pasadas, las de los 21 días y las de después suman todas', () => {
    const s = semanas(filas, AHORA)
    expect(s.dias[0].dia).toBe('2026-12-28'); expect(s.dias).toHaveLength(21)
    expect(s.sinFecha.map((f) => f.id)).toEqual(['revisar', 'vencida', 'sinplazo'])
    expect(s.dias.find((d) => d.dia === '2027-01-02')!.filas.map((f) => f.id)).toEqual(['sabado'])
    expect(s.despues.map((f) => f.id)).toEqual(['lejos'])
    expect(s.sinFecha.length + s.dias.reduce((x, d) => x + d.filas.length, 0) + s.despues.length).toBe(7)
  })
  it('los próximos cinco días entre semana; lo del sábado cuenta el viernes', () => {
    expect(proximos(filas, AHORA).map((d) => [d.dia, d.n])).toEqual([['2026-12-30', 0], ['2026-12-31', 1], ['2027-01-01', 1], ['2027-01-04', 0], ['2027-01-05', 0]])
    expect(lunes('2027-01-03')).toBe('2026-12-28')
  })
  it('por persona: primero las que no lleva nadie, y quien ya no está en el equipo sale igual', () => {
    const p = porPersona(filas, [{ user_id: 'ana', nombre: 'Ana Inventada' }, { user_id: 'eva', nombre: 'Eva Inventada' }], AHORA)
    expect(p.map((x) => [x.nombre, x.total])).toEqual([['Sin nadie que la lleve', 3], ['Eva Inventada', 3], ['Luis Inventado', 1], ['Ana Inventada', 0]])
    expect(p.every((x) => x.ya.length + x.esta.length + x.despues.length === x.total)).toBe(true)
    expect(p[0].ya.map((f) => f.id)).toEqual(['revisar']); expect(p[0].esta.map((f) => f.id)).toEqual(['abrir']); expect(p[0].despues.map((f) => f.id)).toEqual(['sinplazo'])
  })
})

describe('la cifra que manda', () => {
  const c = (datos: object, x: Partial<Comprobacion> = {}): Comprobacion => ({ hoy: '2026-12-30', lectura: { estado: 'lista', datos }, corregido: null, corregido_at: null, corregido_por: null, empresa: { id: 'e', nombre: 'Inventada SL' },
    declaraciones: [], proveedores: [], facturas: [], trabajador: null, smi: { valor: 1221, norma: 'x', enlace: null, anio: 2026 }, ...x })
  it('un sueldo, un proveedor y una liquidación con un solo cambio', () => {
    expect(cifra('embargo', c({ embargo: { que: 'sueldo', importe: 3204.75 }, liquido: 2780 }))?.valor).toBe('535,30 €')
    expect(cifra('embargo', c({ embargo: { que: 'creditos', deudor_nif: 'B00000000', importe: 500 } }, { facturas: [{ id: '1', numero: 'F-1', fecha: null, vence: null, total: 300, pendiente: 300, aprobada: true, en_pago: 0 }] }))?.valor).toBe('300,00 €')
    expect(cifra('propuesta_liquidacion', c({ importes: [{ concepto: 'IVA', declarado: 1050, comprobado: 840 }] }))?.valor).toBe('-210,00 €')
  })
  it('con dos casillas distintas, o sin datos, no se inventa ninguna', () => {
    expect(cifra('propuesta_liquidacion', c({ importes: [{ declarado: 1050, comprobado: 840 }, { declarado: 10, comprobado: 20 }] }))).toBeNull()
    expect(cifra('embargo', c({ embargo: { que: 'sueldo' } }))).toBeNull()
    expect(cifra('requerimiento', undefined)).toBeNull()
  })
})

describe('los apartados', () => {
  it('las direcciones de siempre caen en su sitio', () => {
    const R = '/conta/despacho/'
    expect(apartadoDe(`${R}notificaciones`, '')).toBe('trabajo'); expect(apartadoDe(`${R}notificaciones`, '?n=1')).toBe('trabajo')
    expect(apartadoDe(`${R}notificaciones`, '?ver=cerradas&q=x')).toBe('cartas'); expect(apartadoDe(`${R}notificaciones`, '?vista=semanas')).toBe('cartas')
    expect(apartadoDe(`${R}simulacro`, '?ver=cartas')).toBe('prevenir'); expect(apartadoDe(`${R}certificados`, '')).toBe('accesos'); expect(apartadoDe(`${R}subvenciones`, '')).toBe('servicio'); expect(apartadoDe(`${R}servicio`, '?ver=radiografia')).toBe('servicio')
    expect(subapartadoDe('?ver=graves')).toBe(''); expect(subapartadoDe('?ver=radiografia')).toBe('radiografia'); expect(subapartadoDe('?ver=interesan', `${R}subvenciones`)).toBe('subvenciones'); expect(subapartadoDe('?ver=aplazamientos')).toBe('aplazamientos')
  })
})
