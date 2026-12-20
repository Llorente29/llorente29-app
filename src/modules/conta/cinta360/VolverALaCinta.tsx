// src/modules/conta/cinta360/VolverALaCinta.tsx
//
// Paso 2 de Sumied · Con `?piel=siempre` (comparar), el botón flotante para volver a ver la pantalla en la cinta.

import { Link } from 'react-router-dom'

export function VolverALaCinta() {
  return (
    <Link to="?" data-prueba="volver-a-la-cinta"
      style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 50, padding: '10px 16px', borderRadius: 999, background: '#0B3D2E',
        color: '#FFFFFF', fontSize: 13, fontWeight: 600, textDecoration: 'none', boxShadow: '0 6px 18px rgba(14,42,34,.25)' }}>
      Ver esta pantalla en la cinta nueva
    </Link>
  )
}
