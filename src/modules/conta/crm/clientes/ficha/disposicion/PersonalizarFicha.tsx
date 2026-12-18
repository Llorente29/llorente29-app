// src/modules/conta/crm/clientes/ficha/disposicion/PersonalizarFicha.tsx
//
// FD16 · El cajón «Personalizar la ficha» (§4.17): el despacho elige, por tipo de cliente, qué secciones salen, en qué orden
// y cuáles van plegadas. Lo cambia solo quien administra el CRM (la base lo comprueba); cada persona solo pliega lo suyo
// desde la barra de cada sección. Una sección apagada no borra nada: la ficha dice cuántas hay ocultas y se muestran.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Lock, X } from 'lucide-react'
import { useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { SeccionFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { claveDisposicion } from '@/modules/conta/crm/clientes/ficha/disposicion/useDisposicion'
import { guardarDisposicion, restablecerDisposicion } from '@/modules/conta/crm/clientes/ficha/disposicion/apiDisposicion'
import {
  TIPOS_CLIENTE, difiere, esFija, mover, nombreTipo, resolverDisposicion, resumenDisposicion, textoDeSerie, textoGuardado,
  type Entrada, type FilaDisposicion,
} from '@/modules/conta/crm/clientes/ficha/disposicion/modeloDisposicion'
import '@/modules/conta/crm/clientes/ficha/disposicion/disposicion.css'

type Fila = SeccionFicha & Entrada

export function PersonalizarFicha({ cuenta, todas, filas, tipoDeEstaFicha, puedeCambiar, alCerrar }: {
  cuenta: string
  /** Todas las secciones registradas (aplique o no a esta ficha). */
  todas: SeccionFicha[]
  filas: FilaDisposicion[]
  /** El tipo del cliente que tiene la ficha abierta: el cajón empieza ahí. */
  tipoDeEstaFicha: string
  puedeCambiar: boolean
  alCerrar: () => void
}) {
  const avisar = useAviso()
  const qc = useQueryClient()
  const [tipo, setTipo] = useState(tipoDeEstaFicha)
  const guardadas = useMemo(() => resolverDisposicion(todas, filas, tipo) as Fila[], [todas, filas, tipo])
  const [borradores, setBorradores] = useState<Record<string, Fila[]>>({})
  const lista = borradores[tipo] ?? guardadas
  const sucio = !!borradores[tipo] && difiere(borradores[tipo], guardadas)
  const [ocupado, setOcupado] = useState(false)
  const [mensaje, setMensaje] = useState<{ ok: boolean; texto: string } | null>(null)
  const cerrar = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    cerrar.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])

  const poner = useCallback((f: (l: Fila[]) => Fila[]) => { setMensaje(null); setBorradores((b) => ({ ...b, [tipo]: f(b[tipo] ?? guardadas) })) }, [tipo, guardadas])
  const cambiar = (id: string, c: Partial<Pick<Entrada, 'visible' | 'plegada'>>) => poner((l) => l.map((x) => (x.id === id ? { ...x, ...c, deSerie: false } : x)))

  const hacer = async (f: () => Promise<string>) => {
    setOcupado(true); setMensaje(null)
    try {
      const texto = await f()
      await qc.invalidateQueries({ queryKey: claveDisposicion(cuenta) })
      setBorradores((b) => { const n = { ...b }; delete n[tipo]; return n })
      setMensaje({ ok: true, texto }); avisar(texto)
    } catch (e) {
      const texto = `No se ha guardado: ${e instanceof Error ? e.message : String(e)}`
      setMensaje({ ok: false, texto }); avisar(texto, { mal: true })
    } finally { setOcupado(false) }
  }
  const guardar = () => void hacer(async () => { await guardarDisposicion(cuenta, tipo, lista); return textoGuardado(tipo, lista) })
  const deSerie = () => void hacer(async () => { await restablecerDisposicion(cuenta, tipo); return textoDeSerie(tipo, todas.length) })
  const hayElegido = filas.some((f) => f.tipo_cliente === tipo)

  return (
    <div className="fd-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <aside className="fd-cajon" role="dialog" aria-modal="true" aria-label="Personalizar la ficha">
        <header className="fd-cab">
          <div className="fd-cab-textos">
            <div className="fd-ante">Ficha del cliente</div>
            <h2 className="fd-titulo">Personalizar la ficha</h2>
          </div>
          <button ref={cerrar} type="button" className="fd-cerrar" aria-label="Cerrar el cajón" onClick={alCerrar}><X size={18} aria-hidden /></button>
        </header>

        <div className="fd-cuerpo">
          <p className="fd-ayuda">Elige qué secciones salen, en qué orden y cuáles van plegadas, según el tipo de cliente. Vale para todo el despacho. Una sección apagada no se borra: la ficha dice cuántas hay ocultas y se pueden volver a mostrar. Cada persona puede plegar lo suyo desde la barra de cada sección.</p>

          <div className="fd-tipos" role="radiogroup" aria-label="Tipo de cliente">
            {TIPOS_CLIENTE.map((t) => (
              <button key={t.clave || 'todos'} type="button" role="radio" aria-checked={t.clave === tipo} className={`fd-tipo${t.clave === tipo ? ' fd-tipo-on' : ''}`}
                onClick={() => { setTipo(t.clave); setMensaje(null) }}>
                {t.nombre}{t.clave === tipoDeEstaFicha && <span className="fd-este"> · este cliente</span>}
              </button>
            ))}
          </div>
          <p className="fd-apoyo">{tipo
            ? (hayElegido ? `Orden propio para ${nombreTipo(tipo).toLowerCase()}.` : `Aún sin orden propio: ${nombreTipo(tipo).toLowerCase()} usa el de «Todos los clientes». Guarda para fijarlo.`)
            : (hayElegido ? 'Lo que no cambies en un tipo usa esto.' : 'De serie: todo a la vista, nada plegado, en el orden de siempre.')}</p>

          {!puedeCambiar && <p className="fd-aviso" role="status">Solo quien administra el CRM cambia esto. Aquí lo ves tal como está.</p>}

          <ol className="fd-lista" aria-label={`Secciones de la ficha de ${nombreTipo(tipo).toLowerCase()}`}>
            {lista.map((s, i) => {
              const fija = esFija(s.id)
              return (
                <li key={s.id} className={`fd-fila${s.visible ? '' : ' fd-fila-off'}`} data-seccion={s.id}>
                  <span className="fd-num" aria-hidden>{i + 1}</span>
                  <span className="fd-nombre">
                    <b>{s.titulo}</b>
                    {fija ? <span className="fd-fija"><Lock size={11} aria-hidden /> Fija: siempre se ve</span>
                      : !s.visible ? <span className="fd-fija">Oculta · se puede mostrar desde la ficha</span> : null}
                  </span>
                  <label className="fd-marca">
                    <input type="checkbox" checked={s.visible} disabled={fija || !puedeCambiar || ocupado} onChange={(e) => cambiar(s.id, { visible: e.target.checked })} aria-label={`Mostrar ${s.titulo}`} />
                    <span>Se ve</span>
                  </label>
                  <label className="fd-marca">
                    <input type="checkbox" checked={s.plegada} disabled={!s.visible || !puedeCambiar || ocupado} onChange={(e) => cambiar(s.id, { plegada: e.target.checked })} aria-label={`Plegar ${s.titulo} al abrir`} />
                    <span>Plegada</span>
                  </label>
                  <span className="fd-mover">
                    <button type="button" className="fd-flecha" disabled={i === 0 || !puedeCambiar || ocupado} aria-label={`Subir ${s.titulo}`} onClick={() => poner((l) => mover(l, s.id, -1))}><ArrowUp size={14} aria-hidden /></button>
                    <button type="button" className="fd-flecha" disabled={i === lista.length - 1 || !puedeCambiar || ocupado} aria-label={`Bajar ${s.titulo}`} onClick={() => poner((l) => mover(l, s.id, 1))}><ArrowDown size={14} aria-hidden /></button>
                  </span>
                </li>
              )
            })}
          </ol>
          {mensaje && <p className={mensaje.ok ? 'fd-ok' : 'fd-error'} role={mensaje.ok ? 'status' : 'alert'}>{mensaje.texto}</p>}
        </div>

        <footer className="fd-pie">
          <span className="fd-resumen">{resumenDisposicion(lista)}{sucio ? ' · sin guardar' : ''}</span>
          {puedeCambiar && (
            <span className="fd-botones">
              <button type="button" className="eq-boton" disabled={ocupado || (!hayElegido && !sucio)} onClick={deSerie} title={tipo ? 'Quita lo elegido para este tipo' : 'Quita lo elegido y vuelve al orden de siempre'}>Volver a lo de serie</button>
              <button type="button" className="eq-boton eq-boton-accion" disabled={ocupado || !sucio} onClick={guardar}>{ocupado ? 'Guardando…' : `Guardar para ${nombreTipo(tipo).toLowerCase()}`}</button>
            </span>
          )}
        </footer>
      </aside>
    </div>
  )
}

/** La franja de la ficha (regla 7): dice cuántas secciones oculta el despacho y deja mostrarlas o abrir el cajón. */
export function FranjaOcultas({ texto, alMostrar, alPersonalizar }: { texto: string; alMostrar: () => void; alPersonalizar?: () => void }) {
  return (
    <div className="fd-franja" role="status" data-prueba="franja-ocultas">
      <span className="fd-franja-texto">{texto}</span>
      <span className="fd-franja-acc">
        <button type="button" className="eq-boton eq-boton-chico" onClick={alMostrar}>Mostrarlas</button>
        {alPersonalizar && <button type="button" className="eq-boton eq-boton-chico" onClick={alPersonalizar}>Personalizar</button>}
      </span>
    </div>
  )
}
