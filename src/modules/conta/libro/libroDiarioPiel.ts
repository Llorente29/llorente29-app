// src/modules/conta/libro/libroDiarioPiel.ts
//
// D2c · Lo que dice la cabecera del libro diario con la piel nueva (la lista como las de la v0): el ejercicio, cómo va
// el mes y lo que hay para revisar, en una línea. Son las mismas cifras de siempre (lib/diario, cifras), que sin la piel
// van en la franja «El mes, en una línea». Lo prueba tests/unit/modules/conta/d2c.

import { euros } from '@/modules/conta/lib/formato'

const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

export function subtituloDelLibro(x: {
  ejercicio: string; mes: string; asientosMes: number; estadoMes: string; apoyoMes: string; sinValidar: string; resultado: number | null; revisar: number
}): string {
  const partes = [
    `Ejercicio ${x.ejercicio}`,
    `${capital(x.mes)}: ${x.asientosMes === 1 ? '1 asiento' : `${x.asientosMes.toLocaleString('es-ES')} asientos`}, ${x.estadoMes.toLowerCase()}${x.apoyoMes ? ` (${x.apoyoMes})` : ''}${x.sinValidar ? `, con ${x.sinValidar}` : ''}`,
    ...(x.resultado === null ? [] : [`resultado ${x.resultado >= 0 ? '+' : ''}${euros(x.resultado)}`]),
    ...(x.revisar ? [`${x.revisar} para revisar`] : []),
  ]
  return partes.join(' · ')
}
