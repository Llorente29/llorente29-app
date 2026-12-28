// src/modules/conta/laboral/importar/traerConexion.ts
//
// LAB3f · Una empresa de Cegid, de lo leído a lo ensayado, con la sesión de quien mira la pantalla:
//   1. guardarLectura: abre su lote, quita lo que se quedó a medias de esa misma empresa y guarda las personas.
//   2. ensayarLectura: ensaya, aparta a quien no se sabe si es trabajador o si sigue de alta, y añade los contratos de quien se trae.
// No trae a nadie: eso es lab_listado_aplicar, con el «sí» de la pantalla. Las reglas, en _shared/erp10LaboralLote.ts.

import { abrirListado, apartarFila, cargarListado, deshacerListado, ensayarListado, leerFilasEnsayadas, leerLotesConexion, mapearListado, type LoteAbierto } from './listadoService'
import { ensayarLote, guardarLote, type EmpresaAbierta, type EnsayoConexion, type LecturaCegid } from '../../../../../supabase/functions/_shared/erp10LaboralLote.ts'

export { porDecidirDeLectura, type EnsayoConexion } from '../../../../../supabase/functions/_shared/erp10LaboralLote.ts'

const base = {
  abrir: (nombre: string, huella: string, columnas: string[], contratos: string[]) => abrirListado(nombre, huella, columnas, 'conexion', contratos),
  cargar: (lote: string, filas: Parameters<typeof cargarListado>[1], deNuevo: boolean, hoja: 'trabajadores' | 'contratos') => cargarListado(lote, filas, undefined, deNuevo, hoja),
  mapear: mapearListado, ensayar: ensayarListado, elegir: apartarFila, filas: leerFilasEnsayadas,
}

export async function guardarLectura(cuenta: string, empresa: EmpresaAbierta, l: LecturaCegid): Promise<LoteAbierto> {
  // Lo que se leyó de esta empresa y no se trajo (se cerró el navegador): lleva datos personales y ya no sirve.
  const restos = (await leerLotesConexion(cuenta)).filter((x) => x.codigo === empresa.codigo && x.estado !== 'aplicado' && x.deAlguien)
  for (const x of restos) await deshacerListado(x.id)
  return guardarLote<LoteAbierto>(base, empresa, l)
}

export const ensayarLectura = (lote: string, l: LecturaCegid, yaDecididas: Set<string>): Promise<EnsayoConexion> => ensayarLote(base, lote, l, yaDecididas)
