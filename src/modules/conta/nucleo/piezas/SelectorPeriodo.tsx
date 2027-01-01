// src/modules/conta/nucleo/piezas/SelectorPeriodo.tsx
//
// La casilla «Periodo» que se elige: los ejercicios de la empresa; el cerrado se ve y no se elige. Va dentro de la casilla
// de cada pantalla.

import { fechaDelPeriodo, periodoDe, type Periodo } from './periodo'

export function SelectorPeriodo({ id, fecha, ejercicios, hoy, poner, className }: {
  id: string; fecha: string; ejercicios: readonly Periodo[]; hoy: string; poner: (fecha: string) => void; className?: string
}) {
  const actual = periodoDe(ejercicios, fecha)
  return (
    <select id={id} className={className} aria-label="Periodo" data-prueba="periodo" value={actual?.id ?? ''}
      title="El ejercicio: al cambiarlo, la fecha pasa a ese año"
      onChange={(x) => { const e = ejercicios.find((y) => y.id === x.target.value); if (e) poner(fechaDelPeriodo(e, hoy)) }}>
      {!actual && <option value="">{fecha.slice(0, 4)}</option>}
      {ejercicios.map((e) => <option key={e.id} value={e.id} disabled={!e.abierto && e.id !== actual?.id}>{e.abierto ? e.code : `${e.code} (cerrado)`}</option>)}
    </select>
  )
}
