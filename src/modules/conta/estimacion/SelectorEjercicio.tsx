// El ejercicio que se mira en las pantallas de estimación: el de hoy y los tres anteriores. En enero todavía se trabaja
// el 4T del año que acaba (130, banco, facturas), así que el año anterior tiene que poder elegirse.

export function SelectorEjercicio({ anio, anioDeHoy, alCambiar }: { anio: number; anioDeHoy: number; alCambiar: (anio: number) => void }) {
  const anios = [0, 1, 2, 3].map((n) => anioDeHoy - n)
  return (
    <select className="au-control" aria-label="Ejercicio" value={anio} onChange={(x) => alCambiar(Number(x.target.value))}>
      {(anios.includes(anio) ? anios : [anio, ...anios]).map((a) => <option key={a} value={a}>Ejercicio {a}</option>)}
    </select>
  )
}
