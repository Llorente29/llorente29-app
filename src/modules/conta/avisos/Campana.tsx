// src/modules/conta/avisos/Campana.tsx
//
// AVI1 · La campana: lo que le ha llegado a cada persona (la han incluido en una tarea, una ficha, un chat…, la mencionan, le
// vence algo). Está en todos los marcos de Sumied y en el menú del CRM. Hasta el 21/12 estos avisos se guardaban en la base y
// salían al móvil, pero ninguna pantalla los enseñaba.
//
// En los marcos sale cuando la persona tiene algún aviso (una cuenta sin CRM no gana un botón vacío); en el CRM, siempre.
// La lista se pinta en <body> porque el menú del CRM y la franja de la cinta recortan lo que se sale de ellos.
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { cifra, contarSinLeer, cuando, destino, leerAvisos, marcarLeidos, TANDA, type Aviso } from './campana'
import './campana.css'

const CADA = 60_000

export function Campana({ clase, siempre = false, etiqueta }: { clase: string; siempre?: boolean; etiqueta?: string }) {
  const { accountId: cuenta, userId: yo } = useCuentaConta()
  const { pathname } = useLocation()
  const navegar = useNavigate()
  const qc = useQueryClient()
  const boton = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [sitio, setSitio] = useState<CSSProperties | null>(null)
  const [limite, setLimite] = useState(TANDA)
  const [fallo, setFallo] = useState<string | null>(null)
  const listo = !!cuenta && !!yo
  const abierto = sitio !== null
  const cuentaQ = useQuery({
    queryKey: ['avisos', cuenta, yo, 'sin-leer'], enabled: listo, refetchInterval: CADA, refetchOnWindowFocus: true, retry: false,
    queryFn: () => contarSinLeer(cuenta!, yo!, new Date()),
  })
  const alguno = useQuery({ queryKey: ['avisos', cuenta, yo, 'alguno'], enabled: listo && !siempre, staleTime: 5 * CADA, retry: false, queryFn: async () => (await leerAvisos(cuenta!, yo!, 1)).length > 0 })
  const lista = useQuery({ queryKey: ['avisos', cuenta, yo, 'lista', limite], enabled: listo && abierto, queryFn: () => leerAvisos(cuenta!, yo!, limite), placeholderData: (antes) => antes })

  useEffect(() => {
    if (!abierto) return
    const cerrar = () => setSitio(null)
    const fuera = (e: MouseEvent) => { const t = e.target as Node; if (!panel.current?.contains(t) && !boton.current?.contains(t)) cerrar() }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { cerrar(); boton.current?.focus() } }
    document.addEventListener('mousedown', fuera)
    document.addEventListener('keydown', tecla)
    window.addEventListener('resize', cerrar)
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla); window.removeEventListener('resize', cerrar) }
  }, [abierto])

  const n = cuentaQ.data ?? 0
  if (!listo || (!siempre && !n && !alguno.data)) return null

  const alternar = () => {
    if (abierto) { setSitio(null); return }
    const r = boton.current!.getBoundingClientRect()
    const ancho = Math.min(380, window.innerWidth - 16)
    // Debajo del botón, sin salirse de la pantalla por ningún lado.
    const izquierda = Math.max(8, Math.min(r.left > window.innerWidth / 2 ? r.right - ancho : r.left, window.innerWidth - ancho - 8))
    setFallo(null)
    setSitio({ left: izquierda, top: r.bottom + 6, width: ancho, maxHeight: `calc(100dvh - ${Math.round(r.bottom + 18)}px)` })
  }
  const leer = async (id: string | null) => {
    try {
      await marcarLeidos(cuenta!, yo!, id)
      await qc.invalidateQueries({ queryKey: ['avisos', cuenta, yo] })
    } catch (e) { setFallo(e instanceof Error ? e.message : 'No se ha podido marcar como leído.') }
  }
  const ir = (ruta: string) => {
    setSitio(null)
    // La pantalla lee su «?tarea=» al abrirse: si ya se está en ella, se abre de nuevo.
    if (ruta.split('?')[0] === pathname) window.location.assign(ruta)
    else navegar(ruta)
  }
  const abrir = async (a: Aviso) => { if (!a.leido_at) await leer(a.id); ir(destino(a)) }
  const filas = lista.data
  const ahora = new Date()

  return (
    <>
      <button ref={boton} type="button" className={`cam-boton ${clase}`} aria-haspopup="dialog" aria-expanded={abierto} data-prueba="campana"
        aria-label={n ? `Avisos, ${n} sin leer` : 'Avisos'} title="Avisos" onClick={alternar}>
        <span className="cam-ico"><Bell size={17} aria-hidden />{n > 0 && <span className="cam-cifra" aria-hidden>{cifra(n)}</span>}</span>
        {etiqueta && <span className="crm-nav-et">{etiqueta}</span>}
      </button>
      {sitio && createPortal(
        <div className="cx-colores cam-panel" ref={panel} role="dialog" aria-label="Avisos" style={sitio}>
          <div className="cam-cabeza">
            <strong>Avisos</strong>
            {filas?.some((a) => !a.leido_at) && <button type="button" className="cam-enlace" onClick={() => void leer(null)}>Marcar todos como leídos</button>}
          </div>
          {fallo && <p className="cam-nota" role="alert">{fallo}</p>}
          {lista.isError ? <p className="cam-nota" role="alert">{lista.error instanceof Error ? lista.error.message : 'No se han podido leer tus avisos.'}</p>
            : !filas ? <p className="cam-nota">Leyendo…</p>
              : filas.length === 0 ? <p className="cam-nota">Aún no tienes avisos. Aquí verás cuándo te incluyen en una tarea, un trámite o un chat.</p>
                : (
                  <ul className="cam-lista">
                    {filas.map((a) => (
                      <li key={a.id}>
                        <button type="button" className="cam-fila" data-sin-leer={!a.leido_at || undefined} onClick={() => void abrir(a)}>
                          <span className="cam-texto">{a.texto}</span>
                          <span className="cam-cuando">{cuando(a.creado_at, ahora)}{a.leido_at ? '' : ' · sin leer'}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
          <div className="cam-pie">
            {filas && filas.length >= limite && <button type="button" className="cam-enlace" onClick={() => setLimite(limite + TANDA)}>Ver más</button>}
            <button type="button" className="cam-enlace" onClick={() => ir('/conta/crm/tareas?avisos=1')}>Elegir qué me llega al móvil y al correo</button>
          </div>
        </div>, document.body)}
    </>
  )
}
