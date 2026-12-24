// src/modules/conta/certificados/lista.ts
//
// NOT4 · La lista de certificados que saca el programa del ordenador del despacho (public/descargas/lista-certificados.ps1):
// se lee, se casa con los clientes por NIF y se dice qué pasa con cada fila antes de guardar nada. Puro: ni red ni base.
import type { Cliente } from './api'
import { diasHasta } from './modelo'

export const COLUMNAS = ['titular', 'nif', 'representante', 'nif_representante', 'tipo', 'emisor', 'emitido', 'caduca', 'donde'] as const
type Fila = Record<(typeof COLUMNAS)[number], string>

export interface Apuntado { id: string; party_id: string; tipo: string; titular_nif: string | null; caduca_el: string }
export interface Nuevo {
  party_id: string; tipo: string; titular_nombre: string; titular_nif: string | null; emisor: string; emitido_el: string | null; caduca_el: string; donde: 'despacho'; donde_detalle: string
}
export type Que = 'nuevo' | 'caducado' | 'ya_esta' | 'sustituido' | 'sin_cliente' | 'repetido' | 'mal'
export interface Renglon { linea: number; que: Que; titular: string; nif: string; caduca: string; cliente: string | null; partyId: string | null; nuevo: Nuevo | null; renueva: string[] }

export const QUE: Record<Que, string> = {
  nuevo: 'Se apunta', caducado: 'Ya caducado', ya_esta: 'Ya estaba', sustituido: 'Hay otro más nuevo', sin_cliente: 'Sin cliente en Sumied', repetido: 'Dos clientes con ese NIF', mal: 'No se entiende',
}

/** El NIF como se compara: sin guiones, espacios ni el «ES» de delante. */
export const nifLlano = (t: string | null | undefined): string => (t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^ES(?=[A-Z0-9]{9}$)/, '')

/** El CSV del programa, también si se ha abierto y guardado con Excel (comas, fechas DD/MM/AAAA). */
export function leerLista(texto: string): Fila[] {
  const t = texto.replace(/^\uFEFF/, '')
  const sep = (t.split(/\r?\n/, 1)[0].match(/;/g) ?? []).length >= 5 ? ';' : ','
  const filas: string[][] = [[]]
  let campo = '', dentro = false
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (dentro) { if (c !== '"') campo += c; else if (t[i + 1] === '"') { campo += '"'; i++ } else dentro = false } else if (c === '"') dentro = true
    else if (c === sep) { filas[filas.length - 1].push(campo); campo = '' } else if (c === '\n') { filas[filas.length - 1].push(campo); campo = ''; filas.push([]) } else if (c !== '\r') campo += c
  }
  filas[filas.length - 1].push(campo)
  const cabecera = filas[0].map((x) => x.trim().toLowerCase())
  if (COLUMNAS.some((c) => !cabecera.includes(c))) throw new Error('Ese archivo no es la lista que saca el programa: le faltan columnas. Elige «lista-certificados.csv».')
  return filas.slice(1).filter((f) => f.some((x) => x.trim())).map((f) => Object.fromEntries(COLUMNAS.map((c) => [c, (f[cabecera.indexOf(c)] ?? '').trim()])) as Fila)
}

function dia(t: string): string | null {
  const m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(t), iso = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : t
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null
  const d = new Date(`${iso}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : null
}
const tipoDe = (f: Fila): string | null => f.tipo === 'persona' ? 'persona_fisica' : f.tipo === 'sello' ? 'sello'
  : f.tipo === 'representante' ? (/^[EH]/.test(nifLlano(f.nif)) ? 'representante_sin_personalidad' : 'representante_pj') : null
const clave = (x: { party_id: string; tipo: string; titular_nif: string | null }) => `${x.party_id}|${x.tipo}|${nifLlano(x.titular_nif)}`

/** Qué se hace con cada fila. De un mismo titular y cliente solo vale el que caduca más tarde; el apuntado antes queda como renovado. */
export function repasar(filas: readonly Fila[], clientes: readonly Cliente[], apuntados: readonly Apuntado[], ahora: Date = new Date()): Renglon[] {
  const porNif = new Map<string, Cliente[]>()
  for (const c of clientes) { const n = nifLlano(c.nif); if (n) porNif.set(n, [...(porNif.get(n) ?? []), c]) }
  const lista = filas.map((f, i): Renglon => {
    const tipo = tipoDe(f), caduca = dia(f.caduca), nif = nifLlano(f.nif)
    const r: Renglon = { linea: i + 2, que: 'mal', titular: f.titular || f.representante || '(sin nombre)', nif, caduca: caduca ?? f.caduca, cliente: null, partyId: null, nuevo: null, renueva: [] }
    if (!tipo || !caduca) return r
    const suyos = nif ? porNif.get(nif) ?? [] : []
    if (suyos.length !== 1) return { ...r, que: suyos.length ? 'repetido' : 'sin_cliente' }
    const emitido = dia(f.emitido)
    const nuevo: Nuevo = {
      party_id: suyos[0].party_id, tipo, titular_nombre: (f.representante || r.titular).slice(0, 200), titular_nif: (nifLlano(f.nif_representante) || nif).slice(0, 20), emisor: (f.emisor || 'Sin decir').slice(0, 80),
      emitido_el: emitido && emitido <= caduca ? emitido : null, caduca_el: caduca, donde: 'despacho', donde_detalle: f.donde === 'archivo' ? 'En archivo, en el ordenador de los certificados' : 'Instalado en el ordenador de los certificados',
    }
    return { ...r, que: 'nuevo', cliente: suyos[0].nombre, partyId: suyos[0].party_id, nuevo }
  })
  const ultimo = new Map<string, Renglon>()
  for (const r of lista) if (r.nuevo) { const k = clave(r.nuevo), u = ultimo.get(k); if (!u || r.nuevo.caduca_el > u.nuevo!.caduca_el) ultimo.set(k, r) }
  return lista.map((r) => {
    if (!r.nuevo) return r
    const k = clave(r.nuevo), antes = apuntados.filter((a) => clave(a) === k)
    if (antes.some((a) => a.caduca_el === r.nuevo!.caduca_el)) return { ...r, que: 'ya_esta', nuevo: null }
    if (ultimo.get(k) !== r || antes.some((a) => a.caduca_el > r.nuevo!.caduca_el)) return { ...r, que: 'sustituido', nuevo: null }
    return { ...r, que: diasHasta(r.nuevo.caduca_el, ahora) < 0 ? 'caducado' : 'nuevo', renueva: antes.map((a) => a.id) }
  })
}
