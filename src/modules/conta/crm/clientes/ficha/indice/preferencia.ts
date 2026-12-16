// FD4 · «Ver como» recordado por persona. ADAPTADOR: hoy en localStorage (clave por cuenta y persona); A COMPROBAR: la base
// no tiene dónde guardarlo (conta_crm_ajuste es de la cuenta; conta_crm_vista exige un objeto y es de listas). Cuando la
// coordinadora diseñe la tabla, solo se cambia el cuerpo de estas dos funciones; la ficha no se entera.
import { esArea, type AreaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'

const clave = (cuenta: string, persona: string) => `crm.ficha.verComo.${cuenta}.${persona}`

export function leerPreferenciaVerComo(cuenta: string, persona: string): AreaVerComo | null {
  try { const v = window.localStorage.getItem(clave(cuenta, persona)); return esArea(v) ? v : null } catch { return null }
}

export function guardarPreferenciaVerComo(cuenta: string, persona: string, area: AreaVerComo): void {
  try { window.localStorage.setItem(clave(cuenta, persona), area) } catch { /* sin almacenamiento: vale para esta visita */ }
}
