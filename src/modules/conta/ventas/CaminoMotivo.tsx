// src/modules/conta/ventas/CaminoMotivo.tsx
//
// RS1 (Julio, 19/12) · Ajustes › Pagos y TPV › «Según el motivo de la devolución». Encendido, el recobro mira por qué devolvió el
// banco: si el cliente lo reclamó, el primer aviso no sale solo y se marca «riesgo de baja» (llama una persona); si su cuenta ya no
// vale, no se vuelve a pasar el cargo y el aviso 1 pide la cuenta nueva; si fue un despiste, el aviso 1 sale amable. Apagado de
// serie; solo un administrador. Lo que ya funciona (avisos cada 3 días, suspensión, promesa, recargo) no cambia.

import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton } from '@/modules/conta/diseno'
import { cambiarCaminoMotivo, leerCaminoMotivo } from '@/modules/conta/services/cobrosService'
import { FRASE_DE_CAMINO } from '../../../../supabase/functions/_shared/cobros/camino.ts'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function CaminoMotivo({ empresa, quien }: { empresa: string; quien: string | null }) {
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(() => leerCaminoMotivo(empresa), `${empresa}:${vuelta}:camino-motivo`)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const encendido = !!datos.datos
  const cambiar = async () => {
    setOcupado(true); setAviso(null)
    try {
      setAviso({ ok: true, texto: await cambiarCaminoMotivo(empresa, !encendido, quien) }); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }
  return (
    <div className="fp-bloque-cabeza" role="group" aria-label="Según el motivo de la devolución" data-prueba="camino-motivo">
      <div>
        <b>Según el motivo de la devolución</b>
        <p className="fp-apoyo">{encendido
          ? 'Encendido: el recobro mira por qué devolvió el banco y, en la cobranza de Nexo, sale la «Llamada guiada» con su guion.'
          : 'Apagado: todos los devueltos siguen el mismo camino.'}</p>
        <ul className="fp-apoyo">
          <li>{FRASE_DE_CAMINO.despiste}</li>
          <li>{FRASE_DE_CAMINO.cuenta}</li>
          <li>{FRASE_DE_CAMINO.reclamado}</li>
        </ul>
        {aviso && <p className="fp-apoyo" role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
        {datos.error && <p className="fp-apoyo" role="alert">No se ha podido leer: {datos.error}</p>}
      </div>
      <Boton variante={encendido ? 'secundario' : 'principal'} onClick={() => void cambiar()} disabled={ocupado || (datos.datos === null && !datos.error)}>{encendido ? 'Apagar' : 'Encender'}</Boton>
    </div>
  )
}
