// src/modules/conta/crm/clientes/ficha/resumen/modeloResumen.ts
//
// FD17 · «Resumen IA» de la ficha (definición §4.16): la lógica pura de la caja (la prueban las unitarias).
//   · haceCuanto(): «hace un momento», «hace 12 min», «hace 2 h», «hace 3 días» o «el 05/12».
//   · estadoResumen(): sin resumen, al día o con datos cambiados («Resumen de hace X · Rehacer»).
//   · confirmacion(): lo que dice la pantalla al acabar (regla 8: con contenido, no «Hecho»).
// Los tipos y las secciones son los de la función (supabase/functions/_shared/crm/resumenFicha.ts): una sola verdad.
import type { MaterialFicha, ResultadoFicha } from '../../../../../../../supabase/functions/_shared/crm/resumenFicha.ts'

export interface ResumenGuardado { id: string | null; resultado: ResultadoFicha; huella: string; material: MaterialFicha; creado_at: string }
export interface LecturaResumen { ultimo: ResumenGuardado | null; huella: string }
export type EstadoResumen = { tipo: 'nada' } | { tipo: 'al_dia'; r: ResumenGuardado } | { tipo: 'cambiado'; r: ResumenGuardado }

export function haceCuanto(iso: string, ahora: Date): string {
  const min = Math.floor((ahora.getTime() - new Date(iso).getTime()) / 60_000)
  if (min < 1) return 'hace un momento'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.floor(h / 24)
  if (d < 7) return d === 1 ? 'hace 1 día' : `hace ${d} días`
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'numeric' }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]))
  return `el ${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}`
}

export function estadoResumen(l: LecturaResumen | null | undefined): EstadoResumen {
  if (!l?.ultimo) return { tipo: 'nada' }
  return l.ultimo.huella === l.huella ? { tipo: 'al_dia', r: l.ultimo } : { tipo: 'cambiado', r: l.ultimo }
}

/** Regla 8: «Resumen hecho con 14 datos de la ficha · 3 frases, cada una con su fuente». */
export function confirmacion(r: ResultadoFicha, datos: number): string {
  const de = `${datos} ${datos === 1 ? 'dato' : 'datos'} de la ficha`
  if (r.vacio) {
    return datos <= 1 ? 'La ficha aún no tiene datos que resumir (solo el nombre). No se ha llamado a la IA.'
      : `La IA no ha dado ninguna frase que se pueda comprobar con los ${de}${r.descartadas ? ` (${r.descartadas} descartadas por no tener fuente o cifras que no salen de la ficha)` : ''}.`
  }
  const frases = `${r.frases.length} ${r.frases.length === 1 ? 'frase' : 'frases'}, cada una con su fuente`
  return `Resumen hecho con ${de} · ${frases}${r.descartadas ? ` · ${r.descartadas} descartada${r.descartadas === 1 ? '' : 's'} por no salir de la ficha` : ''}.`
}
