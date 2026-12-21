// FD4 · «Ver como» recordado por persona. ADAPTADOR: hoy en localStorage (clave por cuenta y persona); A COMPROBAR: la base
// no tiene dónde guardarlo (conta_crm_ajuste es de la cuenta; conta_crm_vista exige un objeto y es de listas). Cuando la
// coordinadora diseñe la tabla, solo se cambia el cuerpo de estas dos funciones; la ficha no se entera.
import { esArea, type AreaVerComo } from '@/modules/conta/crm/clientes/ficha/indice/modeloIndice'

const clave = (cuenta: string, persona: string) => `crm.ficha.verComo.${cuenta}.${persona}`

/**
 * C7 (19/12) · Hasta hoy la ficha arrancaba en el área de Equipo y guardaba «Laboral» sin que nadie lo eligiera. Una
 * preferencia «Laboral» guardada ANTES de esta versión se migra a «Todo» UNA vez (la marca `.v2`); la que se elija
 * después se respeta.
 */
const marca = (cuenta: string, persona: string) => `${clave(cuenta, persona)}.v2`

export function leerPreferenciaVerComo(cuenta: string, persona: string): AreaVerComo | null {
  try {
    const ls = window.localStorage
    let v = ls.getItem(clave(cuenta, persona))
    if (!ls.getItem(marca(cuenta, persona))) {
      if (v === 'laboral') { ls.setItem(clave(cuenta, persona), 'todo'); v = 'todo' }
      ls.setItem(marca(cuenta, persona), '1')
    }
    return esArea(v) ? v : null
  } catch { return null }
}

export function guardarPreferenciaVerComo(cuenta: string, persona: string, area: AreaVerComo): void {
  try { window.localStorage.setItem(clave(cuenta, persona), area); window.localStorage.setItem(marca(cuenta, persona), '1') } catch { /* sin almacenamiento: vale para esta visita */ }
}
