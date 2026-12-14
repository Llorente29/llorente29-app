// tests/unit/modules/conta/crm/colas.test.ts
//
// CRM18 · Las colas y el reparto: lo que decide la pantalla sin base (src/modules/conta/crm/equipo/colas.ts). Los
// canales y los repartos tienen que ser los mismos que admite la base (20261214T1150 y 1151: se leen los ficheros).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  CANALES, datosDe, hayCambios, problemaDeCola, REPARTOS, resumenCola, textoSiguiente, totalesColas, type Cola, type PersonaCola,
} from '@/modules/conta/crm/equipo/colas'

const persona = (user_id: string, extra: Partial<PersonaCola> = {}): PersonaCola =>
  ({ user_id, puede: 'escribir', activo: true, pausa_at: null, carga: 0, recibe: true, por_que_no: null, ...extra })

const cola = (extra: Partial<Cola> = {}): Cola => ({
  id: 'q1', nombre: 'Altas', descripcion: null, canales: ['correo', 'fichas'], reparto: 'turnos', limite: null, encargado: null,
  departamento_id: null, orden: 1, reglas_whatsapp: 0, abiertas: 3, sin_dueno: 1, fichas_semana: 2,
  siguiente: { persona: 'u6', motivo: 'Cola Altas → por turnos' },
  personas: [persona('u6'), persona('u7', { carga: 2 }), persona('u8', { pausa_at: '2026-12-14T10:00:00Z', recibe: false, por_que_no: 'En pausa' })],
  ...extra,
})

describe('CRM18 · lo que admite la base', () => {
  it('los canales y los repartos son los de la migración', () => {
    const anade = readFileSync('supabase/migrations/20261214T1150_crm18_colas.sql', 'utf8')
    const cambia = readFileSync('supabase/migrations/20261214T1151_crm18_reparto.sql', 'utf8')
    for (const c of CANALES) expect(anade).toContain(`'${c.canal}'`)
    expect(cambia).toContain(`check (reparto in (${REPARTOS.map((r) => `'${r.valor}'`).join(', ')}))`)
  })
})

describe('CRM18 · resumen y a quién le toca', () => {
  it('dice qué le llega, cómo reparte y cuántos reciben (el que está en pausa no)', () => {
    expect(resumenCola(cola())).toBe('Correo, Fichas nuevas · por turnos · 2 de 3 reciben')
    expect(resumenCola(cola({ limite: 5, reparto: 'menos_carga' }))).toBe('Correo, Fichas nuevas · a quien menos lleva · 2 de 3 reciben · hasta 5 por persona')
  })

  it('dice a quién va lo siguiente, también cuando va al encargado o a nadie', () => {
    const n = (u: string) => ({ u6: 'Ana', a1: 'Julia' } as Record<string, string>)[u] ?? u
    expect(textoSiguiente(cola(), n)).toBe('Lo siguiente irá a Ana.')
    expect(textoSiguiente(cola({ encargado: 'a1', siguiente: { persona: 'a1', motivo: 'Cola Altas: nadie puede recibir (en pausa o al límite) → a quien la encarga' } }), n))
      .toBe('Nadie puede recibir ahora: lo nuevo irá a Julia, que la encarga.')
    expect(textoSiguiente(cola({ siguiente: { persona: null, motivo: 'x' } }), n)).toMatch(/se queda sin dueño/)
    expect(textoSiguiente(cola({ reparto: 'libre' }), n)).toMatch(/hasta que alguien lo coja/)
  })

  it('los totales cuentan a cada persona una vez, aunque esté en dos colas', () => {
    const t = totalesColas([cola(), cola({ id: 'q2', nombre: 'Rentas', personas: [persona('u6')], abiertas: 1, sin_dueno: 0 })])
    expect(t).toEqual({ colas: 2, personas: 3, reciben: 2, enPausa: 1, abiertas: 4, sinDueno: 1 })
  })
})

describe('CRM18 · guardar', () => {
  it('pide nombre, que no se repita y qué le llega', () => {
    const otras = [cola()]
    expect(problemaDeCola({ ...datosDe(null), nombre: ' ' }, otras, null)).toBe('Ponle un nombre a la cola.')
    expect(problemaDeCola({ ...datosDe(null), nombre: 'altas', personas: [{ user_id: 'u6', puede: 'escribir' }] }, otras, null)).toBe('Ya hay una cola que se llama «altas».')
    expect(problemaDeCola({ ...datosDe(cola()), nombre: 'Altas' }, otras, 'q1')).toBeNull()
    expect(problemaDeCola({ ...datosDe(cola()), canales: [] }, otras, 'q1')).toMatch(/qué le llega/)
    expect(problemaDeCola({ ...datosDe(cola()), limite: 0 }, otras, 'q1')).toMatch(/de 1 a 500/)
  })

  it('avisa si nadie podría contestar lo que llega (salvo «la coge quien llegue» o con encargado)', () => {
    const solo = { ...datosDe(null), nombre: 'Nueva', personas: [{ user_id: 'u6', puede: 'leer' as const }] }
    expect(problemaDeCola(solo, [], null)).toMatch(/sin dueño/)
    expect(problemaDeCola({ ...solo, reparto: 'libre' }, [], null)).toBeNull()
    expect(problemaDeCola({ ...solo, encargado: 'a1' }, [], null)).toBeNull()
  })

  it('sabe si hay cambios sin mirar el orden de la gente ni los canales', () => {
    const c = cola()
    const d = datosDe(c)
    expect(hayCambios(c, { ...d, canales: ['fichas', 'correo'], personas: [...(d.personas ?? [])].reverse() })).toBe(false)
    expect(hayCambios(c, { ...d, limite: 3 })).toBe(true)
    expect(hayCambios(null, datosDe(null))).toBe(false)
  })
})
