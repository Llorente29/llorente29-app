// src/modules/conta/cinta360/SegunCinta.tsx
//
// Paso 2 de Sumied · El que elige: con `sumied_cinta` encendido en la cuenta y en el ordenador, la pantalla con la piel de
// la cinta; si no (o mientras no se sabe), la de hoy, tal cual. Solo lo usa el Inicio por ahora (module.tsx).
//
// Para comparar (Julio, 20/12: «¿podré ver los dos modelos?»): con la cinta encendida, `?piel=siempre` enseña el Inicio
// de siempre con un botón flotante para volver a la cinta; la cinta tiene «Ver el Inicio de siempre». Sin el
// interruptor, el parámetro no hace nada.

import type { ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useIsMobile } from '@/shell/useIsMobile'
import { conCinta, cualPiel, PARAMETRO_PIEL, useCintaEncendida } from './interruptor'

export function SegunCinta({ hoy, cinta }: { hoy: ReactNode; cinta: ReactNode }) {
  const encendido = useCintaEncendida()
  const movil = useIsMobile()
  const [params] = useSearchParams()
  const piel = cualPiel({ puede: conCinta({ encendido, movil }), pedida: params.get(PARAMETRO_PIEL) })
  if (piel === 'cinta') return <>{cinta}</>
  if (piel === 'hoy') return <>{hoy}</>
  return (
    <>
      {hoy}
      <Link to="?" data-prueba="volver-a-la-cinta"
        style={{ position: 'fixed', right: 20, bottom: 20, zIndex: 50, padding: '10px 16px', borderRadius: 999, background: '#0B3D2E',
          color: '#FFFFFF', fontSize: 13, fontWeight: 600, textDecoration: 'none', boxShadow: '0 6px 18px rgba(14,42,34,.25)' }}>
        Ver el Inicio nuevo (la cinta)
      </Link>
    </>
  )
}
