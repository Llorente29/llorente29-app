// src/modules/conta/ventas/SemaforoAjuste.tsx
//
// RS3 (Julio, 19/12) · Ajustes › Pagos y TPV › «Semáforo antes de suspender». Apagado de serie; solo un administrador.
import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton } from '@/modules/conta/diseno'
import { cambiarSemaforo, leerSemaforoEncendido } from '@/modules/conta/services/cobrosService'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function SemaforoAjuste({ empresa, quien }: { empresa: string; quien: string | null }) {
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(() => leerSemaforoEncendido(empresa), `${empresa}:${vuelta}:semaforo`)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const encendido = !!datos.datos
  const cambiar = async () => {
    setOcupado(true); setAviso(null)
    try {
      setAviso({ ok: true, texto: await cambiarSemaforo(empresa, !encendido, quien) }); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }
  return (
    <div className="fp-bloque-cabeza" role="group" aria-label="Semáforo antes de suspender" data-prueba="semaforo-suspension">
      <div>
        <b>Semáforo antes de suspender</b>
        <p className="fp-apoyo">{encendido
          ? 'Encendido: antes de suspender se revisa lo que puede estar en camino y, en Recibos y cobros, salen los devueltos que nadie ha cogido.'
          : 'Apagado: la suspensión sale tras los avisos, sin revisar nada más.'}</p>
        <p className="fp-apoyo">Mira transferencias suyas o sin casar, pagos a medias en el enlace, cargos vueltos a pasar, promesas, quejas y que los avisos hayan salido. Con algo en rojo, hay que escribir el motivo.</p>
        {aviso && <p className="fp-apoyo" role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
        {datos.error && <p className="fp-apoyo" role="alert">No se ha podido leer: {datos.error}</p>}
      </div>
      <Boton variante={encendido ? 'secundario' : 'principal'} onClick={() => void cambiar()} disabled={ocupado || (datos.datos === null && !datos.error)}>{encendido ? 'Apagar' : 'Encender'}</Boton>
    </div>
  )
}
