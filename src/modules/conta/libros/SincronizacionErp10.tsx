// src/modules/conta/libros/SincronizacionErp10.tsx
//
// SYN5 (19/12) · El INTERRUPTOR de la salida sola a ERP10, por empresa y por sentido, en «Salida a ERP10» de un autónomo.
//   · Sumied → ERP10: «las emitidas salen solas» (conta_erp10_salida_empresa.libro_sola, apagado de serie) y, ESP7 (22/12), «los gastos
//     suben solos» (recibidas_solas): las recibidas guardadas en los libros. Los otros y los bienes salen con su botón (aún no hay
//     cola propia: no hay interruptor que no haga nada).
//   · ERP10 → Sumied: entra solo si está encendido en Ajustes › Salida a ERP10 (TLA1); si no, con «Traer de ERP10». Aquí se dice.
// Solo un administrador lo cambia (lo comprueba la base). Cada cambio sale con su frase (regla 8): «Encendida: las emitidas nuevas salen
// solas cada minuto», o por qué no. Con lo que ha hecho: vínculos con ERP10, sin número, cola y paradas (con su aviso).

import { useState } from 'react'
import { useLeer } from '@/modules/conta/libros/contexto'
import { fraseDeEntrada } from '@/modules/conta/erp10/traidaLibros'
import { leerTraidaLibros } from '@/modules/conta/services/traidaLibrosService'
import { leerInterruptorSincro, ponerLibroSola, ponerRecibidasSolas } from '@/modules/conta/services/libroIngresosService'

export function SincronizacionErp10({ accountId, companyId }: { accountId: string; companyId: string }) {
  const [vuelta, setVuelta] = useState(0)
  const r = useLeer(() => leerInterruptorSincro(accountId, companyId), `${companyId}:sincro:${vuelta}`)
  const entrada = useLeer(() => leerTraidaLibros(companyId), `${companyId}:entrada`)
  const [haciendo, setHaciendo] = useState(false)
  const [hecho, setHecho] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const d = r.datos

  async function cambiar(encender: boolean) {
    setHaciendo(true); setHecho(null); setFallo(null)
    try {
      const ahora = await ponerLibroSola(companyId, encender)
      setHecho(ahora ? 'Encendida: las emitidas nuevas de esta empresa salen solas a ERP10, una cola que mira cada minuto. Lo ya mandado no se repite.' : 'Apagada: las emitidas vuelven a salir solo con el botón «Mandar a ERP10».')
    } catch (err) {
      setFallo(`No se ha cambiado: ${err instanceof Error ? err.message : 'la base no ha contestado'}`)
    } finally {
      setHaciendo(false); setVuelta((v) => v + 1)
    }
  }

  async function cambiarGastos(encender: boolean, mirado = false) {
    setHaciendo(true); setHecho(null); setFallo(null)
    try {
      const ahora = await ponerRecibidasSolas(companyId, encender)
      setHecho(ahora && mirado ? 'Apuntado: los demás gastos siguen subiendo solos en unos cinco minutos.' : ahora ? 'Encendido: los gastos que guardes en los libros suben solos a ERP10 a los diez minutos, con su PDF. Lo que ya está allí no se repite.' : 'Apagado: los gastos vuelven a salir solo con el botón «Mandar las recibidas».')
    } catch (err) {
      setFallo(`No se ha cambiado: ${err instanceof Error ? err.message : 'la base no ha contestado'}`)
    } finally {
      setHaciendo(false); setVuelta((v) => v + 1)
    }
  }

  if (r.error) return <p className="cxe-aviso-linea" role="status" data-prueba="sincro-error">No se ha podido leer cómo está la sincronización con ERP10: {r.error}</p>
  if (!d) return null
  const puede = d.encendida && !!d.codigo
  return (
    <div data-prueba="sincronizacion-erp10">
      <p className={`cxe-nuevo${d.libroSola ? ' cxe-nuevo-bien' : ''}`} role="status" style={{ margin: 0 }}>
        <span className="cxe-nuevo-texto">
          <strong>Sincronización con ERP10.</strong>{' '}
          Sumied → ERP10: las emitidas {d.libroSola ? <strong>salen solas</strong> : 'salen con el botón'}; los gastos (recibidas) {d.recibidasSolas ? <strong>suben solos</strong> : 'salen con su botón'}; los otros y los bienes, con su botón.{' '}
          ERP10 → Sumied: {entrada.datos ? fraseDeEntrada(entrada.datos) : entrada.error ? 'no se ha podido leer cómo está.' : '…'}{' '}
          {d.vinculados} documento{d.vinculados === 1 ? '' : 's'} unido{d.vinculados === 1 ? '' : 's'} con ERP10{d.sinNumero ? `, ${d.sinNumero} sin su número aún` : ''}.
          {d.paradas > 0 && <> <strong>{d.paradas} parada{d.paradas === 1 ? '' : 's'} en la cola</strong> (se reintentó 3 veces): mira cuáles en «Facturas» y vuelve a mandarlas con el botón.</>}
          {d.gastosParados.length > 0 && <> <strong>{d.gastosParados.length} gasto{d.gastosParados.length === 1 ? '' : 's'} sin entrar bien en ERP10</strong>: {d.gastosParados.slice(0, 3).map((x) => `${x.numero} (${x.porque})`).join(' · ')}{d.gastosParados.length > 3 ? ` y ${d.gastosParados.length - 3} más` : ''}.</>}
          {d.gastosFrenados && ' ERP10 ha guardado mal uno: no sube ninguno más hasta que lo corrijas allí y pulses «Ya está mirado».'}
          {!puede && ' Para encenderla, primero enciende la salida a ERP10 y pon el código de empresa en Ajustes.'}
        </span>
        <button type="button" className="cxe-sec" disabled={haciendo || (!d.libroSola && !puede)} data-prueba="interruptor-libro-sola" aria-pressed={d.libroSola} onClick={() => { void cambiar(!d.libroSola) }}>
          {d.libroSola ? 'Apagar la salida sola' : 'Encender la salida sola'}
        </button>
        {d.recibidasSolas && d.gastosFrenados && (
          <button type="button" className="cxe-sec" disabled={haciendo} data-prueba="gastos-solos-seguir" onClick={() => { void cambiarGastos(true, true) }}>Ya está mirado</button>
        )}
        {d.recibidasSolas !== null && (
          <button type="button" className="cxe-sec" disabled={haciendo || (!d.recibidasSolas && !puede)} data-prueba="interruptor-recibidas-solas" aria-pressed={d.recibidasSolas} onClick={() => { void cambiarGastos(!d.recibidasSolas) }}>
            {d.recibidasSolas ? 'Apagar los gastos solos' : 'Encender los gastos solos'}
          </button>
        )}
      </p>
      {hecho && <p className="cxe-aviso-linea cxe-linea-bien" role="status" data-prueba="sincro-hecho">{hecho}</p>}
      {fallo && <p className="cxe-estado cxe-mal" role="alert" data-prueba="sincro-fallo">{fallo}</p>}
    </div>
  )
}
