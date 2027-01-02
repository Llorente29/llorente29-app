// src/modules/conta/nucleo/listado/ElegirEjercicio.tsx
//
// SAL4 · El año, al lado de las fechas del listado (Julio, 2/01: «no deja cambiar el año»). Lo elegido va en la dirección
// (?ejercicio=). Lo usan el mayor nuevo y los listados del núcleo.

export function ElegirEjercicio({ ejercicios, elegido, alElegir }: { ejercicios: readonly { id: string; code: string }[]; elegido: string; alElegir: (code: string) => void }) {
  return (
    <select aria-label="Ejercicio" value={elegido} onChange={(e) => alElegir(e.target.value)}>
      {ejercicios.map((e) => <option key={e.id} value={e.code}>{e.code}</option>)}
    </select>
  )
}
