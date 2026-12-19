// src/modules/conta/crm/clientes/ficha/avisos/ZonaAvisos.tsx
//
// FD9 · La zona de avisos de la ficha, bajo las cifras (definición §4.3). Los 3 más graves a la vista y «Ver N avisos
// más ▾»; los descartados, aparte y siempre a la vista con quién, cuándo y por qué (regla 7: ordena, no esconde).
// «Ya está» pide un motivo corto, oculta el aviso para todos, queda en Actividad y se puede deshacer 8 s (y siempre desde
// «Descartados»). Sin avisos y sin descartados, la zona no ocupa sitio.
import { useState, type ReactNode } from 'react'
import { AlertCircle, AlertTriangle, ChevronDown, Info, RotateCcw, WifiOff, type LucideIcon } from 'lucide-react'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { useAvisosFicha, useEscribirAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/datosAvisos'
import { cuandoMadrid, motivoValido, repartir, type AvisoPintado, type TonoAviso, textoYaEsta } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import '@/modules/conta/crm/clientes/ficha/avisos/avisos.css'

const ICONO: Record<TonoAviso, { icono: LucideIcon; nombre: string }> = {
  rojo: { icono: AlertTriangle, nombre: 'Grave' },
  ambar: { icono: AlertCircle, nombre: 'Atención' },
  azul: { icono: Info, nombre: 'Para revisar' },
  gris: { icono: WifiOff, nombre: 'Sin comprobar' },
}

const msg = (e: unknown) => (e instanceof Error ? e.message : 'No se ha podido guardar.')

function Aviso({ a, ir, alDescartar, alDeshacer }: {
  a: AvisoPintado
  ir: (id: string) => void
  alDescartar: (a: AvisoPintado, motivo: string) => Promise<void>
  alDeshacer: (id: string) => Promise<void>
}) {
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const { icono: Icono, nombre } = ICONO[a.tono]
  const enviar = async () => {
    const mal = motivoValido(motivo)
    if (mal) { setError(mal); return }
    setEnviando(true); setError(null)
    try { await alDescartar(a, motivo); setAbierto(false); setMotivo('') } catch (e) { setError(msg(e)) } finally { setEnviando(false) }
  }
  return (
    <li className={`fa-aviso fa-${a.tono}${a.descarte ? ' fa-descartado' : ''}`} data-aviso={a.avisoId}>
      <span className="fa-icono" title={nombre}><Icono size={15} aria-hidden /><span className="fa-oculto">{nombre}</span></span>
      <div className="fa-cuerpo">
        <p className="fa-linea"><b>{a.titulo}</b> <span>{a.texto}</span></p>
        <p className="fa-origen">
          {a.origen}
          {a.descarte && <> · Descartado por {a.descarte.por_nombre ?? 'alguien'} el {cuandoMadrid(a.descarte.at)} · «{a.descarte.motivo}»</>}
        </p>
        {abierto && (
          <form className="fa-motivo" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
            <label className="fa-oculto" htmlFor={`motivo-${a.llave}`}>Motivo</label>
            <input id={`motivo-${a.llave}`} className="fa-input" autoFocus maxLength={200} placeholder="Por qué ya está (lo verá todo el despacho)"
              value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            <button type="submit" className="eq-boton eq-boton-chico eq-boton-accion" disabled={enviando}>{enviando ? 'Guardando…' : 'Descartar para todos'}</button>
            <button type="button" className="eq-boton eq-boton-chico" onClick={() => { setAbierto(false); setError(null) }}>Cancelar</button>
            {error && <span className="fa-error" role="alert">{error}</span>}
          </form>
        )}
      </div>
      <div className="fa-botones">
        {a.principal && !a.descarte && <button type="button" className="eq-boton eq-boton-chico" onClick={() => ir(a.principal!.ir)}>{a.principal.etiqueta}</button>}
        {a.descartable && !a.descarte && !abierto && <button type="button" className="eq-boton eq-boton-chico fa-secundario" onClick={() => setAbierto(true)} title="Lo confirma para todos: pide un motivo corto y se puede deshacer">{textoYaEsta(a.avisoId)}</button>}
        {a.descarte && <button type="button" className="eq-boton eq-boton-chico fa-secundario" onClick={() => void alDeshacer(a.descarte!.id)}><RotateCcw size={13} aria-hidden />Volver a mostrar</button>}
      </div>
    </li>
  )
}

/** `otros`: los avisos que registran los módulos con registrarAviso (se pintan arriba, tal cual). */
export function ZonaAvisos({ cuenta, partyId, ir, otros }: { cuenta: string; partyId: string; ir: (id: string) => void; otros?: ReactNode }) {
  const q = useAvisosFicha(cuenta, partyId)
  const escribir = useEscribirAvisos(cuenta, partyId)
  const avisar = useAviso()
  const [verMas, setVerMas] = useState(false)
  const [verDescartados, setVerDescartados] = useState(false)

  const deshacer = async (id: string) => {
    try { avisar(await escribir.deshacer(id)) } catch (e) { avisar(msg(e), { mal: true }) }
  }
  const descartar = async (a: AvisoPintado, motivo: string) => {
    const r = await escribir.descartar(a, motivo)
    avisar(r.frase, { deshacer: () => escribir.deshacer(r.id) })
  }

  if (q.isError) {
    return (
      <section className="fa-zona" aria-label="Avisos">
        {otros}
        <ul className="fa-lista"><li className="fa-aviso fa-gris"><span className="fa-icono"><WifiOff size={15} aria-hidden /></span>
          <div className="fa-cuerpo"><p className="fa-linea"><b>No se han podido comprobar los avisos</b> <span>{msg(q.error)}</span></p></div>
          <div className="fa-botones"><button type="button" className="eq-boton eq-boton-chico" onClick={() => void q.refetch()}>Reintentar</button></div></li></ul>
      </section>
    )
  }
  const { arriba, mas, descartados } = repartir(q.data?.avisos ?? [])
  if (!otros && !arriba.length && !descartados.length) return null

  const pinta = (a: AvisoPintado) => <Aviso key={a.llave} a={a} ir={ir} alDescartar={descartar} alDeshacer={deshacer} />
  return (
    <section className="fa-zona" aria-label="Avisos">
      {otros}
      {arriba.length > 0 && <ul className="fa-lista">{arriba.map(pinta)}{verMas && mas.map(pinta)}</ul>}
      <div className="fa-pie">
        {mas.length > 0 && (
          <button type="button" className="fa-mas" aria-expanded={verMas} onClick={() => setVerMas((v) => !v)}>
            {verMas ? 'Ver menos' : `Ver ${mas.length} ${mas.length === 1 ? 'aviso más' : 'avisos más'}`}<ChevronDown size={13} aria-hidden className={verMas ? 'fa-girado' : ''} />
          </button>
        )}
        {descartados.length > 0 && (
          <button type="button" className="fa-mas fa-tenue" aria-expanded={verDescartados} onClick={() => setVerDescartados((v) => !v)}>
            {`${descartados.length} ${descartados.length === 1 ? 'descartado' : 'descartados'}`}<ChevronDown size={13} aria-hidden className={verDescartados ? 'fa-girado' : ''} />
          </button>
        )}
      </div>
      {verDescartados && descartados.length > 0 && <ul className="fa-lista fa-lista-descartados">{descartados.map(pinta)}</ul>}
    </section>
  )
}
