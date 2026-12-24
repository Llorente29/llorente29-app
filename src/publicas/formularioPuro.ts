// src/publicas/formularioPuro.ts
//
// EMB8 · Lo puro de la página del formulario: leer lo contestado en cada pregunta, como lo espera conta_crm_formulario_enviar, o decir qué
// falta. Lo que manda es la base; esto solo evita un viaje. Pruebas: tests/unit/modules/conta/crm/embudos/formularioPuro.test.ts.

export type TipoPregunta = 'texto' | 'texto_largo' | 'numero' | 'importe' | 'fecha' | 'si_no' | 'lista' | 'lista_multiple' | 'telefono' | 'correo'
export interface Pregunta { campo: string; etiqueta: string; obligatorio: boolean; tipo: TipoPregunta; opciones?: { clave: string; nombre: string }[] | null }

/** «1.200,50», «1200.5» o «1200» → «1200.50»; null si no es un número. */
export function numeroDe(v: string): string | null {
  const t = v.replace(/[\s€]/g, '')
  const n = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^-?\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t
  return /^-?\d{1,12}(\.\d{1,4})?$/.test(n) ? n : null
}

export function leerRespuesta(c: Pregunta, dicho: string | string[]): { valor: string | string[] | null } | { falta: string } {
  if (Array.isArray(dicho)) return dicho.length ? { valor: dicho } : c.obligatorio ? { falta: `Falta contestar: ${c.etiqueta}.` } : { valor: null }
  const v = dicho.trim()
  if (!v) return c.obligatorio ? { falta: `Falta contestar: ${c.etiqueta}.` } : { valor: null }
  if (c.tipo === 'correo' && !/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(v)) return { falta: 'Revisa el correo: tiene que ser como nombre@ejemplo.com.' }
  if (c.tipo === 'telefono' && v.replace(/\D/g, '').length < 9) return { falta: 'Revisa el teléfono: le faltan cifras.' }
  if (c.tipo === 'numero' || c.tipo === 'importe') { const n = numeroDe(v); return n === null ? { falta: `Tiene que ser un número: ${c.etiqueta}.` } : { valor: n } }
  return { valor: v }
}
