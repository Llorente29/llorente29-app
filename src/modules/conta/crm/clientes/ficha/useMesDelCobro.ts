// En qué mes entra lo que se cobra con la cuota: la misma regla para «Trabajo extra» y para «Añadir cargo». Sale puesto el primero cuyo cargo
// aún está por hacer; los que no valen se enseñan con su porqué.
import { useState } from 'react'
import { useCalendarioCobro } from '@/modules/conta/crm/clientes/ficha/datosTrabajoExtra'
import { mesesDelTrabajo, mesesElegibles, primerMesLibre, type CalendarioCobro, type MesElegible } from '@/modules/conta/crm/clientes/ficha/modeloTrabajoExtra'
import { mesLargo } from '@/modules/conta/crm/clientes/ficha/modeloNotas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'

export interface MesDelCobro {
  calendario: CalendarioCobro | undefined
  error: Error | null
  meses: MesElegible[]
  /** El elegido o, si no se ha tocado, el que sale puesto; null si no cabe en ninguno. */
  primerMes: string | null
  suyos: { meses: MesElegible[]; mal: MesElegible | null }
  vale: boolean
  /** Los suyos cuyo cobro ya está aprobado: al apuntar algo más, hay que volver a aprobarlos. */
  reaprobar: MesElegible[]
  elegir: (mes: string | null) => void
  /** Justo antes de guardar, con el día de ahora: la ficha pudo quedarse abierta de un día para otro. Null si sigue valiendo. */
  yaNoVale: () => string | null
}

export function useMesDelCobro(d: { cuenta: string; empresa: string | null; partyId: string; abierto: boolean; medio: 'domiciliacion' | 'enlace'; plazos: number }): MesDelCobro {
  const [elegido, elegir] = useState<string | null>(null)
  const hoy = hoyEnMadrid() // el de ahora, no el de cuando se abrió la ficha
  const q = useCalendarioCobro(d.cuenta, d.empresa, d.partyId, hoy.slice(0, 7), d.abierto)
  const calendario = q.data
  const meses = calendario ? mesesElegibles(hoy, calendario, d.medio) : []
  const primerMes = elegido ?? primerMesLibre(meses, d.plazos)
  const suyos = mesesDelTrabajo(meses, primerMes ?? '', d.plazos)
  return {
    calendario, error: q.isError ? (q.error as Error) : null, meses, primerMes, suyos, elegir,
    vale: !q.isError && suyos.meses.length === d.plazos && !suyos.mal,
    reaprobar: d.medio === 'domiciliacion' ? suyos.meses.filter((m) => calendario?.aprobados.includes(m.mes)) : [],
    yaNoVale: () => {
      if (!calendario || q.isError) return 'no se ha podido leer en qué meses se puede cobrar. Vuelve a abrir la ficha.'
      const x = mesesDelTrabajo(mesesElegibles(hoyEnMadrid(), calendario, d.medio), primerMes ?? '', d.plazos)
      if (x.meses.length === d.plazos && !x.mal) return null
      return `en ${mesLargo(x.mal?.mes ?? primerMes ?? hoy.slice(0, 7))} ya no puede entrar${x.mal ? ` (${x.mal.porque})` : ''}. Elige otro mes.`
    },
  }
}
