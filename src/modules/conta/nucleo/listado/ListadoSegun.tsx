// src/modules/conta/nucleo/listado/ListadoSegun.tsx
//
// Q06 · Qué listado sale: dentro de una pestaña del núcleo (el interruptor
// conta_nucleo encendido y en el ordenador: lo decide el marco, MarcoSegun), la
// ventana de listado nueva; fuera, la pantalla de hoy, sin un cambio (como
// RecibidaSegun de la K04). Así, con el interruptor apagado, todo sigue igual.
//
//   · libros/:area/:accion → el mayor, sumas y saldos y los dos libros de IVA;
//     las demás acciones (balance, retenciones, acumulados…), las de hoy.
//   · libros/diario/resumido → el diario.
//   · plan/:codigo (lo que abre F5) → el mayor de esa cuenta.
//   · E4 · libros/balances/balance?ver=listado y libros/balances/pyg?ver=listado → el balance y la PyG con comparativas;
//     libros/diario/diario-detallado → el diario detallado; libros/registro/libro-iva → el libro de I.V.A.
//   · E4c · libros/mayor/acumulados, libros/registro/retenciones y libros/registro/suplidos → sus listados con la ventana
//     de ERP10 (fuera del núcleo, las pantallas de siempre).

import type { ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { usePestana } from '@/modules/conta/diseno/plantillas'
import { ListadoNucleo } from './ListadoNucleo'
import { queDelListado, type QueListado } from './rutas'
import { NucleoEnBarra } from '@/modules/conta/barra/NucleoEnBarra'
import { useNucleoEnBarra } from '@/modules/conta/barra/interruptor'

export default function ListadoSegun({ hoy, que }: { hoy: ReactNode; que?: QueListado }) {
  const enPestana = usePestana() !== null
  const params = useParams()
  const [busca] = useSearchParams()
  const barra = useNucleoEnBarra()
  const elQue = que ?? queDelListado(params.accion, busca.get('ver'))
  if (!elQue) return <>{hoy}</>
  if (enPestana) return <ListadoNucleo que={elQue} cuentaDada={params.codigo ?? null} />
  // 21/12 · Con la cinta verde (o la barra clara), el listado del núcleo dentro de NucleoEnBarra (como #1463 y #1476).
  return barra ? <NucleoEnBarra><ListadoNucleo que={elQue} cuentaDada={params.codigo ?? null} /></NucleoEnBarra> : <>{hoy}</>
}
