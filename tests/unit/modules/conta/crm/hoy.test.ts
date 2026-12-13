// tests/unit/modules/conta/crm/hoy.test.ts
//
// CRM12 · «Hoy»: la cola por urgencia, las cifras de arriba y lo que se lee en cada fila. Datos inventados (T11).
import { describe, expect, it } from 'vitest'
import type { FilaBandeja } from '@/modules/conta/crm/canal'
import type { TareaFila } from '@/modules/conta/crm/tareas/modelo'
import {
  cola, dias, esMia, euros, frase, mananaALasNueve, mensajesSinContestar, nombreDePila, nombreLimpio, saludo, tareasDeHoy, totales,
  type FichaParada, type FichasHoy,
} from '@/modules/conta/crm/hoy/modelo'

// Sábado 12/12/2026 a las 10:00 de Madrid.
const AHORA = new Date('2026-12-12T09:00:00Z')
const hace = (min: number) => new Date(AHORA.getTime() - min * 60_000).toISOString()
const dentro = (min: number) => new Date(AHORA.getTime() + min * 60_000).toISOString()
const YO = 'u-yo'
const OTRA = 'u-otra'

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

describe('CRM12 · las tareas de Hoy', () => {
  it('entran las abiertas vencidas y las de hoy; no las de mañana, ni sin fecha, ni hechas', () => {
    const r = tareasDeHoy([
      tarea('vencida-vieja', { vence_at: hace(3 * 1440) }), tarea('vencida', { vence_at: hace(60) }), tarea('hoy', { vence_at: dentro(120) }),
      tarea('manana', { vence_at: dentro(24 * 60) }), tarea('sin', {}), tarea('hecha', { vence_at: hace(60), estado: 'hecha', hecha_at: hace(5) }),
      tarea('esperando', { vence_at: hace(10), estado: 'esperando' }),
    ], AHORA)
    expect(r.vencidas.map((t) => t.id)).toEqual(['vencida-vieja', 'vencida', 'esperando'])
    expect(r.hoy.map((t) => t.id)).toEqual(['hoy'])
  })
})

describe('CRM12 · los mensajes sin contestar', () => {
  it('del que más espera al que menos; fuera los contestados y los que se llevan en Bitrix24', () => {
    const r = mensajesSinContestar([
      conv('a', { ultima_entrada_at: hace(30) }), conv('b', { ultima_entrada_at: hace(300) }), conv('c', { estado: 'contestada' }),
      conv('bitrix', { externo_crm: 'bitrix24', externo_hasta: hace(10), ultima_entrada_at: hace(20) }),
      conv('bitrix-nuevo', { externo_crm: 'bitrix24', externo_hasta: hace(100), ultima_entrada_at: hace(20) }),
    ], AHORA)
    expect(r.map((c) => c.id)).toEqual(['b', 'a', 'bitrix-nuevo'])
  })
})

describe('CRM12 · la cola, por urgencia', () => {
  const entrada = {
    tareas: [tarea('t-hoy', { vence_at: dentro(60), titulo: 'Llamar a Ana' }), tarea('t-vencida', { vence_at: hace(2 * 1440), registro_titulo: 'Taller Inventado' })],
    mensajes: [conv('m1', { ultima_entrada_at: hace(25) }), conv('m2', { ultima_entrada_at: hace(150), canal: 'correo', ficha_titulo: null, nombre: 'Correo Inventado' })],
    fichas: [ficha('f9', 9), ficha('f20', 20)],
  }
  const filas = cola(entrada, AHORA)
  it('vencidas, mensajes (el que más espera primero), las de hoy y las fichas paradas, en ese orden', () => {
    expect(filas.map((f) => f.clave)).toEqual(['t:t-vencida', 'c:m2', 'c:m1', 't:t-hoy', 'f:f9', 'f:f20'])
  })
  it('cada fila dice lo suyo a la derecha, y lo urgente se marca', () => {
    expect(filas.map((f) => [f.meta, f.urgente])).toEqual([
      ['Vencida hace 2 días', true], ['Espera 2 h', true], ['Espera 25 min', false], ['Hoy', false], ['9 días parada', true], ['20 días parada', true],
    ])
  })
  it('los títulos se leen como una orden, sin el «Prospecto - » de Bitrix24', () => {
    expect(filas.find((f) => f.clave === 'c:m2')!.titulo).toBe('Contestar a Correo Inventado')
    expect(filas.find((f) => f.clave === 'f:f9')!.titulo).toBe('Poner siguiente paso a Persona f9')
    expect(filas.find((f) => f.clave === 'f:f9')!.detalle).toBe('Prospectos · Primer contacto')
    expect(filas.find((f) => f.clave === 'c:m2')!.detalle).toBe('Correo · Primer contacto')
    expect(filas.find((f) => f.clave === 'f:f9')!.responsableBitrix).toBe('7')
  })
  it('de quién es cada cosa: la tarea por su responsable, el mensaje por el de la conversación o el de su ficha', () => {
    expect(esMia({ clase: 'tarea', tarea: tarea('x', {}) }, YO)).toBe(true)
    expect(esMia({ clase: 'tarea', tarea: tarea('x', { responsable_id: OTRA }) }, YO)).toBe(false)
    expect(esMia({ clase: 'mensaje', conversacion: conv('x', { ficha_responsable: YO }) }, YO)).toBe(true)
    expect(esMia({ clase: 'mensaje', conversacion: conv('x', { responsable: OTRA, ficha_responsable: YO }) }, YO)).toBe(false)
    expect(esMia({ clase: 'parado', ficha: ficha('x', 9, { responsable_id: YO }) }, YO)).toBe(true)
    expect(esMia({ clase: 'parado', ficha: ficha('x', 9) }, null)).toBe(false)
  })
})

describe('CRM12 · las cifras de arriba', () => {
  it('para hoy cuenta TODAS las fichas paradas de la base, no solo las cargadas (regla 7)', () => {
    const fichas: FichasHoy = { abiertas: 3184, importe: 1465.85, parados: 3157, filas: [ficha('f9', 9), ficha('f3', 3)] }
    const t = totales({
      tareas: [
        tarea('v', { vence_at: hace(60) }), tarea('h', { vence_at: dentro(60) }), tarea('m', { vence_at: dentro(24 * 60) }),
        tarea('hecha-hoy', { estado: 'hecha', hecha_at: hace(30) }), tarea('hecha-ayer', { estado: 'hecha', hecha_at: hace(2 * 1440) }),
      ],
      mensajes: [conv('a', { ultima_entrada_at: hace(200) }), conv('b', { canal: 'correo' })],
      fichas,
    }, AHORA)
    expect(t).toEqual({
      paraHoy: 1 + 2 + 1 + 3157, urgentes: 1 + 1 + 1, mensajes: 2, porCanal: { whatsapp: 1, correo: 1 },
      hechasHoy: 1, manana: 1, enJuego: 1465.85, abiertas: 3184,
    })
  })
  it('sin la función de la base (aún sin aplicar), las fichas cuentan cero y lo demás sigue', () => {
    expect(totales({ tareas: [], mensajes: [], fichas: null }, AHORA)).toMatchObject({ paraHoy: 0, enJuego: 0, abiertas: 0 })
  })
})

describe('CRM12 · los textos', () => {
  it('saludo por la hora de Madrid', () => {
    expect(saludo(new Date('2026-12-12T07:00:00Z'))).toBe('Buenos días')
    expect(saludo(new Date('2026-12-12T15:00:00Z'))).toBe('Buenas tardes')
    expect(saludo(new Date('2026-12-12T21:30:00Z'))).toBe('Buenas noches')
  })
  it('nombre de pila, frase, días, euros y «Prospecto - »', () => {
    expect(nombreDePila('Julia Inventada Pérez')).toBe('Julia')
    expect(nombreDePila('ana.inventada@ejemplo.invalid')).toBe('Ana')
    expect(nombreDePila(null)).toBeNull()
    expect(frase(0)).toBe('No te queda nada para hoy.')
    expect(frase(1)).toBe('Te queda 1 cosa para hoy, en orden de urgencia. Empieza por arriba.')
    expect(frase(3184)).toMatch(/^Te quedan 3\.?184 cosas para hoy, en orden de urgencia\. Empieza por arriba\.$/)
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
