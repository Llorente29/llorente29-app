// src/modules/conta/crm/inteligenteModelo.ts
//
// CW8 · El número inteligente de WhatsApp: lo que la pantalla de ajustes hace sin la base (puro, probado en unitarias).
// Pasar de lo que da el servidor a lo que se edita, comprobar antes de guardar y decir cada regla en palabras.
import type { AjusteWa, ColaWa, InteligenteWa, ReglaWa, TipoReglaWa } from '@/modules/conta/crm/canal'

export interface EdicionWa { ajuste: AjusteWa; colas: ColaWa[]; reglas: ReglaWa[] }

export const DIAS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'] as const

export function ajusteDeSerie(): AjusteWa {
  return {
    encendido: false, firma: true, horario: { dias: [1, 2, 3, 4, 5], desde: '09:00', hasta: '19:00', zona: 'Europe/Madrid' },
    fuera_horario_texto: null, menu_texto: null, aviso_persona_min: 30, aviso_encargado_min: 120,
  }
}

/** Lo del servidor, listo para editar: cada cola con su clave (su id) y cada regla apuntando a esa clave. */
export function desdeServidor(d: InteligenteWa): EdicionWa {
  const colas = d.colas.map((c) => ({ ...c, clave: c.id ?? c.clave }))
  return {
    ajuste: d.ajuste ? { ...ajusteDeSerie(), ...d.ajuste, horario: { ...ajusteDeSerie().horario, ...(d.ajuste.horario ?? {}) } } : ajusteDeSerie(),
    colas,
    reglas: d.reglas.map((r) => ({ tipo: r.tipo, palabras: r.palabras ?? [], cola: r.cola_id })),
  }
}

/** «renta, declaración; nómina» → ['renta', 'declaración', 'nómina'] (sin vacías ni repetidas). */
export function palabrasDeTexto(t: string): string[] {
  const vistas = new Set<string>()
  return t.split(/[,;\n]/).map((x) => x.trim()).filter((x) => {
    const k = x.toLowerCase()
    if (!x || vistas.has(k)) return false
    vistas.add(k)
    return true
  })
}

/** Lo que impide guardar, en palabras. Vacío: se puede guardar. */
export function problemas(e: EdicionWa): string[] {
  const out: string[] = []
  const nombres = new Set<string>()
  e.colas.forEach((c, i) => {
    const n = c.nombre.trim()
    if (!n) out.push(`La cola ${i + 1} no tiene nombre.`)
    else if (nombres.has(n.toLowerCase())) out.push(`Hay dos colas que se llaman «${n}».`)
    nombres.add(n.toLowerCase())
    if (c.personas.length === 0) out.push(`En «${n || `la cola ${i + 1}`}» no hay nadie: lo que le llegue se quedará sin responsable.`)
  })
  const claves = new Set(e.colas.map((c) => c.clave ?? c.id))
  e.reglas.forEach((r, i) => {
    if (r.tipo === 'palabras' && r.palabras.length === 0) out.push(`La regla ${i + 1} no tiene palabras.`)
    if ((r.tipo === 'palabras' || r.tipo === 'siempre') && !r.cola) out.push(`La regla ${i + 1} no dice a qué cola va.`)
    if (r.cola && !claves.has(r.cola)) out.push(`La regla ${i + 1} va a una cola que ya no existe.`)
  })
  if (e.ajuste.encendido && e.reglas.length === 0) out.push('Para encender el reparto hace falta al menos una regla.')
  if (e.ajuste.encendido && !e.reglas.some((r) => r.tipo === 'siempre')) {
    out.push('Añade al final una regla «El resto» para que nada se quede sin cola.')
  }
  const h = e.ajuste.horario
  if (!/^\d{2}:\d{2}$/.test(h.desde) || !/^\d{2}:\d{2}$/.test(h.hasta) || h.desde >= h.hasta) out.push('El horario no cuadra: la hora de cierre tiene que ser después de la de apertura.')
  return out
}

const NOMBRE_TIPO: Record<TipoReglaWa, string> = {
  cliente_conocido: 'Si ya es cliente', palabras: 'Si el mensaje dice', fuera_horario: 'Fuera de horario', siempre: 'El resto',
}
export const TIPOS_REGLA = Object.entries(NOMBRE_TIPO).map(([tipo, nombre]) => ({ tipo: tipo as TipoReglaWa, nombre }))

/** Una regla en una frase, como la leería el despacho. */
export function enPalabras(r: ReglaWa, colas: ColaWa[]): string {
  const cola = colas.find((c) => (c.clave ?? c.id) === r.cola)?.nombre ?? null
  switch (r.tipo) {
    case 'cliente_conocido': return 'Si ya es cliente y su ficha tiene responsable, va a esa persona.'
    case 'palabras': return `Si el mensaje dice ${r.palabras.map((p) => `«${p}»`).join(' o ') || '…'}, va a ${cola ?? '…'}.`
    case 'fuera_horario': return `Fuera de horario se contesta solo con el mensaje de fuera de horario${cola ? ` y va a ${cola}` : ''}.`
    case 'siempre': return `Todo lo demás va a ${cola ?? '…'}.`
  }
}

/** Mover una regla arriba (-1) o abajo (+1). */
export function mover<T>(lista: T[], i: number, paso: -1 | 1): T[] {
  const j = i + paso
  if (j < 0 || j >= lista.length) return lista
  const out = [...lista]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}
