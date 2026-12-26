// src/modules/conta/estimacion/useLibrosDelPeriodo.ts
//
// Los libros de ingresos y de gastos de un autónomo en estimación, de un trimestre o de lo que va de año: las mismas
// anotaciones que ven el libro y el 130. De aquí leen los listados (ListadoEstimacionPage) y el Inicio de la empresa
// (cinta360/CifrasEstimacion), para que digan lo mismo (regla 31).

import { useMemo } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { leerEmitidas, leerGrupos, leerGruposPuestos, leerOtros, leerRecibidas } from '@/modules/conta/services/estimacionService'
import { leerBienes, leerExistencias, leerPersonal } from '@/modules/conta/services/bienesService'
import { anotacionesAmortizacion, anotacionesPersonal } from './bienes'
import { anotacionesExistencias } from './existencias'
import { armarLibro, limitesTrimestre, type Grupo, type ModoTrimestre, type Trimestre } from './libro'
import type { useEstimacion } from './useEstimacion'

export function useLibrosDelPeriodo(e: ReturnType<typeof useEstimacion>, anio: number, t: Trimestre, modo: ModoTrimestre, anioDeHoy: number) {
  const { desde, hasta } = limitesTrimestre(anio, t, modo)

  const datos = useLeer(e.accountId && e.companyId && e.datos ? async () => {
    const a = e.accountId!, c = e.companyId!
    const [facturas, otrosI, recibidas, otrosG, puestosG, bienes, personal, existencias] = await Promise.all([
      leerEmitidas(a, c, desde, hasta), leerOtros(a, c, 'ingreso', desde, hasta), leerRecibidas(a, c, desde, hasta), leerOtros(a, c, 'gasto', desde, hasta), leerGruposPuestos(a, c, 'recibida'),
      leerBienes(a, c), leerPersonal(a, c, desde, hasta), leerExistencias(a, c, desde, hasta)])
    const puestosI = await leerGruposPuestos(a, c, 'emitida', facturas.map((x) => x.id))
    return { facturas, otrosI, puestosI, recibidas, otrosG, puestosG, bienes: bienes.bienes, personal, existencias }
  } : null, `${e.companyId}:listado:${desde}:${hasta}:${e.datos ? 'si' : 'no'}`)

  const { gruposI, gruposG } = useLeerGrupos()
  const libros = useMemo(() => {
    if (!e.datos || !datos.datos || !gruposI || !gruposG) return null
    const d = datos.datos
    const base = { actividades: e.datos.actividades, reglas: e.datos.reglas, actividad: null }
    return {
      // EXI1 · La variación de existencias del 31/12 (grupo 09 si suben, 02 si bajan), como ERP10.
      ing: armarLibro({ ...base, tipo: 'ingresos', facturas: d.facturas, otros: d.otrosI, puestos: d.puestosI, grupos: gruposI, extras: anotacionesExistencias(d.existencias, 'ingresos', desde, hasta) }),
      gas: armarLibro({ ...base, tipo: 'gastos', facturas: d.recibidas, otros: d.otrosG, puestos: d.puestosG, grupos: gruposG,
        // LIB1 · Como el libro de gastos y el 130: la amortización de las fichas y el personal también son gasto (ERP10 los suma).
        extras: [...anotacionesExistencias(d.existencias, 'gastos', desde, hasta), ...anotacionesPersonal(d.personal, desde, hasta),
          ...anotacionesAmortizacion(d.bienes, anio, modo === 'acumulado' ? ([1, 2, 3, 4] as Trimestre[]).filter((q) => q <= t) : [t], anioDeHoy, e.datos.reglas.actividadPorDefecto?.id ?? null)] }),
    }
  }, [e.datos, datos.datos, gruposI, gruposG, desde, hasta, anio, modo, t, anioDeHoy])

  return { datos, libros, gruposI, gruposG }
}

function useLeerGrupos(): { gruposI: Grupo[] | null; gruposG: Grupo[] | null } {
  const g = useLeer<{ i: Grupo[]; g: Grupo[] }>(async () => ({ i: await leerGrupos('ingresos'), g: await leerGrupos('gastos') }), 'listado:grupos')
  return { gruposI: g.datos?.i ?? null, gruposG: g.datos?.g ?? null }
}
