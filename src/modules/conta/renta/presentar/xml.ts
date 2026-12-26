// src/modules/conta/renta/presentar/xml.ts
//
// REN19 (25/12) · Escribe el XML del modelo 100 en el orden que pide Hacienda. El orden y los nombres salen de su esquema (Renta2025.xsd), resumido
// en esquema2025.json: cada tipo es la lista de sus elementos, y «Nombre:7» dice que dentro lleva el tipo 7. Un nombre que no está en el esquema es
// un error, no un hueco. Sin red ni pantalla.

export interface Esquema { raiz: number; tipos: string[] }
/** Un elemento: su texto, lo que lleva dentro (las claves con @ son atributos) o varios iguales seguidos. */
export type Nodo = string | { [nombre: string]: Nodo | Nodo[] | undefined }
type Grupo = Exclude<Nodo, string>

export const escapar = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Pone un valor en su ruta («Resultados/BaseLiquidableRes/BLGGRAV»), haciendo los grupos que falten. */
export function poner(raiz: Grupo, ruta: string, valor: Nodo | Nodo[]): void {
  const pasos = ruta.split('/'), ultimo = pasos.pop()!
  let aqui = raiz
  for (const p of pasos) {
    const hay = aqui[p]
    if (hay !== undefined && (typeof hay === 'string' || Array.isArray(hay))) throw new Error(`«${ruta}»: «${p}» no es un grupo`)
    aqui = (hay ?? (aqui[p] = {})) as Grupo
  }
  aqui[ultimo] = valor
}

export function aXml(esquema: Esquema, raiz: string, arbol: Grupo): string {
  const escribir = (nombre: string, n: Nodo, tipo: number | null, donde: string): string => {
    if (typeof n === 'string') {
      if (tipo !== null) throw new Error(`${donde}: es un grupo y lleva un texto`)
      return `<${nombre}>${escapar(n)}</${nombre}>`
    }
    const atributos = Object.entries(n).filter(([k, v]) => k.startsWith('@') && v !== undefined).map(([k, v]) => ` ${k.slice(1)}="${escapar(String(v))}"`).join('')
    const hijos = tipo === null || !esquema.tipos[tipo] ? [] : esquema.tipos[tipo].split(' ').map((h) => h.split(':'))
    const sobra = Object.keys(n).find((k) => !k.startsWith('@') && n[k] !== undefined && !hijos.some(([h]) => h === k))
    if (sobra) throw new Error(`${donde}: «${sobra}» no está en el esquema de Hacienda`)
    const dentro = hijos.flatMap(([h, t]) => {
      const v = n[h]
      if (v === undefined) return []
      return (Array.isArray(v) ? v : [v]).map((x) => escribir(h, x, t === undefined ? null : Number(t), `${donde}/${h}`))
    }).join('')
    return `<${nombre}${atributos}>${dentro}</${nombre}>`
  }
  return `<?xml version="1.0" encoding="UTF-8"?>${escribir(raiz, arbol, esquema.raiz, raiz)}`
}
