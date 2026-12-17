// src/modules/conta/ventas/AvisosSolos.tsx
//
// FP2h (Julio, 14/12) · Ajustes › Pagos y TPV › «Los avisos de impagado»: el interruptor «Mandar solos los siguientes
// avisos». Encendido, cada mañana a las 9:00 salen solos el 2.º y los siguientes avisos de los recobros que ya empezó una
// persona. El primero y la suspensión, siempre una persona. No sale si el cliente ha pagado (banco, enlace o GoCardless),
// si alguien ha puesto «dice que ha pagado» o «pausa», o si ya no debe. Apagado de serie; solo un administrador.
// Debajo, lo que hizo la última pasada (regla 8): cuántos salieron y por qué no salió cada uno de los demás.

import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton } from '@/modules/conta/diseno'
import { diaYHora } from '@/lib/fechas'
import { cambiarAvisosSolos, cambiarPrimerAvisoSolo, leerAvisosSolos } from '@/modules/conta/services/cobrosService'

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function AvisosSolos({ empresa, quien, envioEncendido }: { empresa: string; quien: string | null; envioEncendido: boolean }) {
  const [vuelta, setVuelta] = useState(0)
  const datos = useLeer(() => leerAvisosSolos(empresa), `${empresa}:${vuelta}:avisos-solos`)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const encendido = !!datos.datos?.encendido
  const u = datos.datos?.ultima ?? null
  const cambiar = async () => {
    setOcupado(true); setAviso(null)
    try {
      setAviso({ ok: true, texto: await cambiarAvisosSolos(empresa, !encendido, quien) }); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }
  const primerDesde = datos.datos?.primerAvisoDesde ?? null
  const cambiarPrimero = async () => {
    setOcupado(true); setAviso(null)
    try {
      setAviso({ ok: true, texto: await cambiarPrimerAvisoSolo(empresa, !primerDesde) }); setVuelta((v) => v + 1)
    } catch (e) { setAviso({ ok: false, texto: `No se ha cambiado: ${msg(e)}` }) }
    finally { setOcupado(false) }
  }
  const sinEnviar = (u?.detalle ?? []).filter((l) => !l.enviado)

  return (
    <div className="fp-bloque-cabeza" role="group" aria-label="Mandar solos los siguientes avisos" data-prueba="avisos-solos">
      <div>
        <b>Mandar solos los siguientes avisos</b>
        <p className="fp-apoyo">{encendido
          ? `Encendido: cada mañana a las 9:00 salen solos el 2.º y los siguientes avisos. ${primerDesde ? `El primero también sale solo (de los devueltos desde el ${primerDesde.split('-').reverse().join('/')}); la suspensión la confirma siempre una persona.` : 'El primero y la suspensión los manda siempre una persona.'} No sale ninguno si el cliente ha pagado (banco, enlace o GoCardless), si alguien ha puesto «Dice que ha pagado» o «Pausar», o si ya no debe.`
          : 'Apagado: todos los avisos salen a mano desde «Hoy toca» en Recibos y cobros.'}
          {encendido && !envioEncendido ? ' Ojo: «Enviar los avisos a clientes» está apagado, así que no saldrá ninguno.' : ''}</p>
        {encendido && (
          <p className="fp-apoyo" data-prueba="avisos-solos-ultima">
            {u
              ? `Última pasada, ${diaYHora(u.at)}: ${u.enviados === 1 ? '1 aviso enviado' : `${u.enviados} avisos enviados`}${u.sinEnviar ? `, ${u.sinEnviar} sin enviar` : ''}.`
              : 'Aún no ha pasado ninguna mañana.'}
          </p>
        )}
        {encendido && sinEnviar.length > 0 && (
          <ul className="fp-apoyo" data-prueba="avisos-solos-sin-enviar">
            {sinEnviar.map((l) => <li key={l.recibo}>{l.cliente} (aviso {l.n}): {l.texto.replace(/^No ha salido: /, '')}</li>)}
          </ul>
        )}
        {encendido && (
          <p className="fp-apoyo" data-prueba="primer-aviso-solo">
            {primerDesde ? 'Primer aviso automático: encendido. ' : 'Primer aviso automático: apagado. '}
            <button type="button" onClick={() => void cambiarPrimero()} disabled={ocupado}>{primerDesde ? 'Apagar el primer aviso solo' : 'Encender el primer aviso solo (devueltos desde hoy)'}</button>
          </p>
        )}
        {aviso && <p className="fp-apoyo" role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
        {datos.error && <p className="fp-apoyo" role="alert">No se ha podido leer: {datos.error}</p>}
      </div>
      <Boton variante={encendido ? 'secundario' : 'principal'} onClick={() => void cambiar()} disabled={ocupado || (!datos.datos && !datos.error)}>{encendido ? 'Apagar' : 'Encender'}</Boton>
    </div>
  )
}
