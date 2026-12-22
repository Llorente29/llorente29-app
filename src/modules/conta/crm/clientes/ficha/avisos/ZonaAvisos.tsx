// src/modules/conta/crm/clientes/ficha/avisos/ZonaAvisos.tsx
//
// FD9 + ficha v4 (PR 2) · La zona de «Necesita atención». Pinta lo que reparte v4/modeloAtencion.ts (regla (a)): los plazos
// legales vencidos o en riesgo arriba, siempre urgentes; luego por gravedad y fecha. Se ven los tres primeros y la fila
// «N más · x por revisar · y de aviso» los enseña todos (regla 7: ordena, no esconde). Lo pospuesto y lo descartado,
// aparte y siempre a la vista con quién, cuándo y por qué.
// · «Ya está…» (FD9) pide un motivo corto, oculta el aviso para todos, queda en Actividad y se puede deshacer.
// · El reloj, «Posponer este aviso»: 1 día, 7 días o hasta una fecha, con motivo. Lo urgente, 7 días como mucho. El menú se
//   abre en horizontal, hacia la izquierda y encima de su propia fila: tapa el texto, nunca los botones.
// · Solo el primero, si es urgente y el cliente no está suspendido, lleva el fondo tintado y el botón principal (azul).
import { useRef, useState, type ReactNode } from 'react'
import { AlertCircle, AlertTriangle, ChevronDown, Clock, Info, RotateCcw, WifiOff, type LucideIcon } from 'lucide-react'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { useEscribirAvisos } from '@/modules/conta/crm/clientes/ficha/avisos/datosAvisos'
import { cuandoMadrid, motivoValido, textoYaEsta, type AvisoPintado } from '@/modules/conta/crm/clientes/ficha/avisos/modeloAvisos'
import { NOMBRE_GRAVEDAD, opcionesPosponer, posponerValido, type Atencion, type Gravedad, type ItemAtencion } from '@/modules/conta/crm/clientes/ficha/v4/modeloAtencion'
import '@/modules/conta/crm/clientes/ficha/avisos/avisos.css'

const ICONO: Record<Gravedad, { icono: LucideIcon; nombre: string; clase: string }> = {
  urgente: { icono: AlertTriangle, nombre: 'Urgente', clase: 'fa-rojo' },
  revisar: { icono: AlertCircle, nombre: 'Por revisar', clase: 'fa-ambar' },
  aviso: { icono: Info, nombre: 'De aviso', clase: 'fa-gris' },
}

const msg = (e: unknown) => (e instanceof Error ? e.message : 'No se ha podido guardar.')
const diaMes = (iso: string) => { const [, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}` }

type Escribir = ReturnType<typeof useEscribirAvisos>

function Posponer({ it, hoy, escribir }: { it: ItemAtencion; hoy: string; escribir: Escribir }) {
  const avisar = useAviso()
  const urgente = it.gravedad === 'urgente'
  const op = opcionesPosponer(hoy, urgente)
  const [abierto, setAbierto] = useState(false)
  const [hasta, setHasta] = useState<string | null>(null)
  const [aFecha, setAFecha] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const ancla = useRef<HTMLSpanElement>(null)
  const cerrar = () => { setAbierto(false); setHasta(null); setAFecha(false); setMotivo(''); setError(null) }
  // El menú se pega a la izquierda de los botones de su fila (los mide al abrir): tapa el texto, nunca los botones.
  const abrir = () => {
    const fila = ancla.current?.closest<HTMLElement>('.fa-aviso')
    const botones = ancla.current?.closest<HTMLElement>('.fa-botones')
    if (fila && botones) fila.style.setProperty('--fa-pos-der', `${Math.round(fila.getBoundingClientRect().right - botones.getBoundingClientRect().left + 8)}px`)
    setAbierto(true)
  }
  const enviar = async () => {
    const h = hasta ?? ''
    const mal = posponerValido({ hoy, hasta: h, urgente, motivo })
    if (mal) { setError(mal); return }
    setEnviando(true); setError(null)
    try {
      const r = await escribir.posponer(it, h, motivo)
      cerrar()
      avisar(r.frase, { deshacer: () => escribir.deshacerPospuesto(r.id).then(() => undefined) })
    } catch (e) { setError(msg(e)) } finally { setEnviando(false) }
  }
  return (
    <span className="fa-pos-ancla" ref={ancla}>
      <button type="button" className="f4-icono fa-reloj" aria-label={`Posponer el aviso: ${it.titulo}`} title="Posponer" aria-expanded={abierto}
        onClick={() => (abierto ? cerrar() : abrir())}><Clock size={14} aria-hidden /></button>
      {abierto && (
        <div className="fa-pos" role="group" aria-label="Posponer este aviso" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); cerrar() } }}>
          {hasta === null && !aFecha ? (
            <>
              <span className="fa-pos-t" title={it.titulo}>Posponer <b className="fa-pos-titulo">«{it.titulo}»</b></span>
              <button type="button" className="fa-pos-op" autoFocus onClick={() => setHasta(op.uno)}>1 día</button>
              <button type="button" className="fa-pos-op" onClick={() => setHasta(op.siete)}>7 días</button>
              <button type="button" className="fa-pos-op" onClick={() => { setAFecha(true); setHasta(op.siete) }}>Hasta una fecha…</button>
            </>
          ) : (
            <form className="fa-pos-form" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
              {aFecha
                ? <input type="date" className="fa-input fa-pos-fecha" aria-label="Hasta" min={op.min} max={op.max} value={hasta ?? ''} onChange={(e) => setHasta(e.target.value)} />
                : <span className="fa-pos-t">Hasta el {diaMes(hasta!)}</span>}
              <input className="fa-input" autoFocus={!aFecha} maxLength={200} aria-label="Por qué lo pospones" placeholder="Por qué (lo verá el despacho)" value={motivo} onChange={(e) => setMotivo(e.target.value)} />
              <button type="submit" className="eq-boton eq-boton-chico" disabled={enviando}>{enviando ? 'Guardando…' : 'Posponer'}</button>
              <button type="button" className="eq-boton eq-boton-chico fa-secundario" onClick={cerrar}>Cancelar</button>
              {urgente && <span className="fa-pos-nota">Urgente: 7 días como mucho.</span>}
              {error && <span className="fa-error" role="alert">{error}</span>}
            </form>
          )}
        </div>
      )}
    </span>
  )
}

function Fila({ it, ir, protagonista, hoy, escribir, alDescartar, alDeshacer }: {
  it: ItemAtencion; ir: (id: string) => void; protagonista: boolean; hoy: string; escribir: Escribir
  alDescartar: (a: AvisoPintado, motivo: string) => Promise<void>; alDeshacer: (id: string) => Promise<void>
}) {
  const avisar = useAviso()
  const [abierto, setAbierto] = useState(false)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const { icono: Icono, nombre, clase } = ICONO[it.gravedad]
  const a = it.fd9
  const enviar = async () => {
    if (!a) return
    const mal = motivoValido(motivo)
    if (mal) { setError(mal); return }
    setEnviando(true); setError(null)
    try { await alDescartar(a, motivo); setAbierto(false); setMotivo('') } catch (e) { setError(msg(e)) } finally { setEnviando(false) }
  }
  const p = it.pospuesto
  const volver = async () => { if (!p) return; try { avisar(await escribir.deshacerPospuesto(p.id)) } catch (e) { avisar(msg(e), { mal: true }) } }
  return (
    <li className={`fa-aviso ${clase}${protagonista ? ' fa-protagonista' : ''}${a?.descarte ? ' fa-descartado' : ''}${p ? ' fa-pospuesto' : ''}`} data-aviso={it.avisoId}>
      <span className="fa-icono" title={nombre}><Icono size={15} aria-hidden /><span className="fa-oculto">{nombre}</span></span>
      <div className="fa-cuerpo">
        {/* D5 (19/12) · Dos líneas, como la maqueta: el título solo y, debajo, el detalle con su origen. */}
        <p className="fa-linea"><b>{it.titulo}</b></p>
        <p className="fa-origen" title={[it.texto, it.origen].filter(Boolean).join(' · ')}>
          {[it.texto, it.origen].filter(Boolean).join(' · ')}
          {a?.descarte && <> · Descartado por {a.descarte.por_nombre ?? 'alguien'} el {cuandoMadrid(a.descarte.at)} · «{a.descarte.motivo}»</>}
          {p && <> · Pospuesto hasta el {diaMes(p.hasta)} por {p.por_nombre ?? 'alguien'} · «{p.motivo}»</>}
        </p>
        {abierto && a && (
          <form className="fa-motivo" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
            <label className="fa-oculto" htmlFor={`motivo-${it.llave}`}>Motivo</label>
            <input id={`motivo-${it.llave}`} className="fa-input" autoFocus maxLength={200} placeholder="Por qué ya está (lo verá todo el despacho)"
              value={motivo} onChange={(e) => setMotivo(e.target.value)} />
            <button type="submit" className="eq-boton eq-boton-chico eq-boton-accion" disabled={enviando}>{enviando ? 'Guardando…' : 'Descartar para todos'}</button>
            <button type="button" className="eq-boton eq-boton-chico" onClick={() => { setAbierto(false); setError(null) }}>Cancelar</button>
            {error && <span className="fa-error" role="alert">{error}</span>}
          </form>
        )}
      </div>
      <div className="fa-botones">
        {it.principal && !a?.descarte && !p && (
          <button type="button" className={`eq-boton eq-boton-chico${protagonista ? ' fa-principal' : ''}`} onClick={() => ir(it.principal!.ir)}>{it.principal.etiqueta}</button>
        )}
        {it.llamar && !p && <a className="eq-boton eq-boton-chico fa-secundario" href={`tel:${it.llamar}`} title={`Llamar al ${it.llamar}`}>Llamar</a>}
        {a && a.descartable && !a.descarte && !p && !abierto && (
          <button type="button" className="eq-boton eq-boton-chico fa-secundario" onClick={() => setAbierto(true)} title="Lo confirma para todos: pide un motivo corto y se puede deshacer">{textoYaEsta(a.avisoId)}</button>
        )}
        {a?.descarte && <button type="button" className="eq-boton eq-boton-chico fa-secundario" onClick={() => void alDeshacer(a.descarte!.id)}><RotateCcw size={13} aria-hidden />Volver a mostrar</button>}
        {p && <button type="button" className="eq-boton eq-boton-chico fa-secundario" onClick={() => void volver()}><RotateCcw size={13} aria-hidden />Volver a mostrar</button>}
        {!a?.descarte && !p && <Posponer it={it} hoy={hoy} escribir={escribir} />}
      </div>
    </li>
  )
}

/** `otros`: los avisos que registran los módulos con registrarAviso (se pintan arriba, tal cual). */
export function ZonaAvisos({ cuenta, partyId, ir, otros, atencion, hoy, error, alReintentar }: {
  cuenta: string; partyId: string; ir: (id: string) => void; otros?: ReactNode; atencion: Atencion; hoy: string
  error?: string | null; alReintentar?: () => void
}) {
  const escribir = useEscribirAvisos(cuenta, partyId)
  const avisar = useAviso()
  const [verMas, setVerMas] = useState(false)
  const [verDescartados, setVerDescartados] = useState(false)
  const [verPospuestos, setVerPospuestos] = useState(false)

  const deshacer = async (id: string) => {
    try { avisar(await escribir.deshacer(id)) } catch (e) { avisar(msg(e), { mal: true }) }
  }
  const descartar = async (a: AvisoPintado, motivo: string) => {
    const r = await escribir.descartar(a, motivo)
    avisar(r.frase, { deshacer: () => escribir.deshacer(r.id) })
  }

  const { arriba, mas, descartados, pospuestos, resto, protagonista } = atencion
  if (!otros && !arriba.length && !descartados.length && !pospuestos.length && !error) return null
  const pinta = (it: ItemAtencion) => (
    <Fila key={it.llave} it={it} ir={ir} protagonista={it.llave === protagonista} hoy={hoy} escribir={escribir} alDescartar={descartar} alDeshacer={deshacer} />
  )
  const comoItem = (a: AvisoPintado): ItemAtencion => ({ llave: a.llave, avisoId: a.avisoId, clave: a.clave, gravedad: a.tono === 'rojo' ? 'urgente' : a.tono === 'ambar' ? 'revisar' : 'aviso',
    titulo: a.titulo, texto: a.texto, origen: a.origen, principal: a.principal, fecha: a.fecha, plazo: null, fd9: a, pospuesto: null })
  return (
    <section className="fa-zona" aria-label="Avisos">
      {otros}
      {error && (
        <ul className="fa-lista"><li className="fa-aviso fa-gris"><span className="fa-icono"><WifiOff size={15} aria-hidden /></span>
          <div className="fa-cuerpo"><p className="fa-linea"><b>No se han podido comprobar los avisos</b> <span>{error}</span></p></div>
          <div className="fa-botones">{alReintentar && <button type="button" className="eq-boton eq-boton-chico" onClick={alReintentar}>Reintentar</button>}</div></li></ul>
      )}
      {arriba.length > 0 && <ul className="fa-lista">{arriba.map(pinta)}{verMas && mas.map(pinta)}</ul>}
      {mas.length > 0 && (
        <button type="button" className="fa-resto" aria-expanded={verMas} onClick={() => setVerMas((v) => !v)}>
          {verMas ? <span>Ver menos</span> : (
            <>
              <span>{mas.length} más</span>
              {resto.map((r) => <span key={r.gravedad} className={`fa-resto-g fa-resto-${r.gravedad}`}><span className="fa-punto" aria-hidden />{r.n} {r.n === 1 ? NOMBRE_GRAVEDAD[r.gravedad].uno : NOMBRE_GRAVEDAD[r.gravedad].varios}</span>)}
              <span className="fa-resto-ver">Ver todos</span>
            </>
          )}
          <ChevronDown size={13} aria-hidden className={verMas ? 'fa-girado' : ''} />
        </button>
      )}
      {(descartados.length > 0 || pospuestos.length > 0) && (
        <div className="fa-pie">
          {pospuestos.length > 0 && (
            <button type="button" className="fa-mas fa-tenue" aria-expanded={verPospuestos} onClick={() => setVerPospuestos((v) => !v)}>
              {`${pospuestos.length} ${pospuestos.length === 1 ? 'pospuesto' : 'pospuestos'}`}<ChevronDown size={13} aria-hidden className={verPospuestos ? 'fa-girado' : ''} />
            </button>
          )}
          {descartados.length > 0 && (
            <button type="button" className="fa-mas fa-tenue" aria-expanded={verDescartados} onClick={() => setVerDescartados((v) => !v)}>
              {`${descartados.length} ${descartados.length === 1 ? 'descartado' : 'descartados'}`}<ChevronDown size={13} aria-hidden className={verDescartados ? 'fa-girado' : ''} />
            </button>
          )}
        </div>
      )}
      {verPospuestos && pospuestos.length > 0 && <ul className="fa-lista fa-lista-descartados">{pospuestos.map(pinta)}</ul>}
      {verDescartados && descartados.length > 0 && <ul className="fa-lista fa-lista-descartados">{descartados.map(comoItem).map(pinta)}</ul>}
    </section>
  )
}
