// tests/unit/modules/conta/crm/repartoResponsables.test.ts
//
// CRMREP · (f) Los plazos de los modelos anuales: «lo del 390» sin año toma el ejercicio pendiente, no los 2 días hábiles
// por defecto. Y lo puro de la pantalla de diagnóstico (src/modules/conta/crm/reparto/modelo.ts). Datos inventados.
import { describe, expect, it } from 'vitest'
import { ESQUEMA, ejercicioPendiente, instrucciones, validarTarea } from '../../../../../supabase/functions/_shared/crm/analisisMensaje'
import { avisoDelDiagnostico, filasDeEntidades, type Diagnostico } from '@/modules/conta/crm/reparto/modelo'

const anual = (modelo: string, ejercicio: number | null) => ({
  motivo: 'plazo', area: 'fiscal', titulo: `Presentar el ${modelo}`, detalle: '', cita: 'Lo del ' + modelo + ', por favor.',
  plazo: { modelo, cadencia: 'annual', ejercicio, periodo: '0A' }, fecha_cliente: null,
})

describe('ejercicioPendiente: el anual que toca', () => {
  it.each([
    ['390', '2026-12-17', 2026], ['390', '2027-01-15', 2026], ['390', '2027-01-30', 2026], ['390', '2027-01-31', 2027],
    ['190', '2027-01-31', 2026], ['180', '2026-12-17', 2026], ['347', '2027-02-20', 2026], ['100', '2027-05-10', 2026],
    ['100', '2027-07-01', 2027],
  ])('%s el %s → %s', (modelo, hoy, esperado) => {
    expect(ejercicioPendiente(modelo, hoy)).toBe(esperado)
  })
  it('un modelo sin regla anual conocida: no se inventa', () => {
    expect(ejercicioPendiente('303', '2026-12-17')).toBeNull()
  })
})

describe('validarTarea con un anual sin año', () => {
  it('el 390 sin ejercicio, en diciembre, va al del año en curso', () => {
    const r = validarTarea(anual('390', null), '2026-12-17')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.tarea.plazo).toEqual({ modelo: '390', cadencia: 'annual', ejercicio: 2026, periodo: '0A' })
  })
  it('el 190 sin ejercicio, en enero, va al del año pasado', () => {
    const r = validarTarea(anual('190', null), '2027-01-10')
    expect(r.ok && r.tarea.plazo?.ejercicio).toBe(2026)
  })
  it('con el año dicho, se respeta', () => {
    const r = validarTarea(anual('180', 2025), '2026-12-17')
    expect(r.ok && r.tarea.plazo?.ejercicio).toBe(2025)
  })
  it('un trimestral sin año no se adivina: la tarea vale, sin plazo', () => {
    const r = validarTarea({ ...anual('303', null), plazo: { modelo: '303', cadencia: 'quarterly', ejercicio: null, periodo: '4T' } }, '2026-12-17')
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.tarea.plazo).toBeNull()
  })
  it('un ejercicio absurdo sigue rechazándose', () => {
    const r = validarTarea(anual('390', 1999), '2026-12-17')
    expect(r.ok).toBe(false)
  })
  it('el esquema y las instrucciones lo piden así', () => {
    const plazo = (ESQUEMA.properties.tareas.items.properties.plazo.anyOf[1] as { properties: { ejercicio: { type: string[] } } })
    expect(plazo.properties.ejercicio.type).toEqual(['integer', 'null'])
    expect(instrucciones('2026-12-17')).toContain('ejercicio null')
  })
})

const diag: Diagnostico = {
  copia: { encendida: true, ultima_pasada_at: '2026-12-17T20:00:00Z', ultimo_error: null },
  usuarios_sumied: 4,
  responsables: { total: 9, casan: 1 },
  entidades: [
    { tipo: 'company', nombre: 'Empresas de Bitrix', fichas: 120, con_responsable: 118, responsables: 9, casan: 1, fichas_sin_casar: 100 },
    { tipo: 'contact', nombre: 'Contactos de Bitrix', fichas: 300, con_responsable: 0, responsables: 0, casan: 0, fichas_sin_casar: 0 },
  ],
  sin_casar: [{ bitrix_id: '9', nombre: 'Persona Inventada', correo: 'persona@ejemplo.test', activo: true, tipo: 'employee', fichas: 60, por_tipo: { company: 60 }, persona: null }],
  propuestas: { pendientes: 80, con_usuario: 5, sin_usuario: 75 },
  tareas_sin_responsable: { total: 87, automaticas: 40, contestar: 45, otras: 2 },
  tareas_dobles: 12,
}

describe('la pantalla de diagnóstico', () => {
  it('las filas por entidad, con el porcentaje que casa', () => {
    const f = filasDeEntidades(diag)
    expect(f[0]).toMatchObject({ nombre: 'Empresas de Bitrix', casanTexto: '1 de 9', sinCasar: 100 })
    expect(f[1].casanTexto).toBe('—')
  })
  it('el aviso dice la causa con cifras', () => {
    expect(avisoDelDiagnostico(diag)).toBe('8 de 9 responsables de Bitrix24 no tienen usuario en Sumied: 100 fichas y 75 propuestas se quedan sin nadie.')
  })
  it('todo casado: lo dice', () => {
    expect(avisoDelDiagnostico({ ...diag, responsables: { total: 9, casan: 9 }, sin_casar: [], entidades: [{ ...diag.entidades[0], casan: 9, fichas_sin_casar: 0 }], propuestas: { pendientes: 0, con_usuario: 0, sin_usuario: 0 } }))
      .toBe('Todos los responsables de Bitrix24 tienen usuario en Sumied.')
  })
})
