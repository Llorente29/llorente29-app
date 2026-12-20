// tests/unit/modules/conta/crm/organigrama.test.ts
//
// CRMORG3 · El núcleo del organigrama (src/modules/conta/crm/equipo/organigrama.ts): la carga, una sola definición (§4),
// las columnas del árbol, el resumen de arriba y la dirección vieja de «Departamentos». Datos inventados.
import { describe, expect, it } from 'vitest'
import {
  CLASICO, cargaDe, cargaTotal, columnas, disposicionClasica, lesCaben, zoomQueCabe, marcaDeSemana, pestanaDeLaDireccion, resumen, sello, sinArea, tramoDe,
  type FichaPersona, type Organigrama, type PersonaOrg,
} from '@/modules/conta/crm/equipo/organigrama'

const per = (id: string, nombre: string, extra: Partial<PersonaOrg> = {}): PersonaOrg => ({
  id, nombre, cargo: null, foto_ruta: null, correo: null, user_id: `u-${id}`, con_usuario: true, usuario_desde: null,
  departamento_id: null, suplente_id: null, bitrix_id: null, areas: [], tareas_abiertas: 0, apartadas: 0, ausencia: null, ...extra,
})

const org: Organigrama = {
  hoy: '2026-12-22', despacho: 'Despacho Ejemplo', puedo: { admin: true, jefe_de: [] },
  equipos: [
    { id: 'e1', nombre: 'Fiscal', area: 'fiscal', padre_id: null, responsable_id: 'bruno', orden: 1 },
    { id: 'e2', nombre: 'Mercantil', area: 'mercantil', padre_id: null, responsable_id: null, orden: 2 },
    { id: 'e3', nombre: 'Dirección', area: null, padre_id: null, responsable_id: 'ana', orden: 0 },
  ],
  personas: [
    per('bruno', 'Bruno Prueba', { areas: [{ area: 'fiscal', papel: 'miembro', capacidad: 240, vigentes: 198, a_la_espera: 0 }] }),
    per('carla', 'Carla Ficticia', {
      areas: [{ area: 'fiscal', papel: 'miembro', capacidad: 130, vigentes: 118, a_la_espera: 0 }, { area: 'renta', papel: 'apoyo', capacidad: null, vigentes: 0, a_la_espera: 0 }],
      ausencia: { tipo: 'vacaciones', desde: '2026-12-23', hasta: '2027-01-03', suplente: 'u-dario' },
    }),
    per('jaime', 'Jaime Modelo', { areas: [{ area: 'laboral', papel: 'miembro', capacidad: 240, vigentes: 240, a_la_espera: 0 }] }),
    per('hugo', 'Hugo Maqueta', { user_id: null, con_usuario: false, apartadas: 6, areas: [{ area: 'contable', papel: 'miembro', capacidad: 340, vigentes: 0, a_la_espera: 265 }] }),
    per('paula', 'Paula Ficción', { user_id: null, con_usuario: false, areas: [{ area: 'mercantil', papel: 'miembro', capacidad: null, vigentes: 0, a_la_espera: 0 }] }),
    per('ana', 'Ana Ejemplo'),
  ],
  colas: [{ area: 'mercantil', tareas: 11 }, { area: 'fiscal', tareas: 3 }, { area: null, tareas: 2 }],
}

describe('la carga (§4)', () => {
  it('clientes (vigentes + a la espera) ÷ capacidad, redondeada; el apoyo y quien no tiene capacidad, sin carga', () => {
    expect(cargaDe({ area: 'fiscal', papel: 'miembro', capacidad: 130, vigentes: 118, a_la_espera: 0 })).toBe(91)
    expect(cargaDe({ area: 'contable', papel: 'miembro', capacidad: 340, vigentes: 0, a_la_espera: 265 })).toBe(78)
    expect(cargaDe({ area: 'renta', papel: 'apoyo', capacidad: 50, vigentes: 0, a_la_espera: 0 })).toBeNull()
    expect(cargaDe({ area: 'renta', papel: null, capacidad: null, vigentes: 12, a_la_espera: 0 })).toBeNull()
  })
  it('llena = 100 %, pasada = más del 100 %', () => {
    expect(tramoDe(99)).toBe('cabe')
    expect(tramoDe(100)).toBe('llena')
    expect(tramoDe(101)).toBe('pasada')
    expect(tramoDe(null)).toBeNull()
  })
  it('cuántos le caben y la carga entera (sin el apoyo)', () => {
    const carla = org.personas[1]
    expect(lesCaben(carla.areas[0])).toBe(12)
    expect(cargaTotal(carla)).toEqual({ clientes: 118, capacidad: 130, pct: 91 })
  })
})

describe('las columnas del árbol', () => {
  const cols = columnas(org)
  it('una por área con algo, en el orden de la maqueta, y sin las vacías', () => {
    expect(cols.map((c) => c.area)).toEqual(['fiscal', 'contable', 'laboral', 'renta', 'mercantil'])
  })
  it('el jefe sale arriba y no se repite en la gente; el apoyo, al final de su área', () => {
    const fiscal = cols.find((c) => c.area === 'fiscal')!
    expect(fiscal.jefes.map((j) => j.persona?.id)).toEqual(['bruno'])
    expect(fiscal.gente.map((p) => p.id)).toEqual(['carla'])
    expect(fiscal.personas).toBe(2)
    expect(fiscal.clientes).toBe(316)
    expect(fiscal.cola).toBe(3)
    expect(cols.find((c) => c.area === 'renta')!.gente.map((p) => p.id)).toEqual(['carla'])
  })
  it('un área cuyo equipo no tiene responsable sale con su equipo y sin persona de jefe', () => {
    const m = cols.find((c) => c.area === 'mercantil')!
    expect(m.jefes).toHaveLength(1)
    expect(m.jefes[0].persona).toBeNull()
    expect(m.cola).toBe(11)
  })
  it('quien no está en ningún área sale aparte (regla 7)', () => {
    expect(sinArea(org).map((p) => p.id)).toEqual(['ana'])
  })
})

describe('el resumen de arriba', () => {
  const r = resumen(org)
  it('cuenta personas, usuario, carga media, llenas y colas', () => {
    expect(r.personas).toBe(6)
    expect(r.conUsuario).toBe(4)
    expect(r.sinUsuario.map((p) => p.id)).toEqual(['hugo', 'paula'])
    expect(r.cargaMedia).toBe(Math.round((83 + 91 + 100 + 78) / 4))
    expect(r.llenas.map((p) => p.id)).toEqual(['jaime'])
    expect(r.pasadas).toEqual([])
    expect(r.enColas).toBe(16)
    expect(r.aLaEspera).toBe(265)
    expect(r.apartadas).toBe(6)
    expect(r.ausentes.map((p) => p.id)).toEqual(['carla'])
  })
  it('el sello del despacho', () => {
    expect(sello('Despacho Ejemplo')).toBe('DE')
    expect(sello(null)).toBe('·')
  })
})

describe('las semanas de la ficha', () => {
  const f: FichaPersona = {
    id: 'carla', hoy: '2026-12-22', lunes: '2026-12-21', ve_nombres: true, ritmo: 6, clientes: [], cambios: [],
    semanas: ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18'].map((lunes, i) => ({ lunes, tareas: [3, 2, 4, 5, 12][i] })),
    ausencias: [{ id: 'a', tipo: 'vacaciones', desde: '2026-12-23', hasta: '2027-01-03', suplente: null, nota: null }],
  }
  it('fuera manda sobre ahora; alta es más de 1,5 veces el ritmo', () => {
    expect(marcaDeSemana(f, 0)).toBe('fuera')
    expect(marcaDeSemana(f, 1)).toBe('fuera')
    expect(marcaDeSemana(f, 2)).toBeNull()
    expect(marcaDeSemana(f, 4)).toBe('alta')
  })
})

describe('la dirección de Equipo (D1)', () => {
  it('?pestana=departamentos abre el organigrama en «Equipos»', () => {
    expect(pestanaDeLaDireccion('?pestana=departamentos')).toEqual({ pestana: 'organigrama', vista: 'equipos' })
    expect(pestanaDeLaDireccion('?pestana=organigrama&vista=lista')).toEqual({ pestana: 'organigrama', vista: 'lista' })
    expect(pestanaDeLaDireccion('')).toEqual({ pestana: 'personas', vista: 'organigrama' })
    expect(pestanaDeLaDireccion('?pestana=organigrama')).toEqual({ pestana: 'organigrama', vista: 'organigrama' })
    expect(pestanaDeLaDireccion('?pestana=organigrama&vista=arbol')).toEqual({ pestana: 'organigrama', vista: 'arbol' })
  })
})

describe('el organigrama clásico (CRMORG3b)', () => {
  const d = disposicionClasica(org)
  const de = (tipo: string) => d.cajas.filter((c) => c.tipo === tipo)
  it('una raíz, un jefe o «sin jefe» por área, y la gente apilada debajo', () => {
    expect(de('raiz')).toHaveLength(1)
    expect(de('jefe').map((c) => c.tipo === 'jefe' && c.persona.id)).toEqual(['bruno'])
    // Contable, Laboral y Renta no tienen equipo: «sin jefe»; Mercantil tiene equipo sin responsable: también.
    expect(de('vacante')).toHaveLength(4)
    const fiscal = d.cajas.filter((c) => c.tipo === 'persona' && c.area === 'fiscal')
    expect(fiscal.map((c) => c.tipo === 'persona' && c.persona.id)).toEqual(['carla'])
  })
  it('las columnas no se pisan y la gente va en columna, una debajo de otra', () => {
    const jefes = d.cajas.filter((c) => c.tipo === 'jefe' || c.tipo === 'vacante').sort((a, b) => a.x - b.x)
    for (let i = 1; i < jefes.length; i++) expect(jefes[i].x).toBeGreaterThanOrEqual(jefes[i - 1].x + CLASICO.ancho)
    const renta = d.cajas.filter((c) => c.tipo === 'persona' && c.area === 'renta').sort((a, b) => a.y - b.y)
    expect(renta.length).toBe(1)
    const todas = d.cajas.filter((c) => c.tipo === 'persona')
    for (const c of todas) expect(c.y + c.h).toBeLessThanOrEqual(d.alto)
  })
  it('líneas ortogonales: solo tramos horizontales y verticales', () => {
    expect(d.lineas.length).toBeGreaterThan(0)
    for (const l of d.lineas) expect(l).toMatch(/^M [\d.]+ [\d.]+ [HV] [\d.]+$/)
  })
  it('el zoom que cabe: nunca agranda, y no baja del mínimo', () => {
    expect(zoomQueCabe({ ancho: 1000, alto: 500 }, { ancho: 2000, alto: 0 })).toBe(1)
    expect(zoomQueCabe({ ancho: 2000, alto: 500 }, { ancho: 1000, alto: 0 })).toBe(0.5)
    expect(zoomQueCabe({ ancho: 10000, alto: 500 }, { ancho: 1000, alto: 0 })).toBe(0.35)
  })
})
