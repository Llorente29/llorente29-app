// supabase/functions/conta-renta-hacienda/leerXml.ts
//
// REN24 · Lo que dice el fichero de una renta. Aparte y sin importar nada, para que también lo usen las pruebas de pantalla.
export interface LoDelFichero { nif: string; /** Apellidos y nombre, como van en el fichero: la consulta a Hacienda los pide. */ nombre: string; ejercicio: number; resultadoCents: number; modalidad: 'individual' | 'conjunta' }
/** Lo que dice el propio fichero. Null si no es una renta entera. */
export function leerXml(xml: string): LoDelFichero | null {
  const uno = (re: RegExp) => { const l = [...xml.matchAll(re)]; return l.length === 1 ? l[0][1] : null }
  const nif = uno(/<DPNIF_D>([A-Z0-9]{9})<\/DPNIF_D>/g), nombre = uno(/<DP_APENOM_D>([^<&]+)<\/DP_APENOM_D>/g), sale = uno(/<RESINGDEV>(-?\d+\.\d{2})<\/RESINGDEV>/g), tipo = uno(/ TIPOTRIBUTACION="([12])"/g), ejercicio = uno(/ ejercicio="(\d{4})"/g)
  if (!nif || !nombre || !sale || !tipo || !ejercicio || !/ modelo="100"/.test(xml) || !xml.trimEnd().endsWith('</Declaracion>') || /[\r\n\t]/.test(xml)) return null
  return { nif, nombre, ejercicio: Number(ejercicio), resultadoCents: Math.round(Number(sale) * 100), modalidad: tipo === '2' ? 'conjunta' : 'individual' }
}
