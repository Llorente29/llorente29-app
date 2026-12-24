// src/modules/conta/renta/pantalla/RentaPage.tsx
//
// Renta · P1 · «Ejemplos inventados» (`/conta/renta/ejemplos`; desde REN3, `/conta/renta` es la mesa de rentas), con la lista de los seis ejemplos y,
// con `?ejemplo=E1`, la ficha de uno. SOLO LECTURA: ni lee la base ni escribe en ella; el motor calcula aquí, en el navegador.
// La ruta abre igual con el interruptor apagado (renta/menu.ts): el interruptor solo decide si sale en el menú.
import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MarcoRenta } from './MarcoRenta'
import { ListaEjemplos } from './ListaEjemplos'
import { FichaEjemplo } from './FichaEjemplo'
import { EJEMPLOS } from './ejemplos'

export default function RentaPage() {
  const [params, setParams] = useSearchParams()
  const id = params.get('ejemplo')
  const ejemplo = id ? EJEMPLOS.find((e) => e.id === id) ?? null : null
  const volver = () => setParams((p) => new URLSearchParams([...p].filter(([k]) => k !== 'ejemplo')))
  useEffect(() => {
    if (!id) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') volver() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])
  return (
    <MarcoRenta>
      {id
        ? <FichaEjemplo ejemplo={ejemplo} alVolver={volver} />
        : <ListaEjemplos alAbrir={(e) => setParams((p) => { const n = new URLSearchParams(p); n.set('ejemplo', e); return n })} />}
    </MarcoRenta>
  )
}
