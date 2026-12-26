// src/modules/conta/renta/fiscales/leer.ts
//
// REN21 (25/12) · El fichero de datos fiscales que Hacienda entrega a los programas (ejercicio 2025): una línea por dato, de ancho fijo. El diseño
// es el suyo (diseno2025.json, sacado de «2025_Datos_Fiscales_EEDD.xlsx», v1.3): «campo|posición|longitud». Sin red ni pantalla.
import diseno from './diseno2025.json'

export type Codigo = keyof typeof diseno
export interface Registro { codigo: Codigo; titulo: string; campos: Record<string, string> }
export interface FicheroFiscal { ejercicio: number; registros: Registro[]; /** Líneas con un código que no está en el diseño: Hacienda ha añadido algo. */ sinDiseno: string[] }

export const esCodigo = (c: string): c is Codigo => Object.prototype.hasOwnProperty.call(diseno, c)

/** Un importe en céntimos; si es negativo, Hacienda pone una N delante. */
export function centimos(v: string | undefined): number {
  const t = (v ?? '').trim(), m = /^(N?)(\d+)$/.exec(t)
  if (!t) return 0
  if (!m) throw new Error(`Los datos fiscales traen un importe que no se entiende: «${t}»`)
  return m[1] ? -Number(m[2]) : Number(m[2])
}
/** AAAAMMDD → AAAA-MM-DD; a ceros o en blanco, null. */
export const dia = (v: string | undefined): string | null => { const m = /^(\d{4})(\d{2})(\d{2})$/.exec((v ?? '').trim()); return m && m[1] !== '0000' ? `${m[1]}-${m[2]}-${m[3]}` : null }

export function leerFichero(texto: string): FicheroFiscal {
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim()), cabecera = /^0DDFF(\d{4})/.exec(lineas[0] ?? '')
  if (!cabecera) throw new Error('No es un fichero de datos fiscales de Hacienda.')
  // Cortado a medias faltarían datos sin que se note.
  if (!/^99/.test(lineas[lineas.length - 1])) throw new Error('El fichero de datos fiscales está incompleto.')
  const registros: Registro[] = [], sinDiseno: string[] = []
  for (const l of lineas.slice(1, -1)) {
    if (l[0] === '1') continue
    const codigo = [l.slice(1, 4), l.slice(1, 3)].find((c) => esCodigo(c) && /^\d+$/.test(l.slice(1 + c.length, 8)))
    if (!codigo || !esCodigo(codigo)) { sinDiseno.push(l.slice(1, 8).trim()); continue }
    const d = diseno[codigo]
    registros.push({ codigo, titulo: d.titulo, campos: Object.fromEntries(d.campos.map((c) => { const [n, desde, largo] = c.split('|'); return [n, l.slice(Number(desde) - 1, Number(desde) - 1 + Number(largo)).trim()] })) })
  }
  return { ejercicio: Number(cabecera[1]), registros, sinDiseno }
}
