// src/modules/conta/crm/clientes/ficha/notaDeCargo/PanelNota.tsx
//
// NC1 · Los paneles laterales de «Próximo cobro» y «Paga al mes» de la ficha: una hoja a la derecha con la ficha detrás
// (como el «Upcoming invoice» de Stripe). SOLO LECTURA: no prepara, no emite y no cobra nada.
//   · Próximo cobro: la nota de cargo del mes del próximo cargo, preparada (conta_recibo) o ESTIMADA con el núcleo del
//     servidor, con sus líneas y su origen, base, IVA, retención y total, el día de cargo, el estado, el número, los
//     cambios con su porqué y los avisos (suscripción antigua viva, doble cobro, devoluciones).
//   · Paga al mes: el total de la última nota de cargo y la última factura emitida (Sumied o, si no hay, Cegid).
// Se pinta dentro de la piel del CRM (sus tokens dan el claro y el oscuro).
import { useEffect, useRef, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarClock, ExternalLink, FileText, Info, Minus, Plus, Sparkles, UserRound, X } from 'lucide-react'
import { Chip, type TonoChip } from '@/modules/conta/crm/piel/Piel'
import { rutaFacturaVenta } from '@/config/navegacion'
import { facturasDe } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { useCobrosFicha } from '@/modules/conta/crm/clientes/ficha/datosCobrosFicha'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import { ORIGEN_EN_PALABRAS, ultimaFactura, type AvisoNota, type NotaPanel, type OrigenLinea, type Tono } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'
import type { NotaDeEmpresa } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota'
import './notaDeCargo.css'

const TONO: Record<Tono, TonoChip> = { bien: 'verde', aviso: 'ambar', mal: 'rojo', neutro: 'gris' }
const TONO_ORIGEN: Record<OrigenLinea, TonoChip> = { cuota: 'azul', suelto: 'cielo', laboral: 'violeta' }

function Hoja({ titulo, antetitulo, alCerrar, children, pie }: { titulo: string; antetitulo: string; alCerrar: () => void; children: ReactNode; pie?: ReactNode }) {
  const cerrar = useRef<HTMLButtonElement | null>(null)
  useEffect(() => {
    cerrar.current?.focus()
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') alCerrar() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [alCerrar])
  return (
    <div className="nc-velo" onMouseDown={(e) => { if (e.target === e.currentTarget) alCerrar() }}>
      <aside className="nc-hoja" role="dialog" aria-modal="true" aria-label={titulo}>
        <header className="nc-cabecera">
          <div className="nc-cabecera-textos">
            <div className="nc-antetitulo">{antetitulo}</div>
            <h2 className="nc-titulo">{titulo}</h2>
          </div>
          <button ref={cerrar} className="nc-cerrar" aria-label="Cerrar el panel" onClick={alCerrar}><X size={18} aria-hidden /></button>
        </header>
        <div className="nc-cuerpo">{children}</div>
        {pie && <footer className="nc-pie">{pie}</footer>}
      </aside>
    </div>
  )
}

function Avisos({ avisos }: { avisos: AvisoNota[] }) {
  if (!avisos.length) return null
  return (
    <div className="nc-avisos">
      {avisos.map((a) => (
        <div key={a.id} className={`nc-aviso nc-aviso-${a.tono}`} role={a.tono === 'rojo' ? 'alert' : 'status'}>
          <AlertTriangle size={15} aria-hidden />
          <div><b>{a.titulo}</b><p>{a.texto}</p></div>
        </div>
      ))}
    </div>
  )
}

const ICONO_CAMBIO: Record<string, typeof Plus> = { alta: Plus, linea_nueva: Plus, cliente_nuevo: Sparkles, baja: Minus, linea_quitada: Minus }

function Nota({ n, avisos }: { n: NotaPanel; avisos: AvisoNota[] }) {
  const estimada = n.modo === 'estimada'
  return (
    <>
      <section className="nc-heroe" aria-label="Total a cobrar">
        <div className="nc-insignias">
          {estimada ? <Chip tono="ambar" icono={Sparkles}>Estimada</Chip> : n.estado && <Chip tono={TONO[n.estado.tono]}>{n.estado.texto}</Chip>}
          {n.numero && <span className="nc-numero">{n.numero}</span>}
        </div>
        <div className={`nc-total${n.cifras ? '' : ' nc-total-parado'}`}>{n.cifras ? n.cifras.total : 'Sin total'}</div>
        <div className="nc-total-sub">
          <CalendarClock size={14} aria-hidden />
          <span>Se carga el <b>{n.cargo.texto}</b>{n.anterior ? <> · <span className="nc-tenue">{n.anterior}</span></> : null}</span>
        </div>
        {estimada && <div className="nc-marca"><Info size={14} aria-hidden /><span>{n.marca}. Calculada con las mismas reglas que el cobro; no se ha guardado nada.</span></div>}
        {!estimada && <div className="nc-marca nc-marca-real"><FileText size={14} aria-hidden /><span>{n.marca}</span></div>}
      </section>

      <Avisos avisos={avisos} />
      {n.parado.length > 0 && (
        <div className="nc-aviso nc-aviso-rojo" role="alert">
          <AlertTriangle size={15} aria-hidden />
          <div><b>Parada: no se cobra así</b><p>{n.parado.join('. ')}.</p></div>
        </div>
      )}
      {n.pideClic && (
        <div className="nc-aviso nc-aviso-ambar" role="status">
          <AlertTriangle size={15} aria-hidden />
          <div><b>{n.pideClic.texto}</b><p>{n.pideClic.detalle} No se aprueba en lote: hay que mirarla y pulsar «Lo he mirado, aprobar».</p></div>
        </div>
      )}

      <section className="nc-bloque" aria-label="Líneas de la nota">
        <h3 className="nc-bloque-titulo">Líneas</h3>
        <table className="nc-tabla">
          <thead><tr><th scope="col">Concepto</th><th scope="col" className="nc-der">Importe</th></tr></thead>
          <tbody>
            {n.lineas.map((l) => (
              <tr key={l.clave}>
                <td>
                  <div className="nc-concepto"><span className="nc-concepto-texto">{l.texto}</span><Chip tono={TONO_ORIGEN[l.origen]}>{ORIGEN_EN_PALABRAS[l.origen]}</Chip></div>
                  {l.cuenta && <div className="nc-cuenta">{l.cuenta}</div>}
                  {l.trabajadores.length > 0 && (
                    <ul className="nc-trabajadores" aria-label={`Trabajadores (${l.trabajadores.length})`}>
                      {l.trabajadores.map((t) => <li key={t.nombre}><UserRound size={12} aria-hidden /><span>{t.nombre}{t.alta ? <span className="nc-tenue"> · alta el {t.alta}</span> : null}</span></li>)}
                    </ul>
                  )}
                </td>
                <td className={`nc-der nc-importe${l.sinPrecio ? ' nc-sin-precio' : ''}`}>{l.importe}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {n.cifras ? (
          <dl className="nc-suma">
            <div><dt>Base imponible</dt><dd>{n.cifras.base}</dd></div>
            <div><dt>IVA</dt><dd>{n.cifras.iva}</dd></div>
            {n.cifras.retencion && <div><dt>Retención</dt><dd>{n.cifras.retencion}</dd></div>}
            <div className="nc-suma-total"><dt>Total a cobrar</dt><dd>{n.cifras.total}</dd></div>
          </dl>
        ) : <p className="nc-nota-parada">Sin precio, no se cobra a cero: mientras esté parada no hay base, IVA ni total.</p>}
      </section>

      <section className="nc-bloque" aria-label="Cambios frente al mes anterior">
        <h3 className="nc-bloque-titulo">Cambios frente al mes anterior</h3>
        {n.cambios.length === 0
          ? <p className="nc-tenue nc-sin-cambios">{n.anterior ? 'Igual que el mes pasado.' : 'Es su primera nota de cargo.'}</p>
          : (
            <ul className="nc-cambios">
              {n.cambios.map((c, i) => {
                const I = ICONO_CAMBIO[c.tipo] ?? (c.texto.includes('pasa de') ? ArrowUpRight : ArrowDownRight)
                return <li key={i}><span className={`nc-cambio-icono nc-cambio-${c.tipo}`}><I size={13} aria-hidden /></span><span>{c.texto}</span></li>
              })}
            </ul>
          )}
      </section>
    </>
  )
}

export function PanelProximoCobro({ ctx, alCerrar, ir }: { ctx: ContextoFicha; alCerrar: () => void; ir: (s: string) => void }) {
  const q = ctx.nota
  const d = q?.data
  const principal: NotaDeEmpresa | undefined = d?.porEmpresa[0]
  const titulo = principal ? `Nota de cargo de ${principal.proximo.hay ? principal.proximo.nota.mesTexto : principal.proximo.mesTexto}` : 'Nota de cargo'
  return (
    <Hoja antetitulo={`Próximo cobro · ${ctx.nombre}`} titulo={titulo} alCerrar={alCerrar}
      pie={<>
        <button className="nc-enlace" onClick={() => { alCerrar(); ir('contratado') }}>Ver lo contratado</button>
        <button className="nc-enlace" onClick={() => { alCerrar(); ir('cobros') }}>Cobros y facturas</button>
      </>}>
      {!q || q.isLoading ? <div className="nc-cargando" aria-busy="true">Leyendo la nota de cargo…</div> : null}
      {q?.isError && <p className="eq-error" role="alert">No se ha podido leer la nota de cargo: {(q.error as Error).message}</p>}
      {d && d.porEmpresa.length === 0 && <div className="nc-vacio"><b>Sin nota de cargo</b><p>No le cobra ninguna empresa del despacho por domiciliación.</p></div>}
      {d?.porEmpresa.map((e) => (
        <div key={e.empresaId} className="nc-empresa">
          {d.porEmpresa.length > 1 && <div className="nc-empresa-nombre">{e.empresa ?? 'Empresa sin nombre'}</div>}
          {e.proximo.hay
            ? <Nota n={e.proximo.nota} avisos={e.avisos} />
            : <><div className="nc-vacio"><b>{e.proximo.titulo} en {e.proximo.mesTexto}</b><p>{e.proximo.porque}</p></div><Avisos avisos={e.avisos} /></>}
          {d.porEmpresa.length === 1 && e.empresa && <p className="nc-emite">La emite <b>{e.empresa}</b>{e.empresa.endsWith('.') ? '' : '.'}</p>}
        </div>
      ))}
    </Hoja>
  )
}

export function PanelUltimaFactura({ ctx, alCerrar, ir }: { ctx: ContextoFicha; alCerrar: () => void; ir: (s: string) => void }) {
  const hoy = hoyEnMadrid()
  const extra = useCobrosFicha(ctx.cuenta, ctx.partyId, hoy)
  const d = ctx.nota?.data
  const f = extra.data && d ? ultimaFactura(facturasDe(extra.data.facturasCegid, extra.data.facturasSumied), d.notas,
    (ctx.paga.data?.cobros ?? []).map((c) => ({ factura: c.factura.texto, estado: c.estado, tono: c.tono }))) : null
  return (
    <Hoja antetitulo={`Paga al mes · ${ctx.nombre}`} titulo="Última factura emitida" alCerrar={alCerrar}
      pie={<button className="nc-enlace" onClick={() => { alCerrar(); ir('cobros') }}>Todas sus facturas</button>}>
      {d && (
        <section className="nc-heroe" aria-label="Lo que paga al mes">
          <div className="nc-insignias"><span className="nc-tenue">Última nota de cargo</span></div>
          <div className={`nc-total${d.cifraPaga.vacio ? ' nc-total-parado' : ''}`}>{d.cifraPaga.valor}</div>
          {d.cifraPaga.sub && <div className="nc-total-sub"><FileText size={14} aria-hidden /><span>{d.cifraPaga.sub}</span></div>}
        </section>
      )}
      {d && <Avisos avisos={d.porEmpresa.flatMap((e) => e.avisos).filter((a) => a.id !== 'doble')} />}
      {(extra.isLoading || !d) && !extra.isError && <div className="nc-cargando" aria-busy="true">Leyendo sus facturas…</div>}
      {extra.isError && <p className="eq-error" role="alert">No se han podido leer sus facturas: {(extra.error as Error).message}</p>}
      {extra.data && d && !f && <div className="nc-vacio"><b>Sin facturas emitidas</b><p>Ninguna factura de Sumied ni de Cegid en los últimos 12 meses.</p></div>}
      {f && (
        <section className="nc-factura" aria-label="Última factura">
          <div className="nc-factura-cabeza">
            <div><div className="nc-factura-numero">{f.numero}</div><div className="nc-tenue">{f.origen} · {f.fechaTexto}</div></div>
            <div className="nc-factura-importe">{f.importe}</div>
          </div>
          {f.conceptos && <p className="nc-cuenta">{f.conceptos}</p>}
          <dl className="nc-suma">
            <div><dt>Estado del cobro</dt><dd>{f.cobro ? <Chip tono={TONO[f.cobro.tono]}>{f.cobro.texto}</Chip> : <span className="nc-tenue">Sin cobro asociado</span>}</dd></div>
          </dl>
          {f.facturaId
            ? <Link className="nc-boton" to={rutaFacturaVenta(f.facturaId)}><ExternalLink size={14} aria-hidden />Abrir la factura</Link>
            : <p className="nc-tenue nc-sin-cambios">Factura de Cegid: no está en la app.</p>}
        </section>
      )}
    </Hoja>
  )
}
