// src/modules/conta/gestoria/r23h/DatosClientes.tsx
//
// R23h · «Datos de los clientes» (para QBO). La ficha de cada cliente en Sumied es la que manda; la primera vez se
// rellena comparando Bitrix24, Cegid y GoCardless. Arriba, cuántos están bien, cuántos se arreglan solos y cuántos hay
// que mirar; el botón «Aplicar los que se arreglan solos» (con su confirmación: cuántos datos y qué cambia); y los que hay
// que mirar, uno a uno, con lo que dice cada fuente, la propuesta y su porqué, para elegir o escribir y guardar en la
// ficha. Cada botón dice lo que ha hecho (regla 8). La lista de abajo enseña TODOS los clientes (regla 7): el estado
// ordena, no esconde. Solo pinta: el modelo es modelo.ts.
// R23h2 · «Aplicar» se pide y la base lo escribe en segundo plano, por tandas: aquí, la barra de avance (se sigue cada 2 s,
// también si se vuelve a la pantalla) y, al acabar, cuántos datos y fichas y lo que no se pudo, con su porqué. Si se para,
// «Seguir aplicando» lo retoma donde iba.
// R23m · En la ficha, «Juntar con…» (dos fichas del mismo cliente, en una; JuntarCon.tsx). Lo hecho sale arriba de la ficha,
// con «Deshacer». Los datos que no se escribieron porque «el NIF ya lo tiene otra ficha» llevan a su ficha, con eso abierto.

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  confirmacion, datosParaMirar, enMarcha, fuenteDeOpcion, lineaAvance, lineaResumen, NOMBRE_CAMPO, NOMBRE_FUENTE, opcionesDe, ORDEN_FUENTES, porcentaje,
  sePuedeSeguir, valorVisto,
  type AvanceAplicar, type Cliente, type Dato, type DatosClientes as Datos, type Estado,
} from './modelo'
import { CargarExcelQbo, type AccionesExcel } from '../r23k/CargarExcelQbo'
import { JuntarCon } from './JuntarCon'
import { fallaPorFichaRepetida, type AccionesJuntar, type Junta } from './juntar'

type Hecho = { ok: boolean; texto: string } | null
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const ETIQUETA: Record<Estado, string> = { bien: 'Bien', solo: 'Se arregla solo', mirar: 'Hay que mirarlo' }

export interface Acciones {
  /** Lo pide: la base lo escribe en segundo plano. Devuelve cómo va. */
  aplicar: (esperados: number) => Promise<AvanceAplicar>
  /** Cómo va lo pedido. */
  avance: () => Promise<AvanceAplicar>
  /** «Seguir aplicando» lo que se paró. */
  seguir: () => Promise<AvanceAplicar>
  guardar: (cliente: string, d: Dato, valor: string, fuente: string | null) => Promise<string>
  buscarCp: () => Promise<{ frase: string; quedan: number }>
  /** R23k · «Cargar las respuestas de QBO (Excel)». */
  excel?: AccionesExcel
  /** R23m · «Juntar con…»: dos fichas del mismo cliente, en una. */
  juntar?: AccionesJuntar
}

const CADA_MS = 2000

export function DatosClientes({ empresa, datos, acciones, alCambiar, puedeCambiar, avanceInicial = null }: {
  empresa: string
  datos: Datos
  acciones: Acciones
  /** Después de escribir algo: vuelve a leer. */
  alCambiar: () => void
  /** Administrador o encargado: los demás solo miran. */
  puedeCambiar: boolean
  /** Para las pruebas: cómo va lo pedido al abrir (si no, se lee). */
  avanceInicial?: AvanceAplicar | null
}) {
  const r = datos.resumen
  const linea = lineaResumen(r)
  const conf = confirmacion(datos)
  const [confirmando, setConfirmando] = useState(false)
  const [aplicando, setAplicando] = useState(false)
  const [hechoAplicar, setHechoAplicar] = useState<Hecho>(null)
  const [trabajo, setTrabajo] = useState<AvanceAplicar | null>(avanceInicial)
  const [seguir, setSeguir] = useState(false)
  const [buscando, setBuscando] = useState(false)
  const [hechoCp, setHechoCp] = useState<Hecho>(null)
  // R23m · La última junta: su frase arriba de la ficha, con «Deshacer».
  const [junta, setJunta] = useState<Junta | null>(null)
  const [deshaciendo, setDeshaciendo] = useState(false)
  const [hechoJunta, setHechoJunta] = useState<Hecho>(null)
  const aMirar = useMemo(() => datos.clientes.filter((c) => c.estado === 'mirar'), [datos.clientes])
  const [abierto, setAbierto] = useState<string | null>(null)
  const actual = datos.clientes.find((c) => c.partyId === abierto) ?? aMirar[0] ?? null
  const iMirar = actual ? aMirar.findIndex((c) => c.partyId === actual.partyId) : -1
  const sinCp = datos.clientes.filter((c) => c.datos.some((d) => d.campo === 'cp' && d.estado === 'mirar' && !d.propuesta && !d.ficha)).length

  // Lo pedido: al abrir, lo que hubiera en marcha o parado; mientras va, cada 2 s; al acabar, se vuelve a leer la lista.
  const acc = useRef(acciones)
  const cambio = useRef(alCambiar)
  useEffect(() => { acc.current = acciones; cambio.current = alCambiar })
  useEffect(() => {
    if (avanceInicial) return
    let vivo = true
    acc.current.avance().then((a) => { if (vivo && (enMarcha(a) || sePuedeSeguir(a))) setTrabajo(a) }).catch(() => undefined)
    return () => { vivo = false }
  }, [avanceInicial])
  const vigilando = enMarcha(trabajo)
  useEffect(() => {
    if (!vigilando) return
    const t = window.setInterval(() => {
      acc.current.avance().then((a) => {
        setTrabajo(a)
        if (!enMarcha(a)) cambio.current()
      }).catch(() => undefined)
    }, CADA_MS)
    return () => window.clearInterval(t)
  }, [vigilando])
  const aplicar = async () => {
    setAplicando(true); setHechoAplicar(null)
    try { setTrabajo(await acciones.aplicar(r.datosSolos)); setConfirmando(false) }
    catch (e) { setHechoAplicar({ ok: false, texto: `No se ha aplicado nada: ${msg(e)}` }) } finally { setAplicando(false) }
  }
  const seguirAplicando = async () => {
    setSeguir(true); setHechoAplicar(null)
    try { setTrabajo(await acciones.seguir()) }
    catch (e) { setHechoAplicar({ ok: false, texto: `No se ha podido seguir: ${msg(e)}` }) } finally { setSeguir(false) }
  }
  const fallos = trabajo?.fallos ?? []
  const alJuntar = (r: Junta) => {
    setJunta(r); setHechoJunta({ ok: true, texto: r.frase ?? 'Juntadas.' })
    if (r.queda?.id) setAbierto(r.queda.id)
    alCambiar()
  }
  const deshacerJunta = async () => {
    if (!junta?.union || !acciones.juntar) return
    setDeshaciendo(true)
    try { const t = await acciones.juntar.deshacer(junta.union); setJunta(null); setHechoJunta({ ok: true, texto: t }); alCambiar() }
    catch (e) { setHechoJunta({ ok: false, texto: `No se ha deshecho: ${msg(e)}` }) } finally { setDeshaciendo(false) }
  }
  // Los clientes cuyo NIF no se pudo escribir porque lo tiene otra ficha: su ficha se abre con «Juntar con…» ya abierto.
  const repetidas = new Set(fallos.filter((f) => f.partyId && fallaPorFichaRepetida(f.porque)).map((f) => f.partyId as string))
  const buscar = async () => {
    setBuscando(true); setHechoCp(null)
    try { const x = await acciones.buscarCp(); setHechoCp({ ok: true, texto: x.quedan ? `${x.frase} Quedan ${x.quedan}: vuelve a pulsar.` : x.frase }); alCambiar() }
    catch (e) { setHechoCp({ ok: false, texto: msg(e) }) } finally { setBuscando(false) }
  }

  return (
    <section className="r21 r23h" data-prueba="datos-clientes">
      <div className="r21-arriba"><span>Clientes › Datos de los clientes · {empresa}</span></div>
      <h1 className="r21-titulo" style={{ marginTop: 6 }}>Datos de los clientes</h1>
      <p className="r21-intro">La ficha de cada cliente en Sumied es la que manda: de ahí salen las facturas. Aquí se rellena comparando lo que dicen Bitrix24, Cegid y GoCardless.</p>

      <div className="r23h-resumen" data-prueba="resumen">
        <div className="r23h-cifra" data-tono="bien"><b>{r.bien.toLocaleString('es-ES')}</b><span>{linea.bien.replace(/^[\d.]+ /, '')}</span></div>
        <div className="r23h-cifra" data-tono="solo"><b>{r.solos.toLocaleString('es-ES')}</b><span>{linea.solos.replace(/^[\d.]+ /, '')}</span></div>
        <div className="r23h-cifra" data-tono="mirar"><b>{r.mirar.toLocaleString('es-ES')}</b><span>{linea.mirar.replace(/^[\d.]+ /, '')}</span></div>
      </div>
      <p className="r21-nota" data-prueba="resumen-frase">{linea.bien} · {linea.solos} · {linea.mirar}</p>

      {acciones.excel && puedeCambiar && (
        <CargarExcelQbo datos={datos} acciones={acciones.excel} alCambiar={alCambiar} abrirFicha={setAbierto} />
      )}

      <div className="r21-paso" style={{ marginTop: 16 }} data-prueba="aplicar">
        <h2>Aplicar los que se arreglan solos</h2>
        {!vigilando && <p className="r21-explica">{conf ? `${conf.titulo}. Son los datos que coinciden entre las fuentes o siguen las reglas aprobadas por Julio.` : 'Ahora no hay nada que se arregle solo.'}</p>}
        {conf && !confirmando && !vigilando && !sePuedeSeguir(trabajo) && puedeCambiar && (
          <div className="r21-botones"><button type="button" className="r21-boton" onClick={() => { setConfirmando(true); setHechoAplicar(null); setTrabajo(null) }}>Aplicar los que se arreglan solos</button></div>
        )}
        {conf && confirmando && !vigilando && (
          <div className="r23h-confirmar" role="dialog" aria-label="Confirmar" data-prueba="confirmar">
            <div className="r23h-confirmar-titulo">{conf.titulo}:</div>
            <ul>{conf.lineas.map((l) => <li key={l}>{l}</li>)}</ul>
            <p className="r21-nota">{conf.aviso}</p>
            <div className="r21-botones">
              <button type="button" className="r21-boton" disabled={aplicando} onClick={() => void aplicar()}>{aplicando ? 'Pidiéndolo…' : `Sí, aplicar los ${r.datosSolos.toLocaleString('es-ES')}`}</button>
              <button type="button" className="r21-boton" data-tipo="otro" disabled={aplicando} onClick={() => setConfirmando(false)}>Cancelar</button>
            </div>
          </div>
        )}
        {trabajo && trabajo.estado !== 'nada' && (
          <div className="r23h-avance" data-estado={trabajo.estado} data-prueba="avance-aplicar">
            {(vigilando || trabajo.estado === 'hecho') && (
              <div className="r23h-avance-barra" role="progressbar" aria-label="Aplicando los datos en las fichas" aria-valuemin={0} aria-valuemax={100} aria-valuenow={porcentaje(trabajo)}>
                <span style={{ width: `${porcentaje(trabajo)}%` }} />
              </div>
            )}
            <p className="r21-frase" data-tono={trabajo.estado === 'fallo' ? 'mal' : trabajo.estado === 'hecho' ? 'bien' : undefined}
              role={trabajo.estado === 'fallo' ? 'alert' : 'status'} data-prueba="linea-avance">{lineaAvance(trabajo)}</p>
            {sePuedeSeguir(trabajo) && puedeCambiar && (
              <div className="r21-botones"><button type="button" className="r21-boton" disabled={seguir} onClick={() => void seguirAplicando()}>{seguir ? 'Pidiéndolo…' : 'Seguir aplicando'}</button></div>
            )}
          </div>
        )}
        {hechoAplicar && <p className="r21-frase" data-tono={hechoAplicar.ok ? 'bien' : 'mal'} role={hechoAplicar.ok ? 'status' : 'alert'}>{hechoAplicar.texto}</p>}
        {fallos.length > 0 && (
          <div data-prueba="fallos">
            <p className="r21-nota" style={{ marginTop: 10 }}>{fallos.length === 1 ? 'Este dato no se ha escrito:' : `Estos ${fallos.length.toLocaleString('es-ES')} datos no se han escrito:`}</p>
            <ul className="r21-falta">{fallos.map((f, i) => (
              <li key={i}>
                {f.partyId ? <button type="button" className="r23h-enlace" onClick={() => { setAbierto(f.partyId!); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>{f.nombre}</button> : f.nombre}
                {' · '}{NOMBRE_CAMPO[f.campo as Dato['campo']] ?? f.campo}: {f.porque}
                {f.partyId && fallaPorFichaRepetida(f.porque) && puedeCambiar && acciones.juntar && (
                  <> <button type="button" className="r23h-enlace" onClick={() => setAbierto(f.partyId!)}>Juntar con la otra ficha</button></>
                )}
              </li>))}</ul>
          </div>
        )}
      </div>

      <div className="r21-paso" style={{ marginTop: 12 }} data-prueba="buscar-cp">
        <h2>Códigos postales que faltan</h2>
        <p className="r21-explica">{sinCp
          ? `${sinCp.toLocaleString('es-ES')} ${sinCp === 1 ? 'cliente tiene' : 'clientes tienen'} calle pero ningún código postal. Sumied puede preguntarlo al callejero oficial (CartoCiudad, del Instituto Geográfico Nacional). Lo que conteste sale como propuesta: lo confirmas tú, uno a uno.`
          : 'No hay ningún cliente con calle y sin código postal por buscar.'}</p>
        {sinCp > 0 && puedeCambiar && <div className="r21-botones"><button type="button" className="r21-boton" data-tipo="otro" disabled={buscando} onClick={() => void buscar()}>{buscando ? 'Buscando…' : 'Buscar los códigos postales'}</button></div>}
        {hechoCp && <p className="r21-frase" data-tono={hechoCp.ok ? 'bien' : 'mal'} role={hechoCp.ok ? 'status' : 'alert'}>{hechoCp.texto}</p>}
      </div>

      {hechoJunta && (
        <div className="r23m-hecho" data-tono={hechoJunta.ok ? 'bien' : 'mal'} role={hechoJunta.ok ? 'status' : 'alert'} data-prueba="juntar-hecho">
          <span>{hechoJunta.texto}</span>
          {hechoJunta.ok && junta?.union && puedeCambiar && (
            <button type="button" className="r21-accion" disabled={deshaciendo} onClick={() => void deshacerJunta()}>{deshaciendo ? 'Deshaciendo…' : 'Deshacer'}</button>
          )}
        </div>
      )}

      {actual && (
        <FichaAMirar key={actual.partyId} c={actual} puedeCambiar={puedeCambiar} posicion={iMirar >= 0 ? { i: iMirar, de: aMirar.length } : null}
          juntar={puedeCambiar && acciones.juntar ? acciones.juntar : null} juntarAbierto={repetidas.has(actual.partyId)} alJuntar={alJuntar}
          alSiguiente={iMirar >= 0 && iMirar < aMirar.length - 1 ? () => setAbierto(aMirar[iMirar + 1].partyId) : null}
          alAnterior={iMirar > 0 ? () => setAbierto(aMirar[iMirar - 1].partyId) : null}
          guardar={async (d, v, f) => { const t = await acciones.guardar(actual.partyId, d, v, f); alCambiar(); return t }} />
      )}

      <div className="r21-paso" style={{ marginTop: 12 }} data-prueba="todos">
        <h2>Todos los clientes ({r.total.toLocaleString('es-ES')})</h2>
        <p className="r21-explica">Primero los que hay que mirar, después los que se arreglan solos y al final los que están bien. Pulsa uno para verlo.</p>
        <table className="r23h-lista">
          <thead><tr><th>Cliente</th><th>Código</th><th>Estado</th></tr></thead>
          <tbody>
            {datos.clientes.map((c) => (
              <tr key={c.partyId} data-estado={c.estado} aria-current={actual?.partyId === c.partyId ? 'true' : undefined}>
                <td><button type="button" className="r23h-enlace" onClick={() => { setAbierto(c.partyId); window.scrollTo?.({ top: 0, behavior: 'smooth' }) }}>{c.nombre}</button>{c.seFactura && <span className="r23h-pildora">Se factura este mes</span>}</td>
                <td>{c.codigo ?? '—'}</td>
                <td><span className="r23h-estado" data-estado={c.estado}>{ETIQUETA[c.estado]}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="r21-nota" style={{ marginTop: 12 }} data-prueba="bitrix-apagado">{datos.bitrix.porque}</p>
    </section>
  )
}

function FichaAMirar({ c, posicion, alSiguiente, alAnterior, guardar, puedeCambiar, juntar, juntarAbierto, alJuntar }: {
  c: Cliente
  /** R23m · «Juntar con…» (administrador o encargado). */
  juntar: AccionesJuntar | null
  juntarAbierto: boolean
  alJuntar: (r: Junta) => void
  posicion: { i: number; de: number } | null
  alSiguiente: (() => void) | null
  alAnterior: (() => void) | null
  guardar: (d: Dato, valor: string, fuente: string | null) => Promise<string>
  puedeCambiar: boolean
}) {
  const datos = datosParaMirar(c)
  const mirar = datos.filter((d) => d.estado === 'mirar')
  const resto = datos.filter((d) => d.estado !== 'mirar')
  const [verResto, setVerResto] = useState(mirar.length === 0)
  return (
    <div className="r21-paso r23h-ficha" style={{ marginTop: 12 }} data-prueba="ficha" data-estado={c.estado}>
      <div className="r21-arriba">
        <span>{posicion ? `Cliente ${posicion.i + 1} de ${posicion.de} que necesitan que lo mires` : ETIQUETA[c.estado]}</span>
        <span className="r21-botones" style={{ marginTop: 0 }}>
          {alAnterior && <button type="button" className="r21-accion" onClick={alAnterior}>Anterior</button>}
          {alSiguiente && <button type="button" className="r21-accion" data-principal="si" onClick={alSiguiente}>Siguiente</button>}
        </span>
      </div>
      <h2 style={{ fontSize: 22 }}>{c.nombre}</h2>
      <div className="r21-nota">{c.codigo ? `Código ${c.codigo} en Cegid` : 'Sin código de Cegid'}{c.seFactura ? ' · Se factura este mes' : ''}</div>
      {mirar.length === 0 && <p className="r21-frase" data-tono="bien">No hay nada que mirar en este cliente.</p>}
      <div className="r21-casos">{mirar.map((d) => <DatoAMirar key={d.campo} d={d} guardar={guardar} puedeCambiar={puedeCambiar} />)}</div>
      {resto.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <button type="button" className="r21-accion" onClick={() => setVerResto((v) => !v)} aria-expanded={verResto}>
            {verResto ? 'Ocultar el resto de sus datos' : `Ver el resto de sus datos (${resto.length})`}
          </button>
          {verResto && (
            <table className="r23h-lista" style={{ marginTop: 8 }} data-prueba="resto">
              <thead><tr><th>Dato</th><th>En la ficha</th><th>Queda</th><th>Por qué</th></tr></thead>
              <tbody>{resto.map((d) => (
                <tr key={d.campo} data-estado={d.estado}>
                  <td>{NOMBRE_CAMPO[d.campo]}</td><td>{valorVisto(d.campo, d.ficha)}</td>
                  <td><b>{valorVisto(d.campo, d.propuesta)}</b> <span className="r23h-estado" data-estado={d.estado}>{ETIQUETA[d.estado]}</span></td>
                  <td className="r21-nota">{d.porque}</td>
                </tr>))}</tbody>
            </table>
          )}
        </div>
      )}
      {juntar && <JuntarCon cliente={c.partyId} nombre={c.nombre} acciones={juntar} alJuntar={alJuntar} abiertoAlEmpezar={juntarAbierto} />}
    </div>
  )
}

function DatoAMirar({ d, guardar, puedeCambiar }: { d: Dato; guardar: (d: Dato, valor: string, fuente: string | null) => Promise<string>; puedeCambiar: boolean }) {
  const opciones = opcionesDe(d)
  const [elegido, setElegido] = useState<string>(opciones[0]?.valor ?? '')
  const [escrito, setEscrito] = useState('')
  const [escribir, setEscribir] = useState(opciones.length === 0)
  const [guardando, setGuardando] = useState(false)
  const [hecho, setHecho] = useState<Hecho>(null)
  const fuentes = ORDEN_FUENTES.filter((f) => d.fuentes[f] !== undefined)
  const valor = escribir ? escrito.trim() : elegido
  const ok = async () => {
    if (!valor) return
    setGuardando(true); setHecho(null)
    try { setHecho({ ok: true, texto: await guardar(d, valor, escribir ? null : fuenteDeOpcion(d, valor)) }) }
    catch (e) { setHecho({ ok: false, texto: `No se ha guardado: ${msg(e)}` }) } finally { setGuardando(false) }
  }
  return (
    <div className="r21-caso" data-estado={hecho?.ok ? 'resuelto' : 'pendiente'} data-prueba={`dato-${d.campo}`}>
      <span className="r21-tipo">{NOMBRE_CAMPO[d.campo]}</span>
      <div className="r21-caso-titulo">{d.porque}</div>
      {d.ojo && <div className="r21-falta">{d.ojo}</div>}
      <table className="r23h-fuentes">
        <tbody>
          <tr><th>En la ficha de Sumied</th><td>{valorVisto(d.campo, d.ficha)}</td></tr>
          {fuentes.map((f) => <tr key={f}><th>{NOMBRE_FUENTE[f]}</th><td>{valorVisto(d.campo, d.fuentes[f] ?? null)}</td></tr>)}
        </tbody>
      </table>
      {d.propuesta && <div className="r21-propuesta">Sumied propone: <b>{valorVisto(d.campo, d.propuesta)}</b>{d.fuente ? ` (de ${d.fuente})` : ''}</div>}
      {puedeCambiar && !hecho?.ok && (
        <form className="r21-elegir" onSubmit={(e) => { e.preventDefault(); void ok() }}>
          {!escribir && opciones.length > 0 && (
            <label className="r21-nota" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Elige el bueno
              <select value={elegido} onChange={(e) => setElegido(e.target.value)} style={{ minHeight: 44 }}>
                {opciones.map((o) => <option key={o.valor} value={o.valor}>{valorVisto(d.campo, o.valor)} · {o.de}</option>)}
              </select>
            </label>
          )}
          {escribir && (
            <label className="r21-nota" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>Escribe el bueno
              <input value={escrito} onChange={(e) => setEscrito(e.target.value)} style={{ minHeight: 44, minWidth: 260 }} autoFocus />
            </label>
          )}
          <button type="submit" className="r21-accion" data-principal="si" disabled={guardando || !valor} style={{ alignSelf: 'flex-end' }}>{guardando ? 'Guardando…' : 'Guardar en la ficha'}</button>
          {opciones.length > 0 && (
            <button type="button" className="r21-accion" style={{ alignSelf: 'flex-end' }} onClick={() => setEscribir((x) => !x)}>{escribir ? 'Elegir de la lista' : 'Escribir otro'}</button>
          )}
        </form>
      )}
      {hecho && <p className="r21-hecho" role={hecho.ok ? 'status' : 'alert'} style={hecho.ok ? undefined : { color: 'var(--s-falta)' }}>{hecho.texto}</p>}
    </div>
  )
}
