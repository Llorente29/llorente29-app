// tests/e2e/conta/crm/organigrama-datos.ts
//
// CRMORG3 · El despacho inventado de la maqueta (docs/conta/crm/organigrama_maqueta.html, momento «en marcha», lunes 22/12):
// 15 personas, 6 áreas, 13 con usuario. Solo datos inventados (T11): los nombres se ven inventados. Lo usa la e2e del
// organigrama para las capturas al lado de la maqueta (contesta a conta_crm_organigrama y a conta_crm_organigrama_persona
// en lugar de la base). Lo que mira la base de verdad lo prueba la otra prueba de la misma e2e.
import type { AreaDePersona, FichaPersona, Organigrama, PersonaOrg } from '../../../../src/modules/conta/crm/equipo/organigrama'
import type { FilaEquipo } from '../../../../src/modules/conta/crm/equipo/modelo'

const id = (n: number) => `0fa0c0de-0000-4000-8000-${String(n).padStart(12, '0')}`
export const ID = {
  ana: id(1), bruno: id(2), carla: id(3), dario: id(4), elena: id(5), fabio: id(6), gloria: id(7), hugo: id(8),
  irene: id(9), jaime: id(10), lucia: id(11), marco: id(12), nerea: id(13), oscar: id(14), paula: id(15),
}
const u = (k: keyof typeof ID) => `0fa0c0de-0000-4000-9000-${ID[k].slice(-12)}`
const m = (area: AreaDePersona['area'], vigentes: number, capacidad: number | null, a_la_espera = 0): AreaDePersona =>
  ({ area, papel: 'miembro', capacidad, vigentes, a_la_espera })
const VAC = (suplente: keyof typeof ID) => ({ tipo: 'vacaciones', desde: '2026-12-23', hasta: '2027-01-03', suplente: u(suplente) })

function p(k: keyof typeof ID, nombre: string, cargo: string, areas: AreaDePersona[], extra: Partial<PersonaOrg> = {}): PersonaOrg {
  return {
    id: ID[k], nombre, cargo, foto_ruta: null, correo: null, user_id: u(k), con_usuario: true, usuario_desde: '2026-12-21',
    departamento_id: null, suplente_id: null, bitrix_id: String(10 + Number(ID[k].slice(-2))), areas, tareas_abiertas: 0, apartadas: 0,
    ausencia: null, ...extra,
  }
}

export const ORGANIGRAMA: Organigrama = {
  hoy: '2026-12-22',
  despacho: 'Despacho Ejemplo',
  puedo: { admin: true, jefe_de: ['general'] },
  equipos: [
    { id: id(101), nombre: 'Fiscal', area: 'fiscal', padre_id: null, responsable_id: ID.bruno, orden: 1 },
    { id: id(102), nombre: 'Contable', area: 'contable', padre_id: null, responsable_id: ID.fabio, orden: 2 },
    { id: id(103), nombre: 'Laboral', area: 'laboral', padre_id: null, responsable_id: ID.irene, orden: 3 },
    { id: id(104), nombre: 'Renta', area: 'renta', padre_id: null, responsable_id: ID.marco, orden: 4 },
    { id: id(105), nombre: 'General', area: 'general', padre_id: null, responsable_id: ID.ana, orden: 5 },
    { id: id(106), nombre: 'Mercantil', area: 'mercantil', padre_id: null, responsable_id: null, orden: 6 },
  ],
  personas: [
    p('ana', 'Ana Ejemplo', 'Socia directora', [m('general', 216, 260)], { tareas_abiertas: 10, suplente_id: ID.fabio, usuario_desde: '2026-12-01' }),
    p('bruno', 'Bruno Prueba', 'Asesor fiscal sénior', [m('fiscal', 198, 240)], { tareas_abiertas: 14, suplente_id: ID.dario }),
    p('carla', 'Carla Ficticia', 'Asesora fiscal', [m('fiscal', 118, 130), { area: 'renta', papel: 'apoyo', capacidad: null, vigentes: 0, a_la_espera: 0 }],
      { tareas_abiertas: 23, suplente_id: ID.dario, ausencia: VAC('dario') }),
    p('dario', 'Dario Inventado', 'Asesor fiscal', [m('fiscal', 265, 320)], { tareas_abiertas: 19, suplente_id: ID.bruno }),
    p('elena', 'Elena Muestra', 'Asesora fiscal', [m('fiscal', 231, 278)], { tareas_abiertas: 17, suplente_id: ID.carla }),
    p('fabio', 'Fabio Demo', 'Contable sénior', [m('contable', 233, 299)], { tareas_abiertas: 12, suplente_id: ID.gloria }),
    p('gloria', 'Gloria Simulada', 'Contable', [m('contable', 300, 319)], { tareas_abiertas: 21, suplente_id: ID.fabio }),
    p('hugo', 'Hugo Maqueta', 'Contable', [m('contable', 0, 340, 265)], { user_id: null, con_usuario: false, usuario_desde: null, apartadas: 6, suplente_id: ID.gloria }),
    p('irene', 'Irene Supuesta', 'Graduada social', [m('laboral', 176, 220)], { tareas_abiertas: 11, suplente_id: ID.jaime }),
    p('jaime', 'Jaime Modelo', 'Técnico laboral', [m('laboral', 240, 240)], { tareas_abiertas: 26, suplente_id: ID.lucia }),
    p('lucia', 'Lucía Ensayo', 'Técnica laboral', [m('laboral', 224, 280)], { tareas_abiertas: 13, suplente_id: ID.irene, ausencia: VAC('irene') }),
    p('marco', 'Marco Borrador', 'Responsable de renta', [m('renta', 38, 40)], { tareas_abiertas: 21, suplente_id: ID.nerea }),
    p('nerea', 'Nerea Prueba', 'Técnica de renta', [m('renta', 513, 618)], { tareas_abiertas: 9, suplente_id: ID.oscar }),
    p('oscar', 'Óscar Ejemplar', 'Técnico de renta', [m('general', 199, 240), m('renta', 470, 560)], { tareas_abiertas: 8, suplente_id: ID.nerea }),
    p('paula', 'Paula Ficción', 'Abogada mercantil', [{ area: 'mercantil', papel: 'miembro', capacidad: null, vigentes: 0, a_la_espera: 0 }],
      { user_id: null, con_usuario: false, usuario_desde: null, suplente_id: ID.ana }),
  ],
  colas: [{ area: 'mercantil', tareas: 11 }, { area: 'contable', tareas: 6 }, { area: 'fiscal', tareas: 3 }, { area: null, tareas: 2 }],
}

/** La ficha de Carla Ficticia, como en la maqueta (?p=persona). */
export const FICHA_CARLA: FichaPersona = {
  id: ID.carla, hoy: '2026-12-22', lunes: '2026-12-21', ve_nombres: true, ritmo: 6, despues: 3,
  semanas: ['2026-12-21', '2026-12-28', '2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25', '2027-02-01', '2027-02-08']
    .map((lunes, i) => ({ lunes, tareas: [3, 2, 4, 5, 11, 4, 3, 2][i] })),
  clientes: [
    { party_id: id(201), nombre: 'Comercial Inventada Hermanos SA', area: 'fiscal', a_la_espera: false, tareas: 0 },
    { party_id: id(202), nombre: 'Hostal Simulado de la Sierra CB', area: 'fiscal', a_la_espera: false, tareas: 2 },
    { party_id: id(203), nombre: 'Panadería Ficticia del Puerto SL', area: 'fiscal', a_la_espera: false, tareas: 1 },
    { party_id: id(204), nombre: 'Talleres Ejemplo del Norte SL', area: 'fiscal', a_la_espera: false, tareas: 3 },
  ],
  ausencias: [{ id: id(301), tipo: 'vacaciones', desde: '2026-12-23', hasta: '2027-01-03', suplente: u('dario'), nota: null }],
  cambios: [
    { que: 'usuario', cuando: '2026-12-21T09:12:00+01:00' },
    { que: 'aceptadas', cuando: '2026-12-19T18:40:00+01:00', area: 'fiscal', clientes: 118, por: 'Ana Ejemplo' },
    { que: 'area', cuando: '2026-12-19T18:20:00+01:00', area: 'fiscal', papel: 'miembro', capacidad: 130, por: 'Bruno Prueba' },
    { que: 'alta', cuando: '2026-12-12T10:00:00+01:00', bitrix: true },
  ],
}

/**
 * Las mismas 15 personas, como las lee la pestaña «Personas» (conta_crm_personas): la cifra de la pestaña y la del
 * organigrama salen así del mismo despacho inventado (regla 30), y no de la cuenta A de staging.
 */
export const PERSONAS_EQUIPO: FilaEquipo[] = ORGANIGRAMA.personas.map((p) => ({
  clave: p.id, persona_id: p.id, user_id: p.user_id, bitrix_id: p.bitrix_id, nombre: p.nombre, correo: null, cargo: p.cargo,
  departamento_id: null, departamento: null, telefono: null, movil: null, foto_ruta: null, con_acceso: p.con_usuario,
  es_jefe: ORGANIGRAMA.equipos.some((e) => e.responsable_id === p.id), grupo: 'equipo', ultima_conexion: null,
}))
