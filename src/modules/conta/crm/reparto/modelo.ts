// src/modules/conta/crm/reparto/modelo.ts
//
// CRMREP · «Responsables de Bitrix24»: lo que devuelve conta_crm_reparto_diagnostico (solo lee) y cómo se cuenta en
// pantalla. Puro: lo prueban las unitarias (tests/unit/modules/conta/crm/repartoResponsables.test.ts).

export interface EntidadReparto {
  tipo: string; nombre: string; fichas: number; con_responsable: number; responsables: number; casan: number; fichas_sin_casar: number
}
export interface SinCasar {
  bitrix_id: string; nombre: string | null; correo: string | null; activo: boolean | null; tipo: string | null
  fichas: number; por_tipo: Record<string, number> | null; persona: string | null
}
export interface Diagnostico {
  copia: { encendida: boolean; ultima_pasada_at: string | null; ultimo_error: string | null } | null
  usuarios_sumied: number
  responsables: { total: number; casan: number } | null
  entidades: EntidadReparto[]
  sin_casar: SinCasar[]
  propuestas: { pendientes: number; con_usuario: number; sin_usuario: number }
  tareas_sin_responsable: { total: number; automaticas: number; contestar: number; otras: number }
  tareas_dobles: number
}

const n = (x: number) => x.toLocaleString('es-ES')

export function filasDeEntidades(d: Diagnostico) {
  return d.entidades.map((e) => ({
    tipo: e.tipo, nombre: e.nombre, fichas: e.fichas, conResponsable: e.con_responsable,
    casanTexto: e.responsables === 0 ? '—' : `${n(e.casan)} de ${n(e.responsables)}`, sinCasar: e.fichas_sin_casar,
  }))
}

/** La causa, en una frase con cifras (regla 5: que se vea con sus datos qué pasa). */
export function avisoDelDiagnostico(d: Diagnostico): string {
  const total = d.responsables?.total ?? 0
  const casan = d.responsables?.casan ?? 0
  if (total === 0) return 'Las fichas copiadas de Bitrix24 no traen responsable.'
  if (casan === total && d.propuestas.sin_usuario === 0) return 'Todos los responsables de Bitrix24 tienen usuario en Sumied.'
  const fichas = d.entidades.reduce((a, e) => a + e.fichas_sin_casar, 0)
  return `${n(total - casan)} de ${n(total)} responsables de Bitrix24 no tienen usuario en Sumied: ${n(fichas)} fichas y ${n(d.propuestas.sin_usuario)} propuestas se quedan sin nadie.`
}

export const nombreDeTipo = (d: Diagnostico, tipo: string) => d.entidades.find((e) => e.tipo === tipo)?.nombre ?? tipo
