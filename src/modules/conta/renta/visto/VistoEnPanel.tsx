// src/modules/conta/renta/visto/VistoEnPanel.tsx
//
// REN16 · En el panel de una renta: enseñarle al cliente el resultado y el precio en su enlace, y lo que contesta. Sumied no le manda nada: el mensaje se
// copia y lo envía una persona. Lo que aprueba es lo que ve: si cambia algo, se le enseña otra vez.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Copy, Eye } from 'lucide-react'
import type { Hacer } from '@/modules/conta/crm/embudos/PanelEmbudo'
import * as mesa from '@/modules/conta/renta/mesa/api'
import { nombreDe, textoResultado, type RentaMesa } from '@/modules/conta/renta/mesa/modelo'
import { urlPapeles } from '@/modules/conta/renta/mesa/papeles'
import { claveRenta } from '@/modules/conta/renta/mesa/useMesa'
import { leerPrecioDe } from '@/modules/conta/renta/tarifas/api'
import { aTexto, conEuro } from '@/modules/conta/renta/tarifas/modelo'
import * as api from './api'
import { estadoVisto, haCambiado, leerResultado, mensajeVisto, saleDe, type Sale, type Visto } from './modelo'

const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso))
const copiar = async (texto: string) => { try { await navigator.clipboard.writeText(texto) } catch { throw new Error('El navegador no ha dejado copiarlo. Ábrelo en «Ver el mensaje» y cópialo a mano.') } }

export default function VistoEnPanel({ cuenta, r, v, ejercicio, pre, ocupado, hacer }: { cuenta: string; r: RentaMesa; v: Visto | null; ejercicio: number; /** El resultado de su pre-renta, para no escribirlo. */ pre: number | null; ocupado: boolean; hacer: Hacer }) {
  const precioQ = useQuery({ queryKey: [...claveRenta(cuenta), 'precio', r.id], queryFn: () => leerPrecioDe(cuenta, ejercicio, r.id) })
  const enlaceQ = useQuery({ queryKey: [...claveRenta(cuenta), 'enlace', r.id], queryFn: () => mesa.leerEnlace(r.id), refetchInterval: 60_000 })
  const [poniendo, setPoniendo] = useState(false)
  const cerrada = r.estado === 'presentada' || r.estado === 'rectificada', precio = precioQ.data?.total_cents ?? null, e = enlaceQ.data?.enlace
  if (cerrada && !v) return null
  const vale = !!e && !e.caducado && !e.bloqueado_at, estado = v && estadoVisto(v), cambio = v && !cerrada && precioQ.data ? haCambiado(v, { modalidad: r.modalidad, precio }) : null
  const texto = vale ? mensajeVisto(urlPapeles(window.location.origin, e.token), ejercicio) : null
  return (
    <section className="mesa-familia mesa-papeles mesa-precio" id="mesa-visto" tabIndex={-1} aria-label="Su visto bueno">
      <h3>Su visto bueno{estado && <span className="tar-num" data-tono={estado === 'duda' ? 'duda' : undefined}>{estado === 'aprobada' ? 'Aprobada' : estado === 'duda' ? 'Tiene una duda' : 'Esperando'}</span>}</h3>
      {!v && !poniendo && <>
        <p>Cuando la tengas hecha, enséñale el resultado y el precio en su enlace para que la apruebe.</p>
        {precioQ.isSuccess && precio === null ? <p className="tar-gris">Antes, ponle el precio arriba.</p>
          : <button type="button" className="tar-boton" disabled={ocupado || precio === null} onClick={() => setPoniendo(true)}><Eye size={14} aria-hidden />Enseñársela</button>}
      </>}
      {precioQ.isError && <p className="tar-error" role="alert">{(precioQ.error as Error).message}</p>}
      {v && !poniendo && <>
        {v.duda && <blockquote className="mesa-duda"><b>{v.aprobado_at ? 'Preguntó' : `Pregunta, el ${dia(v.duda_at!)}`}</b>{v.duda}</blockquote>}
        <p>{estado === 'aprobada' ? `Aprobó el resultado y el precio el ${dia(v.aprobado_at!)}.` : `Se la enseñaste el ${dia(v.puesto_at)}. ${v.visto_at ? `La abrió el ${dia(v.visto_at)}.` : 'Aún no la ha abierto.'}`}</p>
        <dl><div><dt>Resultado</dt><dd>{textoResultado(v.resultado_cents)}</dd></div><div><dt>Precio con IVA</dt><dd>{conEuro(v.precio_cents)}</dd></div><div><dt>Modalidad</dt><dd>{v.modalidad === 'conjunta' ? 'Conjunta' : 'Individual'}</dd></div></dl>
        {v.nota && <p className="tar-gris">Le has escrito: {v.nota}</p>}
        {cambio && <div className="tar-aviso" data-tono="duda" role="status">{cambio}</div>}
        {!cerrada && <>
          {estado !== 'aprobada' && enlaceQ.isSuccess && (texto ? <details><summary>Ver el mensaje</summary><p className="mesa-mensaje">{texto}</p></details> : <p data-tono="falta">Su enlace ya no vale: haz otro arriba, en «Lo que manda el cliente».</p>)}
          <div className="mesa-botones">
            {estado !== 'aprobada' && texto && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await copiar(texto); return `Copiado el mensaje para ${nombreDe(r)}. Pégalo donde le escribas.` })}><Copy size={14} aria-hidden />Copiar el mensaje</button>}
            <button type="button" className="tar-boton" disabled={ocupado || precio === null} onClick={() => setPoniendo(true)}>Cambiar lo que ve</button>
          </div>
          {estado !== 'aprobada' && <button type="button" className="tar-enlace" disabled={ocupado} onClick={() => void hacer(async () => { await api.retirar(r.id); return `${nombreDe(r)} ya no ve el resultado ni el precio en su enlace.` })}>Dejar de enseñársela</button>}
        </>}
      </>}
      {poniendo && precio !== null && <Ensenar r={r} v={v} precio={precio} pre={pre} ocupado={ocupado} cerrar={() => setPoniendo(false)}
        alEnsenar={(resultado, nota) => hacer(async () => {
          await api.ensenar(r.id, resultado, precio, nota)
          // El enlace que ya tenga, o uno nuevo si no hay o ya no vale.
          try { await mesa.crearEnlace(r.id, false) } catch (x) { throw new Error(`Guardado, pero sin enlace para que lo vea. ${x instanceof Error ? x.message : ''}`, { cause: x }) }
          return `${nombreDe(r)} ya puede verla en su enlace. Copia el mensaje y mándaselo tú: Sumied no se lo envía.`
        })} />}
    </section>
  )
}

function Ensenar({ r, v, precio, pre, ocupado, alEnsenar, cerrar }: { r: RentaMesa; v: Visto | null; precio: number; pre: number | null; ocupado: boolean; alEnsenar: (resultado: number, nota: string) => Promise<boolean>; cerrar: () => void }) {
  const de = v?.resultado_cents ?? pre
  const [sale, setSale] = useState<Sale | ''>(de === null ? '' : saleDe(de))
  const [importe, setImporte] = useState(de ? aTexto(Math.abs(de)) : '')
  const [nota, setNota] = useState(v?.nota ?? '')
  const [error, setError] = useState<string | null>(null)
  const enviar = async () => {
    if (ocupado) return
    if (!sale) return setError('Elige qué sale: a devolver, a pagar o cero.')
    const c = leerResultado(sale, importe)
    if (c === null) return setError('Escribe el importe, por ejemplo 312,40.')
    if (await alEnsenar(c, nota)) cerrar()
  }
  return (
    <form className="mesa-cambiar" aria-label="Enseñarle su renta" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
      {v?.aprobado_at && <div className="tar-aviso" data-tono="duda" role="status">Ya la aprobó. Si le enseñas otra cosa, tendrá que aprobarla de nuevo.</div>}
      {!v && pre !== null && <p className="tar-gris">Viene de su pre-renta. Comprueba que es el resultado definitivo.</p>}
      <label className="tn-campo"><span>Le sale</span>
        <select className="tar-select" value={sale} onChange={(e) => { setSale(e.target.value as Sale); setError(null) }}><option value="" disabled>Elige</option><option value="devolver">A devolver</option><option value="pagar">A pagar</option><option value="cero">Cero</option></select></label>
      {sale !== 'cero' && <label className="tn-campo"><span>Importe, en euros</span><input className="tar-input" inputMode="decimal" autoComplete="off" value={importe} onChange={(e) => { setImporte(e.target.value); setError(null) }} /></label>}
      <label className="tn-campo"><span>Una nota para el cliente (opcional)</span><textarea className="tar-input" rows={3} maxLength={1000} value={nota} onChange={(e) => setNota(e.target.value)} /></label>
      <p>Verá también el precio, <b>{conEuro(precio)}</b> con IVA, y que va {r.modalidad}.</p>
      {error && <div className="tar-aviso" data-tono="falta" role="alert">{error}</div>}
      <div className="mesa-botones"><button type="submit" className="tar-boton principal" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Ponerla en su enlace'}</button><button type="button" className="tar-boton" disabled={ocupado} onClick={cerrar}>Dejarlo</button></div>
    </form>
  )
}
