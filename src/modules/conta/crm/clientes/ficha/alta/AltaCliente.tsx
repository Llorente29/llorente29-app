// src/modules/conta/crm/clientes/ficha/alta/AltaCliente.tsx
//
// El alta de un cliente ganado: qué se ha hecho solo, qué falta y quién lo tiene. En Actividad mientras quede algo; en «Datos y contrato»,
// siempre, porque la identificación se guarda. La revisión, en Revisar.tsx. No manda nada: el enlace lo copia una persona.
import { lazy, Suspense, useState } from 'react'
import { Check, CircleDashed, Clock, X } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, Tarjeta, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { useRefrescarCobro } from '@/modules/conta/crm/clientes/ficha/cobrar/datosCobrar'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { enlaceNuevo, ponerCuota, useAltas } from './api'
import { enlaceDe, mensajeDe, pasosDe, pendiente, resumenDe, type Alta, type Marca } from './modelo'
import './alta.css'

const Revisar = lazy(() => import('./Revisar'))
const ICONO = { hecho: Check, ahora: CircleDashed, espera: Clock, no: X } as const
const DICE: Record<Marca, string> = { hecho: 'Hecho', ahora: 'Pendiente', espera: 'En espera', no: 'No sigue' }

function ElEnlace({ a, alCambiar }: { a: Alta; alCambiar: () => Promise<void> }) {
  const avisar = useAviso()
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const caducado = new Date(a.caduca_at) <= new Date(), url = enlaceDe(window.location.origin, a.token!)
  const copiar = async (texto: string, dice: string) => {
    setFallo(null)
    try { await navigator.clipboard.writeText(texto); avisar(dice) } catch { setFallo(`No se ha podido copiar. El enlace es ${url}`) }
  }
  const nuevo = async () => {
    setOcupado(true); setFallo(null)
    try { await enlaceNuevo(a.id); await alCambiar(); avisar('Enlace nuevo hecho. El de antes ya no vale.') } catch (e) { setFallo((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <div className="alta-botones">
      {caducado ? <span>Su enlace ha caducado.</span> : <>
        <button type="button" className="eq-boton eq-boton-accion" onClick={() => void copiar(mensajeDe(a, url), 'Mensaje copiado, con su enlace. Pégalo en un correo o en WhatsApp.')}>Copiar el mensaje</button>
        <button type="button" className="eq-boton" onClick={() => void copiar(url, 'Enlace copiado.')}>Solo el enlace</button>
        <a className="cl-enlace" href={url} target="_blank" rel="noreferrer">Rellenarlo aquí con el cliente</a>
      </>}
      <button type="button" className={caducado ? 'eq-boton eq-boton-accion' : 'cl-enlace'} disabled={ocupado} onClick={() => void nuevo()}>{ocupado ? 'Un momento…' : 'Hacer otro enlace'}</button>
      {fallo && <p className="eq-error" role="alert">{fallo}</p>}
    </div>
  )
}

function Una({ a, ctx }: { a: Alta; ctx: ContextoFicha }) {
  const avisar = useAviso()
  const refrescar = useRefrescarCobro(ctx.cuenta)
  const [revisando, setRevisando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const pasos = pasosDe(a), r = resumenDe(a), sigue = a.estado === 'esperando' || a.estado === 'enviado', hayQueVer = a.puedo && (!!a.datos || a.estado === 'rechazado')
  const alCambiar = async (frase?: string) => { if (frase) { avisar(frase); setRevisando(false) } await refrescar(); await ctx.recargar() }
  const cuota = async (aMano = false) => {
    setOcupado(true); setFallo(null)
    try { const x = await ponerCuota(a.id, aMano); await alCambiar(x.frase) } catch (e) { setFallo((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <Tarjeta titulo={a.cliente_nuevo ? 'Alta del cliente' : 'Presupuesto aceptado'} sub={a.empresa} derecha={<Chip tono={r.tono}>{r.texto}</Chip>}>
      <ol className="alta-pasos">
        {pasos.map((p) => {
          const I = ICONO[p.marca]
          return (
            <li key={p.id} data-marca={p.marca}>
              <span className="alta-marca"><I size={14} aria-label={DICE[p.marca]} /></span>
              <div>
                <b>{p.titulo}</b><p>{p.dice}</p>
                {p.id === 'identifica' && a.estado === 'esperando' && a.puedo && <ElEnlace a={a} alCambiar={alCambiar} />}
                {p.id === 'identifica' && a.estado === 'enviado' && !a.puedo && <p>La revisa un administrador o un encargado.</p>}
                {p.id === 'cuota' && p.marca === 'ahora' && a.puedo && (
                  <div className="alta-botones">
                    {!a.cuota_at && <button type="button" className="eq-boton" disabled={ocupado} onClick={() => void cuota()}>{ocupado ? 'Un momento…' : 'Volver a probar'}</button>}
                    <button type="button" className="eq-boton" disabled={ocupado} onClick={() => void cuota(true)}>Ya la he puesto a mano</button>
                  </div>
                )}
                {p.id === 'cuota' && fallo && <p className="eq-error" role="alert">{fallo}</p>}
              </div>
              {p.id === 'identifica' && hayQueVer && (
                <button type="button" className={`eq-boton${a.estado === 'enviado' && !revisando ? ' eq-boton-accion' : ''}`} aria-expanded={revisando} onClick={() => setRevisando(!revisando)}>{revisando ? 'Cerrar' : a.estado === 'enviado' ? 'Revisar' : 'Ver'}</button>
              )}
            </li>
          )
        })}
      </ol>
      {revisando && hayQueVer && <Suspense fallback={<Esqueleto filas={5} etiqueta="Abriendo su identificación…" />}><Revisar a={a} decide={sigue} hoy={ctx.ahora} alCambiar={alCambiar} /></Suspense>}
    </Tarjeta>
  )
}

export default function AltaCliente({ ctx, siempre = false }: { ctx: ContextoFicha; siempre?: boolean }) {
  const q = useAltas(ctx.cuenta, ctx.partyId)
  if (q.isError) return siempre ? <p className="eq-error" role="alert">No se ha podido leer su alta: {(q.error as Error).message}</p> : null
  const altas = (q.data ?? []).filter((a) => siempre || pendiente(a))
  return altas.length ? <div className="alta">{altas.map((a) => <Una key={a.id} a={a} ctx={ctx} />)}</div> : null
}
