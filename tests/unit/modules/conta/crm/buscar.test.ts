// tests/unit/modules/conta/crm/buscar.test.ts
//
// CRM14 · El buscador del CRM (Ctrl K): cómo se lee lo escrito, las acciones, las personas (también las que solo están
// en Bitrix24, desde 3 letras: lista de comprobación del módulo 1 del mapa) y el orden de los grupos. Personas
// inventadas (T11).
import { describe, expect, it } from 'vitest'
import {
  acciones, accionesQueEncajan, cifrasDeTelefono, enFila, MINIMO_BASE, nadaCon, nombrePlazo, normal, ordenDeGrupos, paraBuscar,
  personasQueEncajan, POR_GRUPO, vivoPrimero, type Grupo,
} from '@/modules/conta/crm/buscar/modelo'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import { FORMA_DE_FABRICA } from '@/modules/conta/crm/piel/forma'

const p = (x: Partial<PersonaEquipo>): PersonaEquipo => ({
  clave: x.clave ?? `b:${x.bitrix_id ?? Math.random()}`, user_id: null, bitrix_id: null, nombre: null, correo: null, cargo: null,
  departamento_id: null, departamento: null, telefono: null, movil: null, foto_ruta: null, con_acceso: false, es_jefe: false,
  grupo: 'equipo', ultima_conexion: null, foto: null, ...x,
})

describe('lo escrito', () => {
  it('sin tildes ni mayúsculas, como guarda la base la columna busca', () => {
    expect(normal('  Ánxela PÉREZ ')).toBe('anxela perez')
  })
  it('sin comodines ni lo que rompe un or() de PostgREST', () => {
    expect(paraBuscar('50% (S.L.), "x"_y*')).toBe('50 %s.l.%% %x% y')
    expect(paraBuscar('Bar Sol, S.L.')).toBe('bar sol% s.l.')
    expect(paraBuscar('Bar Sol,')).toBe('bar sol')
  })
  it('un teléfono escrito con espacios o guiones da sus cifras; un nombre, no', () => {
    expect(cifrasDeTelefono('600 00-00 00')).toBe('600000000')
    expect(cifrasDeTelefono('+34 600 000 000')).toBe('34600000000')
    expect(cifrasDeTelefono('600')).toBeNull()
    expect(cifrasDeTelefono('Calle 600')).toBeNull()
  })
  it('la base se pregunta desde la segunda letra', () => {
    expect(MINIMO_BASE).toBe(2)
  })
})

describe('las acciones', () => {
  const todas = acciones('/conta', '/conta/inicio', FORMA_DE_FABRICA)
  it('sin escribir, todas: primero las de hacer y luego las de ir', () => {
    const o = accionesQueEncajan(todas, '')
    expect(o.length).toBe(todas.length)
    expect(o[0]).toMatchObject({ titulo: 'Nueva tarea', hacer: { ruta: '/conta/crm/tareas?nueva=1' } })
  })
  it('«nuevo», «crear» o «tarea» llevan a «Nueva tarea»; todas las palabras tienen que encajar', () => {
    for (const t of ['nueva', 'crear', 'TAREA', 'crear tarea']) expect(accionesQueEncajan(todas, t).map((a) => a.clave)).toContain('hacer:tarea')
    expect(accionesQueEncajan(todas, 'crear informe')).toEqual([])
  })
  it('«volver» lleva a la última pantalla de Sumied', () => {
    expect(accionesQueEncajan(todas, 'volver')[0]).toMatchObject({ titulo: 'Volver a Sumied', hacer: { ruta: '/conta/inicio' } })
  })
  it('la forma de verlo ofrece lo contrario de lo que hay', () => {
    expect(accionesQueEncajan(todas, 'oscuro')[0]).toMatchObject({ hacer: { forma: { tema: 'oscuro' } } })
    const oscura = acciones('/conta', '/conta/inicio', { tema: 'oscuro', densidad: 'compacto' })
    expect(accionesQueEncajan(oscura, 'tema')[0]).toMatchObject({ titulo: 'Ver en claro' })
    expect(accionesQueEncajan(oscura, 'espacio')[0]).toMatchObject({ titulo: 'Ver cómodo' })
  })
  it('cada pantalla del menú tiene su «Ir a»', () => {
    const ir = accionesQueEncajan(todas, '').filter((a) => a.tipo === 'ir').map((a) => a.titulo)
    // NAV1 · Salen del menú del CRM (PAGINAS_CRM_EN_MENU), más las tres de Clientes que no van en él.
    expect(ir).toEqual(['Hoy', 'Clientes', 'Conversaciones', 'Tareas', 'Documentos pedidos', 'Embudos', 'Chat del equipo', 'Agentes', 'Indicadores', 'Informes', 'Personas del despacho', 'Copia de Bitrix24', 'Reparto y usuarios', 'Plantillas',
      'Organigrama', 'Montar el organigrama', 'Duplicados y relaciones', 'Importar contactos', 'Campos de la ficha', 'Volver a Sumied'])
  })
  it('quien busca «cobros» o «constituciones» llega a Embudos', () => {
    for (const q of ['cobros', 'constituciones']) expect(accionesQueEncajan(todas, q).map((a) => a.titulo)).toContain('Embudos')
  })
})

describe('las personas', () => {
  const equipo = [
    p({ clave: 'u:1', user_id: 'u1', nombre: 'Marta Inventada', cargo: 'Asesora', con_acceso: true }),
    p({ clave: 'b:2', bitrix_id: '2', nombre: 'Carlos Martínez Ejemplo', departamento: 'Laboral' }),
    p({ clave: 'b:3', bitrix_id: '3', nombre: 'Ana Prueba', grupo: 'desactivado' }),
    p({ clave: 'b:4', bitrix_id: '4', nombre: 'Martina Ficticia', telefono: '600000001' }),
  ]
  it('una persona que solo está en Bitrix24 sale con 3 letras, y lo dice', () => {
    const o = personasQueEncajan(equipo, 'car')
    expect(o).toHaveLength(1)
    expect(o[0]).toMatchObject({ titulo: 'Carlos Martínez Ejemplo', apoyo: 'Laboral', derecha: 'Solo en Bitrix24', hacer: { persona: 'b:2' } })
  })
  it('primero por el nombre, luego por un apellido; sin tildes', () => {
    expect(personasQueEncajan(equipo, 'mart').map((x) => x.titulo)).toEqual(['Marta Inventada', 'Martina Ficticia', 'Carlos Martínez Ejemplo'])
  })
  it('las desactivadas salen, en gris y al final (regla 7)', () => {
    const o = personasQueEncajan(equipo, 'a')
    expect(o.at(-1)).toMatchObject({ titulo: 'Ana Prueba', apagado: true, derecha: 'Desactivada' })
  })
  it('también por teléfono; sin escribir, ninguna; como mucho las de un grupo', () => {
    expect(personasQueEncajan(equipo, '600000001')[0].titulo).toBe('Martina Ficticia')
    expect(personasQueEncajan(equipo, '  ')).toEqual([])
    const muchas = Array.from({ length: 20 }, (_, k) => p({ clave: `b:${k}`, nombre: `Persona ${k}` }))
    expect(personasQueEncajan(muchas, 'persona')).toHaveLength(POR_GRUPO)
  })
})

describe('los grupos', () => {
  it('con lo escrito, primero lo que se busca y las acciones detrás; sin nada, solo las acciones', () => {
    expect(ordenDeGrupos('ana')).toEqual(['persona', 'ficha', 'conversacion', 'tarea', 'hacer', 'ir'])
    expect(ordenDeGrupos(' ')).toEqual(['hacer', 'ir'])
  })
  it('la lista plana sigue el orden en que se ven', () => {
    const g: Grupo[] = [
      { tipo: 'persona', nombre: 'Personas', opciones: [{ clave: 'a', tipo: 'persona', titulo: 'A', hacer: { persona: 'a' } }] },
      { tipo: 'hacer', nombre: 'Hacer', opciones: [{ clave: 'b', tipo: 'hacer', titulo: 'B', hacer: { ruta: '/x' } }] },
    ]
    expect(enFila(g).map((o) => o.clave)).toEqual(['a', 'b'])
  })
  it('lo vivo primero, sin perder el orden de cada parte', () => {
    expect(vivoPrimero([{ k: 1, apagado: true }, { k: 2 }, { k: 3, apagado: true }, { k: 4 }]).map((x) => x.k)).toEqual([2, 4, 1, 3])
  })
  it('cuando no hay nada, lo dice con lo que se ha buscado', () => {
    expect(nadaCon(' xyz ')).toContain('«xyz»')
  })
})

it('el plazo de una tarea, en singular', () => {
  expect(nombrePlazo('vencidas')).toBe('Vencida')
  expect(nombrePlazo('hoy')).toBe('Hoy')
  expect(nombrePlazo('cerradas')).toBe('Cerrada')
})
