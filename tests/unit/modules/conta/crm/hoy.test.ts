// tests/unit/modules/conta/crm/hoy.test.ts
//
// CRM12 · «Hoy»: lo que se lee en cada fila. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import type { TareaFila } from '@/modules/conta/crm/tareas/modelo'
import {
  dias, euros, filaDeFicha, filaDeMensaje, filaDeTarea, mananaALasNueve, nombreLimpio, type FichaParada,
} from '@/modules/conta/crm/hoy/modelo'

// Sábado 12/12/2026 a las 10:00 de Madrid.
const AHORA = new Date('2026-12-12T09:00:00Z')
const hace = (min: number) => new Date(AHORA.getTime() - min * 60_000).toISOString()
const dentro = (min: number) => new Date(AHORA.getTime() + min * 60_000).toISOString()
const YO = 'u-yo'

const tarea = (id: string, extra: Partial<TareaFila>): TareaFila => ({
  id, titulo: `Tarea ${id}`, estado: 'pendiente', prioridad: 0, vence_at: null, empieza_at: null, responsable_id: YO, creada_por: null,
  registro_id: null, registro_titulo: null, conversacion_id: null, padre_id: null, etiquetas: [], pide_aprobacion: false, repetir: null,
  orden: null, creado_at: hace(10_000), hecha_at: null, esperando_motivo: null, esperando_hasta: null, mi_papel: 'responsable',
  puntos_total: 0, puntos_hechos: 0, subtareas_total: 0, subtareas_hechas: 0, bloqueada: false, archivos: 0, sin_leer: 0, minutos: 0,
  estimado_min: null, ...extra,
})
const conv = (id: string, extra: Partial<FilaBandeja>): FilaBandeja => ({
  id, canal: 'whatsapp', contacto: '+34600000000', nombre: null, registro_id: 'r1', responsable: null, estado: 'sin_contestar',
  ultima_entrada_at: hace(30), ultima_salida_at: null, avisada_at: null, cliente_nombre: null, ultimo_at: hace(30), ultimo_direccion: 'entrada',
  ultimo_asunto: null, ultimo_texto: 'Hola', adjuntos: false, etiquetas: [], mensajes: 1, ficha_titulo: `Cliente ${id}`, ficha_correo: null,
  ficha_telefono: null, ficha_paso: 'Primer contacto', ficha_responsable: null, ficha_importe: 48.4, ...extra,
})
const ficha = (id: string, diasParada: number, extra: Partial<FichaParada> = {}): FichaParada => ({
  id, titulo: `Prospecto - Persona ${id}`, importe: 60, responsable_id: null, responsable_bitrix: '7', externo_crm: 'bitrix24',
  externo_url: 'https://bitrix.ejemplo.invalid/crm/lead/details/1/', paso: 'Primer contacto', parada_desde: hace(diasParada * 1440),
  objeto: 'Prospecto de Bitrix', embudo: 'Prospectos', ...extra,
})

describe('CRM12 · lo que se lee en cada fila', () => {
  const filas = [
    filaDeTarea(tarea('t-vencida', { vence_at: hace(2 * 1440), registro_titulo: 'Taller Inventado' }), AHORA),
    filaDeMensaje(conv('m2', { ultima_entrada_at: hace(150), canal: 'correo', ficha_titulo: null, nombre: 'Correo Inventado' }), AHORA),
    filaDeMensaje(conv('m1', { ultima_entrada_at: hace(25) }), AHORA), filaDeTarea(tarea('t-hoy', { vence_at: dentro(60) }), AHORA),
    // Venció a las 9:00 de hoy: sigue siendo de hoy, como en «Tareas».
    filaDeTarea(tarea('t-temprano', { vence_at: hace(60) }), AHORA), filaDeFicha(ficha('f9', 9), AHORA),
  ]
  it('el plazo, y lo urgente se marca', () => {
    expect(filas.map((f) => [f.clave, f.meta, f.urgente])).toEqual([
      ['t:t-vencida', 'Vencida hace 2 días', true], ['c:m2', 'Espera 2 h', true], ['c:m1', 'Espera 25 min', false], ['t:t-hoy', 'Hoy', false], ['t:t-temprano', 'Hoy', false], ['f:f9', '9 días parada', true]])
  })
  it('los títulos, sin el «Prospecto - » de Bitrix24', () => {
    expect([filas[1].titulo, filas[1].detalle]).toEqual(['Contestar a Correo Inventado', 'Correo · Primer contacto'])
    expect([filas[5].titulo, filas[5].detalle, filas[5].responsableBitrix]).toEqual(['Poner siguiente paso a Persona f9', 'Prospectos · Primer contacto', '7'])
  })
})

describe('CRM12 · los textos', () => {
  it('días, euros y «Prospecto - »', () => {
    expect([dias(1), dias(9)]).toEqual(['1 día', '9 días'])
    expect(euros(1465.85)).toMatch(/^1\.?465,85\s€$/)
    expect(euros(1000)).toMatch(/^1\.?000\s€$/)
    expect(nombreLimpio('Prospecto - Ana Inventada')).toBe('Ana Inventada')
    expect(nombreLimpio('Negociación: Taller Inventado')).toBe('Taller Inventado')
    expect(nombreLimpio('Taller Inventado')).toBe('Taller Inventado')
  })
  it('el siguiente paso se crea para mañana a las 9:00 de Madrid (también con horario de verano)', () => {
    expect(mananaALasNueve(AHORA)).toBe('2026-12-13T08:00:00.000Z')
    expect(mananaALasNueve(new Date('2026-07-01T10:00:00Z'))).toBe('2026-07-02T07:00:00.000Z')
  })
})
