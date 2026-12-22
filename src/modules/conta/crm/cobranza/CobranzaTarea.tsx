// src/modules/conta/crm/cobranza/CobranzaTarea.tsx
//
// CBV1 · Cobranza viva · Dentro de una tarea de cobranza de fin de mes (conta_crm_cobranza_mes), la lista VIVA de los
// clientes de la cartera que deben: se lee al abrir la tarea y con «Actualizar», nunca se pega. Arriba, el resumen en una
// línea y de dónde sale la deuda; debajo, un cliente por fila con lo que debe, desde cuándo, el último aviso enviado, el
// estado y la última nota o llamada de su ficha. Lo cobrado desde que se abrió la tarea queda tachado al final.
// Entrega 1: solo lectura. Si la tarea no es de cobranza, no pinta nada.
// CBV3 · «Reclamar» en cada fila (ReclamarFila: el aviso sale con el sistema de Recibos y cobros) y, en la fila «a
// suspensión», solo la propuesta y el botón que lleva a Recibos y cobros: nada automático.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { ChevronDown, ExternalLink, Info, Mail, Paperclip, RefreshCw, Wallet } from 'lucide-react'
import { rutaConta, rutaRecibosCobros } from '@/config/navegacion'
import { cobranzaDeTarea, enlaceJustificante, gestionesCobranza, listaCobranza } from '@/modules/conta/crm/cobranza/api'
import { DialogoLlamada } from '@/modules/conta/crm/cobranza/LlamadaGuiada'
import { DialogoGestion, MenuGestion, type AccionMenu } from '@/modules/conta/crm/cobranza/GestionFila'
import { DialogoReclamar } from '@/modules/conta/crm/cobranza/ReclamarFila'
import { textoIrARecibos } from '@/modules/conta/crm/cobranza/reclamar'
import {
  antiguedad, cuentaPorEstado, diaDeMadrid, ESTADO_EN_PALABRAS, ESTADOS_EN_ORDEN, euros, filasDeLista, ordenar, ORIGEN_DEUDA, resumenDe,
  textoDeGestionApuntada, type FilaCobranza, type Orden,
} from '@/modules/conta/crm/cobranza/modelo'
import '@/modules/conta/crm/cobranza/cobranza.css'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesEnPalabras = (mes: string) => `${MESES[Number(mes.slice(5, 7)) - 1] ?? mes} de ${mes.slice(0, 4)}`

export default function CobranzaTarea({ tareaId, cuenta }: { tareaId: string; cuenta: string }) {
  const mesQ = useQuery({ queryKey: ['crm', 'cobranza', 'mes', tareaId], queryFn: () => cobranzaDeTarea(tareaId) })
  if (!mesQ.data) return null
  return <ListaViva tareaId={tareaId} cuenta={cuenta} mes={mesQ.data.mes} />
}

function ListaViva({ tareaId, cuenta, mes }: { tareaId: string; cuenta: string; mes: string }) {
  const [orden, setOrden] = useState<Orden>('importe')
  const [aviso, setAviso] = useState<string | null>(null)
  const [avisoARecibos, setAvisoARecibos] = useState(false)
  const [gestionando, setGestionando] = useState<{ accion: AccionMenu; fila: FilaCobranza } | null>(null)
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set())
  const qc = useQueryClient()
  const listaQ = useQuery({ queryKey: ['crm', 'cobranza', 'lista', tareaId], queryFn: () => listaCobranza(tareaId) })
  const gestionesQ = useQuery({ queryKey: ['crm', 'cobranza', 'gestiones', tareaId], queryFn: () => gestionesCobranza(tareaId) })
  const l = listaQ.data
  const filas = l ? ordenar(filasDeLista(l, gestionesQ.data ?? []), orden) : []
  const resumen = l ? resumenDe(filas, l.abierta_el) : null
  const porEstado = cuentaPorEstado(filas)

  const hecho = (frase: string, aRecibos = false) => {
    setAviso(frase)
    setAvisoARecibos(aRecibos)
    void qc.invalidateQueries({ queryKey: ['crm', 'cobranza', 'gestiones', tareaId] })
    void qc.invalidateQueries({ queryKey: ['crm', 'cobranza', 'lista', tareaId] })
  }
  const alternar = (id: string) => setAbiertas((a) => { const n = new Set(a); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const abrirArchivo = async (ruta: string, nombre: string) => {
    try { window.open(await enlaceJustificante(ruta, nombre), '_blank', 'noopener') }
    catch (e) { setAvisoARecibos(false); setAviso(`No se ha podido abrir «${nombre}»: ${(e as Error).message}`) }
  }

  const actualizar = async () => {
    setAviso(null)
    setAvisoARecibos(false)
    await gestionesQ.refetch()
    const r = await listaQ.refetch()
    if (r.error) setAviso(`No se ha podido actualizar: ${r.error.message}`)
    else if (r.data) {
      const f = filasDeLista(r.data, gestionesQ.data ?? [])
      setAviso(`Lista al día: ${resumenDe(f, r.data.abierta_el).frase}.`)
    }
  }

  return (
    <section className="cbz" aria-label="Cobranza">
      <header className="cbz-cabecera">
        <span className="cbz-icono"><Wallet size={16} /></span>
        <div>
          <h3>Cobranza de {mesEnPalabras(mes)}</h3>
          {l && (l.sin_responsable
            ? <p className="cbz-gris" data-testid="cobranza-sin-responsable">Clientes con deuda que no tienen responsable · {l.cartera} {l.cartera === 1 ? 'cliente' : 'clientes'}. Asigna a cada uno quién lo lleva y pasará a su cartera.</p>
            : <p className="cbz-gris">Cartera de {l.responsable ?? 'sin nombre'} · {l.cartera} {l.cartera === 1 ? 'cliente' : 'clientes'} en cartera</p>)}
        </div>
        <button className="cbz-boton" onClick={() => void actualizar()} disabled={listaQ.isFetching} aria-label="Actualizar la lista">
          <RefreshCw size={14} className={listaQ.isFetching ? 'cbz-gira' : undefined} />Actualizar
        </button>
      </header>

      {listaQ.isLoading && (
        <div className="cbz-cargando" aria-busy="true">
          <span className="cbz-hueso cbz-hueso-ancho" /><span className="cbz-hueso" /><span className="cbz-hueso" />
        </div>
      )}
      {listaQ.isError && !l && <p className="cbz-error" role="alert">No se ha podido leer la lista: {(listaQ.error as Error).message}</p>}

      {l && resumen && (
        <>
          <p className="cbz-resumen" data-testid="cobranza-resumen">{resumen.frase}</p>
          <p className="cbz-origen"><Info size={13} />{ORIGEN_DEUDA}</p>
          {aviso && (
            <p className="cbz-aviso" role="status">
              {aviso}
              {avisoARecibos && <> <Link to={rutaRecibosCobros()} data-testid="cobranza-aviso-recibos">Ir a Recibos y cobros</Link></>}
            </p>
          )}

          {filas.length === 0 ? (
            <p className="cbz-vacio">Ningún cliente de esta cartera debe nada ahora mismo.</p>
          ) : (
            <>
              <div className="cbz-barra">
                <div className="cbz-formas" role="group" aria-label="Ordenar">
                  <button aria-pressed={orden === 'importe'} onClick={() => setOrden('importe')}>Por importe</button>
                  <button aria-pressed={orden === 'antiguedad'} onClick={() => setOrden('antiguedad')}>Por antigüedad</button>
                </div>
                <div className="cbz-cuentas">
                  {ESTADOS_EN_ORDEN.filter((e) => porEstado[e] > 0).map((e) => (
                    <span key={e} className="cbz-estado" data-estado={e}>{ESTADO_EN_PALABRAS[e]} <b>{porEstado[e]}</b></span>
                  ))}
                </div>
              </div>
              <ul className="cbz-lista" data-testid="cobranza-lista">
                {filas.map((f) => (
                  <li key={f.partyId} className="cbz-fila" data-estado={f.estado} data-testid="cobranza-fila">
                    <div className="cbz-linea">
                      <Link className="cbz-cliente" to={rutaConta(`crm/clientes/${f.partyId}`)}>{f.nombre}</Link>
                      {l?.sin_responsable && (
                        <Link className="cbz-boton" to={rutaConta(`crm/clientes/${f.partyId}`)} data-testid="cobranza-asignar-responsable"
                          title="Abre la ficha: en «Quién lo lleva» eliges su responsable">Asignar responsable</Link>
                      )}
                      <span className="cbz-importe">
                        {f.estado === 'cobrado' ? euros(f.cobradoCent) : euros(f.debeCent)}
                      </span>
                      {f.estado !== 'cobrado' && f.estado !== 'a_suspension' && (
                        <button className="cbz-boton cbz-reclamar" onClick={() => setGestionando({ accion: 'reclamar', fila: f })}
                          aria-label={`Reclamar a ${f.nombre}`} data-testid="cobranza-reclamar">
                          <Mail size={14} />Reclamar
                        </button>
                      )}
                      {f.estado !== 'cobrado' && <MenuGestion fila={f} alElegir={(accion) => setGestionando({ accion, fila: f })} />}
                    </div>
                    <div className="cbz-datos">
                      <span className="cbz-estado" data-estado={f.estado}>{ESTADO_EN_PALABRAS[f.estado]}</span>
                      {f.promesa && (f.estado !== 'cobrado' || f.promesa.estado === 'cumplida') && (
                        <span className="cbz-marca" data-promesa={f.promesa.estado} data-tono={f.promesa.estado === 'incumplida' ? 'falta' : undefined}
                          data-testid="cobranza-promesa">{f.promesa.texto}</span>
                      )}
                      {f.estado === 'justificante' && <span className="cbz-marca">Pendiente de banco</span>}
                      {f.confirmadoEl && f.estado !== 'cobrado' && <span className="cbz-marca">Cobro confirmado el {f.confirmadoEl}</span>}
                      {f.estado === 'cobrado'
                        ? <span>Cobrado el {f.cobradoEl?.slice(8, 10)}/{f.cobradoEl?.slice(5, 7)}</span>
                        : <span>{antiguedad(f.dias)} · {f.cuotas} {f.cuotas === 1 ? 'cuota' : 'cuotas'}</span>}
                      <span>{f.carta}</span>
                    </div>
                    {f.estado === 'a_suspension' && (
                      <div className="cbz-suspension" data-testid="cobranza-suspension">
                        <span>Propuesta de suspensión{f.propuestaSuspensionDesde ? ` desde el ${f.propuestaSuspensionDesde}` : ''}. Se decide en Recibos y cobros: aquí no se suspende nada.</span>
                        <Link className="cbz-boton" to={rutaRecibosCobros()} data-testid="cobranza-ir-suspension">
                          <ExternalLink size={14} />{textoIrARecibos(f.nombre)}
                        </Link>
                      </div>
                    )}
                    <p className="cbz-gestion" data-testid="cobranza-ultima">{f.gestion ?? 'Sin gestiones, notas ni llamadas.'}</p>
                    {f.historial.length > 0 && (
                      <>
                        <button className="cbz-historial-boton" aria-expanded={abiertas.has(f.partyId)} onClick={() => alternar(f.partyId)}>
                          <ChevronDown size={13} />Historial de gestiones ({f.historial.length})
                        </button>
                        {abiertas.has(f.partyId) && (
                          <ol className="cbz-historial" data-testid="cobranza-historial">
                            {f.historial.map((g) => (
                              <li key={g.id}>
                                <span>{textoDeGestionApuntada(g)}</span>
                                {f.promesas[g.id] && (
                                  <span className="cbz-marca" data-promesa={f.promesas[g.id].estado} data-testid="cobranza-promesa-historial">{f.promesas[g.id].texto}</span>
                                )}
                                <span className="cbz-autor">{g.autor ?? 'Sin nombre'} · {diaDeMadrid(g.at).split('-').reverse().join('/')}</span>
                                {g.archivo && (
                                  <button className="cbz-archivo" onClick={() => void abrirArchivo(g.archivo!.ruta, g.archivo!.nombre)}>
                                    <Paperclip size={12} />{g.archivo.nombre}
                                  </button>
                                )}
                              </li>
                            ))}
                          </ol>
                        )}
                      </>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
      {gestionando?.accion === 'reclamar' && l && (
        <DialogoReclamar fila={gestionando.fila} tareaId={tareaId} hoy={l.hoy}
          alCerrar={() => setGestionando(null)} alHecho={hecho} />
      )}
      {gestionando?.accion === 'llamada_guiada' && l && (
        <DialogoLlamada fila={gestionando.fila} tareaId={tareaId} hoy={l.hoy}
          alCerrar={() => setGestionando(null)} alHecho={hecho} />
      )}
      {gestionando && gestionando.accion !== 'reclamar' && gestionando.accion !== 'llamada_guiada' && (
        <DialogoGestion accion={gestionando.accion} fila={gestionando.fila} cuenta={cuenta} tareaId={tareaId}
          alCerrar={() => setGestionando(null)} alHecho={hecho} />
      )}
    </section>
  )
}
