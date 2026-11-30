// src/modules/conta/gestoria/r23k/catalogo.ts
//
// R23k · Lo que lee «Cargar las respuestas de QBO (Excel)» de la base: el Excel, en el navegador (no se sube ni se
// guarda), y los dos catálogos públicos para la dirección: código postal → municipio (INE, conta_cp_municipio, de la 0700)
// y prefijo → provincia (conta_provincia_cp, de la 0550). Regla 40: nombres comprobados contra esas migraciones.

import { mensaje, tabla } from '@/modules/conta/services/bd'
import type { ErrorDeBase } from '@/modules/conta/lib/errorBase'
import { codigosPostalesDe, filasDelLibro, type Catalogo, type FilaExcel } from './excelQbo'

/** Las filas del Excel, leído en el navegador. */
export async function leerExcel(fichero: File): Promise<FilaExcel[]> {
  const XLSX = await import('xlsx')
  let libro
  try { libro = XLSX.read(await fichero.arrayBuffer(), { type: 'array' }) }
  catch { throw new Error('No se ha podido abrir el fichero: tiene que ser el Excel (.xlsx) que devolvió QBO.') }
  return filasDelLibro(XLSX, libro)
}

/** Los municipios de los códigos postales del Excel y las provincias. */
export async function leerCatalogo(filas: FilaExcel[]): Promise<Catalogo> {
  const cps = codigosPostalesDe(filas)
  const cat: Catalogo = { municipios: {}, provincias: {} }
  const p = await tabla('conta_provincia_cp').select('prefijo, provincia')
  if (p.error) throw new Error(mensaje('No se han podido leer las provincias', p.error as ErrorDeBase))
  for (const x of (p.data ?? []) as { prefijo: string; provincia: string }[]) cat.provincias[x.prefijo] = x.provincia
  for (let i = 0; i < cps.length; i += 200) {
    const m = await tabla('conta_cp_municipio').select('cp, municipio, municipio_direccion, tramos').in('cp', cps.slice(i, i + 200))
    if (m.error) throw new Error(mensaje('No se han podido leer los municipios', m.error as ErrorDeBase))
    for (const x of (m.data ?? []) as { cp: string; municipio: string; municipio_direccion: string; tramos: number }[]) {
      (cat.municipios[x.cp] ??= []).push({ municipio: x.municipio, municipioDireccion: x.municipio_direccion, tramos: x.tramos })
    }
  }
  return cat
}
