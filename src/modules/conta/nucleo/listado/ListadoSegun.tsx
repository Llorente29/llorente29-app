// src/modules/conta/nucleo/listado/ListadoSegun.tsx
//
// Q06 · Qué listado sale: en el ordenador, la ventana de listado; en el móvil, su pantalla.
//
//   · libros/:area/:accion → el mayor, sumas y saldos y los dos libros de IVA;
//     las demás acciones (balance, retenciones, acumulados…), las de hoy.
//   · libros/diario/resumido → el diario.
//   · plan/:codigo (lo que abre F5) → el mayor de esa cuenta.
//   · E4 · libros/balances/balance?ver=listado y libros/balances/pyg?ver=listado → el balance y la PyG con comparativas;
//     libros/diario/diario-detallado → el diario detallado; libros/registro/libro-iva → el libro de I.V.A.
//   · E4c · libros/mayor/acumulados, libros/registro/retenciones y libros/registro/suplidos → sus listados con la ventana
//     de ERP10 (en el móvil, las suyas).

import type { ReactNode } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { ListadoNucleo } from './ListadoNucleo'
import { queDelListado, type QueListado } from './rutas'
import { NucleoEnCinta } from '@/modules/conta/cinta360/NucleoEnCinta'
import { useNucleoEnCinta } from '@/modules/conta/cinta360/interruptor'

export default function ListadoSegun({ hoy, que }: { hoy: ReactNode; que?: QueListado }) {
  const params = useParams()
  const [busca] = useSearchParams()
  const enCinta = useNucleoEnCinta()
  const elQue = que ?? queDelListado(params.accion, busca.get('ver'))
  if (!elQue) return <>{hoy}</>
  // 21/12 · Con la cinta, el listado del núcleo dentro de NucleoEnCinta (como #1463 y #1476).
  return enCinta ? <NucleoEnCinta><ListadoNucleo que={elQue} cuentaDada={params.codigo ?? null} /></NucleoEnCinta> : <>{hoy}</>
}
