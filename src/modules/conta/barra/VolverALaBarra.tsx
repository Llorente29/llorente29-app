// src/modules/conta/barra/VolverALaBarra.tsx
//
// Paso 2 de Sumied · Con `?piel=siempre` (comparar), el botón flotante para volver a ver la pantalla con la barra clara.

import { Link } from 'react-router-dom'

export function VolverALaBarra() {
  return (
    <Link to="?" data-prueba="volver-a-la-barra"
      style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 50, padding: '10px 16px', borderRadius: 6, background: '#17191F',
        color: '#FFFFFF', fontSize: 13, fontWeight: 600, textDecoration: 'none', boxShadow: '0 6px 18px rgba(23,25,31,.25)' }}>
      Ver esta pantalla con el diseño nuevo
    </Link>
  )
}
