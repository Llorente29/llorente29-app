// src/modules/conta/inicio/piel/InicioPiel.tsx
//
// D4b · El «Inicio» de Contabilidad con el aspecto nuevo (v0_inicio y la maqueta «Inicio de Contabilidad», 06/12). Solo
// sale dentro de una ventana del núcleo con el aspecto nuevo (EnPielNueva); si no, el Inicio de hoy, tal cual.
//
// De serie, completo y útil (regla de Julio, 06/12 13:41): el estado del año mes a mes, lo pendiente de ti (cada línea con
// su botón a su ventana), los últimos asientos, los bancos por conciliar y el IVA del trimestre. «Personalizar», discreto:
// las tarjetas se quitan y se añaden, se ordenan arrastrando (o con las flechas), cambian de tamaño, y se guardan para
// esta persona (useConfigInicio); «Restablecer estándar» vuelve a lo de serie.
//
// Cada cifra sale de lo que ya se lee en otro sitio (y lo dice su pie): nada inventado. Lo que no se ha podido leer dice
// que no se ha podido, con «Reintentar»; nunca un 0.

import { useMemo, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Check, FilePlus2, Plus } from 'lucide-react'
import {
  rutaAsiento, rutaBancos, rutaCompras, rutaDocumentos, rutaImpuestos, rutaLibroDiario, rutaNuevoAsiento, rutaRecibidaAMano, rutaTerceros,
} from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { useCuentasMenu } from '@/modules/conta/marco/useCuentasMenu'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { trimestreDe } from '@/modules/conta/lib/inicio'
import { nombreMes } from '@/modules/conta/lib/diario'
import { leerCierres, leerEjercicios } from '@/modules/conta/services/diarioService'
import { ivaDelTrimestre } from '@/modules/conta/services/inicioService'
import { leerSaldoBancos, leerSaldosTerceros } from '@/modules/conta/services/cifrasService'
import { cifrasTerceros } from '@/modules/conta/lib/cifrasLibro'
import { useImpuestoEmpresa } from '@/modules/conta/hooks/useImpuestoEmpresa'
import { formatoImporte as cifra } from '@/modules/conta/nucleo/piezas/logica'
import { fechaVista } from '@/modules/conta/nucleo/ficha/teclas'
import { Boton } from '@/modules/conta/piel/piezas'
import { CATALOGO, estadoDelAnio, fraseDelAnio, mesesDelEjercicio, type IdTarjeta, type MesDelAnio } from './inicioPiel'
import { origenCorto, porRevisarPorMes, ultimosAsientos } from './servicioInicioPiel'
import { Fallo, Leyendo, MarcoInicio, Tarjeta } from '../marco/MarcoInicio'
import { veces } from '../marco/configInicio'

/** `avisos`: los del Inicio de hoy que interrumpen (alta a medias, traer de Diez o de ERP10, la factura de comisión que falta). */
export default function InicioPiel({ avisos }: { avisos?: ReactNode }) {
  const { accountId } = useCuentaConta()
  const { activa } = useEmpresas()
  const navegar = useNavigate()
  const hoy = hoyEnMadrid()

  // El año: el ejercicio de hoy, sus cierres y lo que queda por revisar en cada mes.
  const companyId = activa?.id ?? null
  const ejercicios = useLeer(accountId && companyId ? () => leerEjercicios(accountId, companyId) : null, `${accountId}:${companyId}:ejercicios`)
  const ejercicio = (ejercicios.datos ?? []).find((e) => hoy >= e.inicio && hoy <= e.fin) ?? null
  const cierres = useLeer(accountId && companyId ? () => leerCierres(accountId, companyId) : null, `${accountId}:${companyId}:cierres`)
  const revisar = useLeer(accountId && companyId && ejercicio ? () => porRevisarPorMes(accountId, companyId, ejercicio.inicio, ejercicio.fin) : null, `${accountId}:${companyId}:${ejercicio?.id}:revisar`)
  const meses = useMemo(() => (ejercicio && cierres.datos && revisar.datos ? estadoDelAnio(mesesDelEjercicio(ejercicio.inicio, ejercicio.fin), hoy, cierres.datos, revisar.datos) : null),
    [ejercicio, cierres.datos, revisar.datos, hoy])

  if (!accountId || !activa || !companyId) return <div className="ip"><p className="ip-nada">Elige una empresa para ver su Inicio.</p></div>

  const contenido = (id: IdTarjeta): ReactNode => {
    switch (id) {
      case 'anio': return <TarjetaAnio meses={meses} codigo={ejercicio?.code ?? null} fallo={ejercicios.error ?? cierres.error ?? revisar.error} sinEjercicio={!!ejercicios.datos && !ejercicio}
        reintentar={() => { ejercicios.recargar(); cierres.recargar(); revisar.recargar() }} alAbrir={() => navegar(rutaLibroDiario('revisar'))} />
      case 'pendiente': return <TarjetaPendiente ir={navegar} />
      case 'asientos': return <TarjetaAsientos accountId={accountId} companyId={companyId} ir={navegar} />
      case 'bancos': return <TarjetaBancos companyId={companyId} hoy={hoy} ir={navegar} />
      case 'iva': return <TarjetaIva accountId={accountId} companyId={companyId} hoy={hoy} ir={navegar} />
      case 'saldos': return <TarjetaSaldos companyId={companyId} hoy={hoy} ir={navegar} />
    }
  }

  return (
    <MarcoInicio clave="conta" modulo="Contabilidad" catalogo={CATALOGO} contenido={contenido} avisos={avisos}
      frase={meses ? fraseDelAnio(meses, hoy, nombreMes) : null} pie={ejercicio ? `ejercicio ${ejercicio.code}` : null}
      acciones={<>
        <Link className="pl-boton" to={rutaRecibidaAMano()}><FilePlus2 />Nueva factura recibida</Link>
        <Link className="pl-boton" data-tipo="primario" to={rutaNuevoAsiento()}><Plus />Nuevo asiento</Link>
      </>} />
  )
}

// ── Las tarjetas ─────────────────────────────────────────────────────────────────────────────────────────────────────

function TarjetaAnio({ meses, codigo, fallo, sinEjercicio, reintentar, alAbrir }: {
  meses: MesDelAnio[] | null; codigo: string | null; fallo: string | null; sinEjercicio: boolean; reintentar: () => void; alAbrir: () => void
}) {
  return (
    <Tarjeta titulo={`Estado del ejercicio${codigo ? ` ${codigo}` : ''}`}
      nota={<span className="ip-leyenda"><i data-e="cerrado" />Cerrado<i data-e="revisar" />Por revisar<i data-e="curso" />En curso</span>}>
      {fallo ? <Fallo texto={fallo} reintentar={reintentar} />
        : sinEjercicio ? <p className="ip-nada">No hay ejercicio abierto con el día de hoy.</p>
          : !meses ? <Leyendo />
            : (
              <ol className="ip-meses">
                {meses.map((m) => (
                  <li key={m.mes} data-e={m.estado} data-revisar={m.porRevisar > 0 ? 'si' : undefined} title={`${m.corto}: ${m.detalle}`}>
                    {m.porRevisar > 0
                      ? <button type="button" onClick={alAbrir} title={`${m.corto}: ${m.detalle}. Abre los asientos por revisar`}><i /><b>{m.corto}</b><small>{m.texto}</small></button>
                      : <span><i /><b>{m.corto}</b><small>{m.texto}</small></span>}
                  </li>
                ))}
              </ol>
            )}
    </Tarjeta>
  )
}

/** Lo pendiente: lo de los globos de la cinta (conta_pendientes, useCuentasMenu), cada cosa con su botón a su ventana. */
function TarjetaPendiente({ ir }: { ir: (ruta: string) => void }) {
  const c = useCuentasMenu()
  const n = (k: string): number | null | undefined => (k in c ? c[k] ?? null : undefined)
  const lineas = [
    { id: 'recibidas', titulo: (x: number) => `${veces(x, 'factura recibida', 'facturas recibidas')} por revisar`, apoyo: 'Leídas por Sumied: una detrás de otra', boton: 'Revisar', ruta: rutaDocumentos('por-revisar') },
    { id: 'aclarar', titulo: (x: number) => `${veces(x, 'factura recibida', 'facturas recibidas')} por aclarar`, apoyo: 'Les falta el proveedor o un dato', boton: 'Aclarar', ruta: rutaDocumentos('por-aclarar') },
    { id: 'compras', titulo: (x: number) => `${veces(x, 'documento de compras', 'documentos de compras')} por mirar`, apoyo: 'Albaranes y documentos sin decidir', boton: 'Mirar', ruta: rutaCompras() },
    { id: 'libros', titulo: (x: number) => `${veces(x, 'asiento propuesto', 'asientos propuestos')} por revisar`, apoyo: 'Preparados por Sumied: los validas tú', boton: 'Revisar', ruta: rutaLibroDiario('revisar') },
    { id: 'bancos', titulo: (x: number) => `${veces(x, 'movimiento del banco', 'movimientos del banco')} por decidir`, apoyo: 'Para confirmar o aclarar', boton: 'Conciliar', ruta: rutaBancos() },
    { id: 'terceros', titulo: (x: number) => `${veces(x, 'cliente o proveedor', 'clientes o proveedores')} por revisar`, apoyo: 'Cuentas traídas sin revisar', boton: 'Revisar', ruta: rutaTerceros() },
  ]
  const contando = lineas.some((l) => n(l.id) === undefined)
  const sinContar = lineas.filter((l) => n(l.id) === null)
  const con = lineas.filter((l) => (n(l.id) ?? 0) > 0)
  const total = con.reduce((s, l) => s + (n(l.id) ?? 0), 0)
  return (
    <Tarjeta titulo="Pendiente de ti" nota={contando ? '…' : veces(con.length, 'tarea', 'tareas')}
      pie={sinContar.length > 0 ? <span className="ip-gris">No he podido contar {sinContar.length === 1 ? 'una parte' : `${sinContar.length} partes`}: va con «—».</span> : total > 0 ? <span className="ip-gris">Lo mismo que los globos de la cinta</span> : undefined}>
      {contando && con.length === 0 ? <Leyendo />
        : con.length === 0 && sinContar.length === 0 ? <p className="ip-al-dia"><Check aria-hidden="true" />Nada pendiente. Todo al día.</p>
          : (
            <ul className="ip-lineas">
              {con.map((l) => (
                <li key={l.id}>
                  <span className="ip-num">{(n(l.id) ?? 0).toLocaleString('es-ES')}</span>
                  <span className="ip-linea-texto"><b>{l.titulo(n(l.id) ?? 0)}</b><small>{l.apoyo}</small></span>
                  <Boton onClick={() => ir(l.ruta)}>{l.boton}</Boton>
                </li>
              ))}
              {sinContar.map((l) => (
                <li key={l.id}><span className="ip-num">—</span><span className="ip-linea-texto"><b>{l.titulo(2).replace(/^2 /, '')}</b><small>No se ha podido contar</small></span><Boton onClick={() => ir(l.ruta)}>Abrir</Boton></li>
              ))}
            </ul>
          )}
    </Tarjeta>
  )
}

function TarjetaAsientos({ accountId, companyId, ir }: { accountId: string; companyId: string; ir: (ruta: string) => void }) {
  const r = useLeer(() => ultimosAsientos(accountId, companyId), `${accountId}:${companyId}:ultimos`)
  return (
    <Tarjeta titulo="Últimos asientos" accion={<Link className="ip-enlace" to={rutaLibroDiario()}>Ver diario</Link>}>
      {r.error ? <Fallo texto={r.error} reintentar={r.recargar} />
        : !r.datos ? <Leyendo />
          : r.datos.length === 0 ? <p className="ip-nada">Aún no hay asientos contabilizados.</p>
            : (
              <table className="ip-tabla" aria-label="Últimos asientos">
                <thead><tr><th scope="col">Nº</th><th scope="col">Fecha</th><th scope="col">Concepto</th><th scope="col" data-numero="si">Debe</th><th scope="col" data-numero="si">Haber</th></tr></thead>
                <tbody>
                  {r.datos.map((a) => (
                    <tr key={a.id} tabIndex={0} onDoubleClick={() => ir(rutaAsiento(a.id))} onKeyDown={(e) => { if (e.key === 'Enter') ir(rutaAsiento(a.id)) }}
                      title="Doble clic o Intro: abre el asiento">
                      <td data-mono="si">{a.numero !== null ? a.numero.toLocaleString('es-ES') : '—'}</td>
                      <td data-mono="si">{fechaVista(a.fecha).slice(0, 5)}</td>
                      <td className="ip-corta"><span title={a.concepto}>{a.concepto || 'sin concepto'}</span>{origenCorto(a.origen) && <em className="ip-etiqueta">{origenCorto(a.origen)}</em>}</td>
                      <td data-mono="si" data-numero="si">{cifra(a.importe)}</td>
                      <td data-mono="si" data-numero="si">{cifra(a.importe)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
    </Tarjeta>
  )
}

/** Bancos: lo mismo que Bancos (conta_saldo_bancos): el saldo del libro de cada 572 y lo que queda sin casar del extracto. */
function TarjetaBancos({ companyId, hoy, ir }: { companyId: string; hoy: string; ir: (ruta: string) => void }) {
  const r = useLeer(() => leerSaldoBancos(companyId, hoy), `${companyId}:${hoy}:bancos`)
  const filas = r.datos?.filas ?? []
  const total = Math.round(filas.reduce((s, f) => s + (f.libroValidado ?? 0) * 100, 0)) / 100
  const sinCasar = filas.reduce((s, f) => s + (f.sinCasarN ?? 0), 0)
  return (
    <Tarjeta titulo="Bancos por conciliar" nota={r.datos ? (sinCasar ? veces(sinCasar, 'movimiento sin casar', 'movimientos sin casar') : 'saldo según el libro') : undefined}
      pie={r.datos && filas.length > 0 ? <><span>Total en el libro <b className="ip-mono">{cifra(total)} €</b></span><button type="button" className="ip-enlace" onClick={() => ir(rutaBancos())}>Conciliar</button></> : undefined}>
      {r.error ? <Fallo texto={r.error} reintentar={r.recargar} />
        : !r.datos ? <Leyendo />
          : filas.length === 0 ? <p className="ip-nada">Aún no hay bancos en esta empresa. <button type="button" className="ip-enlace" onClick={() => ir(rutaBancos())}>Añadir un banco</button></p>
            : (
              <ul className="ip-bancos">
                {filas.map((f) => (
                  <li key={`${f.cuenta}:${f.nombre}`}>
                    <span className="ip-inicial" aria-hidden="true">{(f.nombre.trim()[0] ?? 'B').toUpperCase()}</span>
                    <span className="ip-linea-texto"><b>{f.nombre}</b><small className="ip-mono">{f.cuenta}{f.extractoHasta ? ` · extracto al ${fechaVista(f.extractoHasta).slice(0, 5)}` : ' · sin extracto'}</small></span>
                    <span className="ip-banco-cifras">
                      <b className="ip-mono">{f.libroValidado === null ? '—' : cifra(f.libroValidado)}</b>
                      {f.sinCasarN === null ? <small className="ip-gris">—</small> : f.sinCasarN > 0 ? <small className="ip-ambar">{f.sinCasarN.toLocaleString('es-ES')} sin casar</small> : <small className="ip-bien">al día</small>}
                    </span>
                  </li>
                ))}
              </ul>
            )}
    </Tarjeta>
  )
}

/** El IVA del trimestre: 477 − 472 de lo contabilizado hasta hoy (ivaDelTrimestre, el del Inicio de hoy). */
function TarjetaIva({ accountId, companyId, hoy, ir }: { accountId: string; companyId: string; hoy: string; ir: (ruta: string) => void }) {
  const mes = `${hoy.slice(0, 7)}-01`
  const r = useLeer(() => ivaDelTrimestre(accountId, companyId, mes, hoy), `${accountId}:${companyId}:${mes}:${hoy}:iva`)
  const imp = useImpuestoEmpresa(accountId, companyId)
  const t = trimestreDe(mes)
  const queT = `${t.nombre} de ${mes.slice(0, 4)}${t.hasta >= hoy ? ', hasta hoy' : ''}`
  return (
    <Tarjeta titulo={`${imp.nombre} del trimestre`} nota={queT}
      pie={<><span className="ip-gris">Con lo contabilizado: cuentas 477 y 472</span><button type="button" className="ip-enlace" onClick={() => ir(rutaImpuestos())}>Ver impuestos</button></>}>
      {r.error ? <Fallo texto={r.error} reintentar={r.recargar} />
        : !r.datos ? <Leyendo />
          : (
            <div className="ip-iva">
              <p><span>Repercutido (ventas)</span><b className="ip-mono">{cifra(r.datos.repercutido)}</b></p>
              <p><span>Soportado (compras)</span><b className="ip-mono">− {cifra(r.datos.soportado)}</b></p>
              <p className="ip-iva-total" data-tono={r.datos.aPagar > 0 ? 'pagar' : 'compensar'}>
                <span>{r.datos.aPagar > 0 ? 'A ingresar' : r.datos.aPagar < 0 ? 'A compensar' : 'Sin diferencia'}</span><b className="ip-mono">{cifra(Math.abs(r.datos.aPagar))} €</b>
              </p>
            </div>
          )}
    </Tarjeta>
  )
}

/** Te deben y debes: los saldos de 43 y de 40/41 del libro (conta_saldos_terceros, lo mismo que Contactos). */
function TarjetaSaldos({ companyId, hoy, ir }: { companyId: string; hoy: string; ir: (ruta: string) => void }) {
  const r = useLeer(() => leerSaldosTerceros(companyId, hoy), `${companyId}:${hoy}:terceros`)
  const c = r.datos ? cifrasTerceros(r.datos.filas) : null
  return (
    <Tarjeta titulo="Te deben y debes" nota="según el libro, a hoy" pie={<><span className="ip-gris">Cuentas 43 y 40/41</span><button type="button" className="ip-enlace" onClick={() => ir(rutaTerceros())}>Ver clientes y proveedores</button></>}>
      {r.error ? <Fallo texto={r.error} reintentar={r.recargar} />
        : !c ? <Leyendo />
          : (
            <div className="ip-iva">
              <p><span>Te deben los clientes</span><b className="ip-mono">{cifra(c.teDeben)}</b></p>
              <p><span>Debes a proveedores y acreedores</span><b className="ip-mono">{cifra(c.debes)}</b></p>
            </div>
          )}
    </Tarjeta>
  )
}
