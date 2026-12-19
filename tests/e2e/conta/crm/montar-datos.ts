// tests/e2e/conta/crm/montar-datos.ts
//
// CRMORG5 · Un despacho inventado de 12 personas para «Montar el organigrama» (lo que contesta conta_crm_montar_datos),
// con y sin Bitrix24. Solo datos inventados (T11): los nombres se ven inventados. Lo usa montar.spec.ts para cronometrar
// el camino y para las capturas; lo que hace la base de verdad lo prueba la primera prueba de la misma e2e.
import type { DatosMontar, PersonaMontar, Plan, ResultadoMontar } from '../../../../src/modules/conta/crm/equipo/montar'

const NOMBRES: [string, string, string[]][] = [
  ['Ana Ejemplo', 'Socia directora', ['dx-dir']],
  ['Bruno Prueba', 'Jefe de contabilidad', ['dx-con']],
  ['Carla Inventada', 'Contable', ['dx-con']],
  ['Darío Muestra', 'Contable', ['dx-con']],
  ['Elena Ficticia', 'Responsable fiscal', ['dx-fis']],
  ['Fabio Ejemplo', 'Asesor fiscal', ['dx-fis']],
  ['Gloria Prueba', 'Responsable laboral', ['dx-lab']],
  ['Hugo Inventado', 'Técnico de nóminas', ['dx-lab']],
  ['Irene Muestra', 'Técnica de nóminas', ['dx-lab']],
  ['Jaime Ficticio', 'Renta y patrimonio', ['dx-ren', 'dx-fis']],
  ['Lucía Ejemplo', 'Recepción', ['dx-rec']],
  ['Marco Prueba', 'Mercantil', ['dx-mer']],
]
const id = (n: number) => `0fa0c0de-0000-4000-8500-${String(n).padStart(12, '0')}`

export const BITRIX = [
  { bitrix_id: 'dx-dir', nombre: 'Dirección', jefe: 'bx1', corresponde_a: null, gente: 1 },
  { bitrix_id: 'dx-con', nombre: 'Contabilidad', jefe: 'bx2', corresponde_a: null, gente: 3 },
  { bitrix_id: 'dx-fis', nombre: 'Impuestos', jefe: 'bx5', corresponde_a: null, gente: 3 },
  { bitrix_id: 'dx-lab', nombre: 'Laboral y nóminas', jefe: 'bx7', corresponde_a: null, gente: 3 },
  { bitrix_id: 'dx-ren', nombre: 'Campaña de la Renta', jefe: 'bx10', corresponde_a: null, gente: 1 },
  { bitrix_id: 'dx-rec', nombre: 'Recepción', jefe: null, corresponde_a: null, gente: 1 },
  { bitrix_id: 'dx-mer', nombre: 'Sociedades', jefe: 'bx12', corresponde_a: null, gente: 1 },
]
const LLEVABA: Record<string, number> = { 'dx-con': 96, 'dx-fis': 70, 'dx-lab': 110, 'dx-ren': 240, 'dx-dir': 60, 'dx-mer': 38 }
const AREA_DE: Record<string, keyof PersonaMontar['llevaba']> = { 'dx-dir': 'general', 'dx-con': 'contable', 'dx-fis': 'fiscal', 'dx-lab': 'laboral', 'dx-ren': 'renta', 'dx-mer': 'mercantil' }

function personas(conBitrix: boolean): PersonaMontar[] {
  return NOMBRES.map(([nombre, cargo, deps], i) => ({
    clave: conBitrix ? `b:bx${i + 1}` : `u:${id(i + 1)}`, persona_id: null, user_id: conBitrix ? null : id(i + 1),
    bitrix_id: conBitrix ? `bx${i + 1}` : null, nombre, cargo, foto_ruta: null, con_acceso: i < 9, ultima_conexion: null,
    bitrix_departamentos: conBitrix ? deps : [], areas: [], jefe_de: [],
    llevaba: conBitrix ? Object.fromEntries(deps.filter((d) => AREA_DE[d]).map((d) => [AREA_DE[d], LLEVABA[d]])) : {},
  }))
}

const CLIENTES = { general: 420, fiscal: 380, contable: 300, laboral: 260, renta: 240, mercantil: 40 }

export const SIN_BITRIX: DatosMontar = {
  con_bitrix: false, despacho: 'Despacho Ejemplo', clientes_por_area: CLIENTES, clientes_total: 420, equipos: [], bitrix: [],
  personas: personas(false), ultimo: null,
}
export const CON_BITRIX: DatosMontar = { ...SIN_BITRIX, con_bitrix: true, bitrix: BITRIX, personas: personas(true) }

/** Lo que contestaría conta_crm_montar a ese plan (la misma frase que la base). */
export function resultadoDe(plan: Plan, d: DatosMontar): ResultadoMontar {
  const per = plan.personas.filter((p) => p.areas.length > 0).length
  const cli = new Set(plan.areas).size ? Math.min(d.clientes_total, plan.areas.reduce((s, a) => s + ((d.clientes_por_area as Record<string, number>)[a] ?? 0), 0)) : 0
  const n = plan.areas.length
  return { id: '0fa0c0de-0000-4000-8600-000000000001', areas: n, personas: per, clientes: cli,
    frase: `Listo: ${n} ${n === 1 ? 'área' : 'áreas'}, ${per} ${per === 1 ? 'persona' : 'personas'} y ${cli} ${cli === 1 ? 'cliente repartido' : 'clientes repartidos'}.` }
}

// ── CRMORG5 B · Repetidos (lo que contesta conta_crm_reparto_personas) ─────────────────────────────────────────────
// Una persona inventada con tres usuarios de Sumied (el de entrar, el del despacho y uno de prueba) y una ficha suelta
// que dejó «Es este usuario». El que se queda es quien mira: la sesión de la cuenta A.
import type { PersonasReparto } from '../../../../src/modules/conta/crm/reparto/modelo'

const usu = (n: number, correo: string, extra: Partial<PersonasReparto['usuarios'][number]> = {}) => ({
  user_id: `0fa0c0de-0000-4000-8800-${String(n).padStart(12, '0')}`, nombre: 'Pepe Repetido', correo, rol_app: 'worker',
  rol_crm: 'empleado', bitrix_id: null, tareas: 0, fichas: 0, clientes: 0, ...extra,
})
export const REPARTO_VACIO: PersonasReparto = { puede: true, bitrix_sin_usuario: [], usuarios: [], duplicados: [], unidos: [] }
export function repartoConRepetidos(yo: string): PersonasReparto {
  const usuarios = [
    { ...usu(1, 'pepe@prueba.folvy.test', { rol_app: 'admin' }), user_id: yo },
    usu(2, 'pepe.despacho@prueba.folvy.test', { tareas: 7, fichas: 31, clientes: 12, bitrix_id: 'bx99' }),
    usu(3, 'pepe.pruebas@prueba.folvy.test', { tareas: 1 }),
  ]
  return { ...REPARTO_VACIO, usuarios, duplicados: [usuarios.map((u) => u.user_id)] }
}
export const CON_FICHA_SUELTA: DatosMontar = {
  ...SIN_BITRIX,
  personas: [
    ...SIN_BITRIX.personas,
    { ...SIN_BITRIX.personas[0], clave: 'p:0fa0c0de-0000-4000-8900-000000000001', persona_id: '0fa0c0de-0000-4000-8900-000000000001', user_id: null, con_acceso: false, nombre: 'Ana Ejemplo', cargo: null },
  ],
}
