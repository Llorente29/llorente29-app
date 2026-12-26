// src/modules/conta/menu/ColorPage.tsx
//
// Sumied (Julio, 26/12: «el selector de colores, ese necesito que se quede, en Ajustes, hasta que se decida») · Ajustes ›
// Color del programa: las gamas y cualquier color libre. Se ve en todo el programa al pulsar y queda guardado para la persona.

import { GAMAS, gamaLibre, type Gama } from '@/modules/conta/cinta360/colores'
import { cambiarColor, useGama } from './preferencias'
import './color.css'

export function ColorPage() {
  const gama = useGama()
  const actual = gama ?? GAMAS[0]
  const libre = !GAMAS.some((g) => g.id === actual.id)
  const elegir = (g: Gama | null) => { if (g) cambiarColor(g) }
  return (
    <div className="m-color">
      <h1>Color del programa</h1>
      <p>Pulsa un color y lo ves en todo el programa. Se guarda para ti, también en tus otros ordenadores; a los demás no les cambia nada.</p>
      <div className="m-color-gamas" role="group" aria-label="Colores">
        {GAMAS.map((g) => (
          <button key={g.id} type="button" aria-pressed={g.id === actual.id} onClick={() => elegir(g)}>
            <i style={{ background: g.marca }} aria-hidden="true" />{g.nombre}
          </button>
        ))}
        <label data-elegido={libre || undefined}>
          <input type="color" value={actual.marca.toLowerCase()} onChange={(e) => elegir(gamaLibre(e.currentTarget.value))} />Otro color
        </label>
      </div>
      <p role="status">Llevas puesto: <b>{actual.nombre}</b>.</p>
    </div>
  )
}
