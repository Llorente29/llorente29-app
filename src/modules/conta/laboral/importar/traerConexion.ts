// src/modules/conta/laboral/importar/traerConexion.ts
//
// LAB3f · Una empresa de Cegid, de lo leído a lo ensayado: lo usan la pantalla de una empresa y la de todas.
//   1. guardarLectura: abre su lote, quita lo que se quedó a medias de esa misma empresa y guarda las personas.
//   2. ensayarLectura: ensaya, aparta a quien no se sabe si es trabajador o si sigue de alta, y añade los contratos de quien se
//      trae. A quien ya tiene en Sumied otro contrato abierto no se le añade ninguno: lo mira una persona.
// No trae a nadie: eso es lab_listado_aplicar, con el «sí» de la pantalla.

import { huellaDelListado } from './listadoCegid'
import {
  abrirListado, apartarFila, cargarListado, deshacerListado, ensayarListado, leerFilasEnsayadas, leerLotesConexion, mapearListado,
  type FilaEnsayada, type LoteAbierto, type ResumenEnsayo,
} from './listadoService'
import { contarAcciones, contenidoDeLectura, filasDeContratos, filasPorAclarar, juntarContratos, listadoDeLectura, nombreDeLectura, personaDeContrato, type EmpresaAbierta } from './conexionCegid'
import { filasSinContratoNiAfiliacion } from './listadoRevision'
import type { LecturaCegid } from '@/modules/conta/services/erp10LaboralService'

const conDato = (columnas: readonly (readonly [string, string])[]) => Object.fromEntries(columnas.filter(([, d]) => d))

export async function guardarLectura(cuenta: string, empresa: EmpresaAbierta, l: LecturaCegid): Promise<LoteAbierto> {
  // Lo que se leyó de esta empresa y no se trajo (se cerró el navegador): lleva datos personales y ya no sirve.
  const restos = (await leerLotesConexion(cuenta)).filter((x) => x.codigo === empresa.codigo && x.estado !== 'aplicado')
  for (const x of restos) await deshacerListado(x.id)
  const { leido } = listadoDeLectura(l)
  const huella = await huellaDelListado(new TextEncoder().encode(contenidoDeLectura(l)).buffer as ArrayBuffer)
  const lote = await abrirListado(nombreDeLectura(empresa), huella, leido.columnas, 'conexion', l.columnasContratos.map(([c]) => c))
  await cargarListado(lote.id, leido.filas, undefined, lote.repetido && lote.estado !== 'aplicado')
  await mapearListado(lote.id, conDato(l.columnas), conDato(l.columnasContratos))
  return lote
}

/** Las personas que no entran sin que alguien lo diga: sin contrato ni afiliación, o sin saber si siguen de alta. */
export function porDecidirDeLectura(l: LecturaCegid): Set<number> {
  const col = (dato: string) => l.columnas.find(([, d]) => d === dato)?.[0]
  return new Set([...filasSinContratoNiAfiliacion(listadoDeLectura(l).leido.filas, col('contrato_codigo'), col('naf')), ...filasPorAclarar(l)])
}

export interface EnsayoConexion {
  /** El de la base (su huella es la que pide «traer»), con las cuentas en personas. */
  resumen: ResumenEnsayo
  personas: FilaEnsayada[]
  /** Contratos que se crean, contando el de cada persona nueva. */
  contratos: number
}

/** yaDecididas: las filas que una persona (o un ensayo anterior) ya ha decidido; no se vuelven a apartar solas. */
export async function ensayarLectura(lote: string, l: LecturaCegid, yaDecididas: Set<string>): Promise<EnsayoConexion> {
  const leer = () => Promise.all([leerFilasEnsayadas(lote), leerFilasEnsayadas(lote, 'contratos')])
  let resumen = await ensayarListado(lote, l.filas.length + (await leerFilasEnsayadas(lote, 'contratos')).length)
  let [personas, contratos] = await leer()

  const apartar = porDecidirDeLectura(l)
  const aApartar = personas.filter((f) => apartar.has(f.fila_n) && f.accion !== 'ignorar' && f.elegido === null && !yaDecididas.has(f.id))
  const fuera = new Set(aApartar.map((f) => f.fila_n))
  const conContratos = new Map(personas
    .filter((p) => !fuera.has(p.fila_n) && !p.otroContrato && (p.accion === 'crear' || p.accion === 'completar' || p.accion === 'igual'))
    .map((p) => [p.fila_n, { nueva: p.accion === 'crear', situacion: p.situacion }]))
  const yaEstan = new Set(contratos.map((c) => c.fila_n))
  const nuevos = filasDeContratos(l, conContratos).filter((f) => !yaEstan.has(f.fila))
  const quitar = contratos.filter((c) => !conContratos.has(personaDeContrato(c.fila_n)) && c.elegido?.accion !== 'ignorar')
  const devolver = contratos.filter((c) => conContratos.has(personaDeContrato(c.fila_n)) && c.elegido?.accion === 'ignorar')

  if (aApartar.length || nuevos.length || quitar.length || devolver.length) {
    for (const f of aApartar) yaDecididas.add(f.id)
    const elegir: [string, 'ignorar' | null][] = [...[...aApartar, ...quitar].map((f): [string, 'ignorar'] => [f.id, 'ignorar']), ...devolver.map((f): [string, null] => [f.id, null])]
    for (let i = 0; i < elegir.length; i += 10) await Promise.all(elegir.slice(i, i + 10).map(([id, que]) => apartarFila(lote, id, que)))
    if (nuevos.length) await cargarListado(lote, nuevos, undefined, false, 'contratos')
    resumen = await ensayarListado(lote, l.filas.length + contratos.length + nuevos.length)
    ;[personas, contratos] = await leer()
  }
  const j = juntarContratos(personas, contratos)
  // En la base una fila puede ser un contrato: aquí se cuentan personas.
  const cCentro = l.columnas.find(([, d]) => d === 'centro')?.[0]
  const centros = resumen.centros_sin_casar.map((c) => ({ ...c, filas: cCentro ? l.filas.filter((f) => f.datos[cCentro] === c.centro).length : c.filas })).filter((c) => c.filas > 0)
  return { resumen: { ...resumen, filas: j.personas.length, acciones: contarAcciones(j.personas), centros_sin_casar: centros }, personas: j.personas, contratos: j.nuevos }
}
