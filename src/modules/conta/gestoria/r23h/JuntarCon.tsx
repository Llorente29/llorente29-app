// src/modules/conta/gestoria/r23h/JuntarCon.tsx
//
// R23m · «Juntar con…», en la ficha de «Datos de los clientes». Para quien no es técnico: una pregunta («¿Es el mismo
// cliente que otra ficha?»), las fichas que pueden serlo (las de su mismo NIF o un nombre parecido, o las que busque),
// elegir una, leer en claro lo que va a pasar (cuál queda y por qué, qué pasa a ella, los avisos) y confirmar. Después,
// la página dice lo hecho, con «Deshacer», y abre la ficha que queda. Nada se junta sin confirmar; si no se puede, lo dice
// y por qué.

import { useState } from 'react'
import { detalleCandidata, lineaMovido, type AccionesJuntar, type Candidata, type Junta } from './juntar'

type Hecho = { ok: boolean; texto: string } | null
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function JuntarCon({ cliente, nombre, acciones, alJuntar, abiertoAlEmpezar = false }: {
  cliente: string
  nombre: string
  acciones: AccionesJuntar
  /** Juntadas: la página lo dice arriba (con «Deshacer») y abre la ficha que queda. */
  alJuntar: (r: Junta) => void
  /** Abierto al pintar (cuando su NIF no se pudo escribir porque lo tiene otra ficha). */
  abiertoAlEmpezar?: boolean
}) {
  const [abierto, setAbierto] = useState(abiertoAlEmpezar)
  const [candidatas, setCandidatas] = useState<Candidata[] | null>(null)
  const [texto, setTexto] = useState('')
  const [buscando, setBuscando] = useState(false)
  const [elegida, setElegida] = useState<Candidata | null>(null)
  const [vista, setVista] = useState<Junta | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [hecho, setHecho] = useState<Hecho>(null)

  const buscar = async (t: string | null) => {
    setBuscando(true); setHecho(null)
    try { setCandidatas(await acciones.buscar(cliente, t)) }
    catch (e) { setHecho({ ok: false, texto: `No se han podido buscar: ${msg(e)}` }) } finally { setBuscando(false) }
  }
  const abrir = () => { setAbierto(true); setElegida(null); setVista(null); void buscar(null) }
  const elegir = async (c: Candidata) => {
    setElegida(c); setVista(null); setOcupado(true); setHecho(null)
    try { setVista(await acciones.ver(cliente, c.id)) }
    catch (e) { setVista({ puede: false, porque: msg(e) }) } finally { setOcupado(false) }
  }
  const juntar = async () => {
    if (!elegida) return
    setOcupado(true); setHecho(null)
    try {
      const r = await acciones.juntar(cliente, elegida.id)
      setElegida(null); setVista(null); setCandidatas(null); setAbierto(false)
      alJuntar(r)
    } catch (e) { setHecho({ ok: false, texto: `No se han juntado: ${msg(e)}` }) } finally { setOcupado(false) }
  }

  return (
    <div className="r23m-juntar" data-prueba="juntar">
      <div className="r23m-juntar-cabeza">
        <div>
          <div className="r23m-juntar-titulo">¿Es el mismo cliente que otra ficha?</div>
          <div className="r21-nota">Si este cliente tiene dos fichas en Sumied (por ejemplo, la que vino de ERP10 y la de la gestoría), júntalas en una.</div>
        </div>
        {!abierto && <button type="button" className="r21-accion" onClick={abrir}>Juntar con…</button>}
      </div>

      {hecho && <p className="r21-frase" data-tono={hecho.ok ? 'bien' : 'mal'} role={hecho.ok ? 'status' : 'alert'}>{hecho.texto}</p>}

      {abierto && !elegida && (
        <div className="r23m-elegir" data-prueba="juntar-candidatas">
          <form className="r23m-buscar" onSubmit={(e) => { e.preventDefault(); void buscar(texto.trim() || null) }}>
            <label className="r21-nota" style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>Busca la otra ficha por nombre o NIF
              <input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe al menos 3 letras" style={{ minHeight: 44 }} />
            </label>
            <button type="submit" className="r21-accion" disabled={buscando} style={{ alignSelf: 'flex-end' }}>{buscando ? 'Buscando…' : 'Buscar'}</button>
            <button type="button" className="r21-accion" style={{ alignSelf: 'flex-end' }} onClick={() => setAbierto(false)}>Cerrar</button>
          </form>
          {candidatas && candidatas.length === 0 && <p className="r21-nota">No hay ninguna ficha parecida. Busca por su nombre o su NIF.</p>}
          {candidatas && candidatas.length > 0 && (
            <ul className="r23m-candidatas">
              {candidatas.map((c) => (
                <li key={c.id}>
                  <div>
                    <div className="r23m-candidata-nombre">{c.nombre} <span className="r23h-pildora">{c.porque}</span></div>
                    <div className="r21-nota">{detalleCandidata(c)}</div>
                  </div>
                  <button type="button" className="r21-accion" data-principal="si" onClick={() => void elegir(c)}>Es el mismo cliente</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {abierto && elegida && (
        <div className="r23h-confirmar" role="dialog" aria-label="Juntar las dos fichas" data-prueba="juntar-confirmar">
          {ocupado && !vista && <p className="r21-nota">Mirando qué pasaría…</p>}
          {vista && vista.puede === false && (
            <>
              <p className="r21-frase" data-tono="mal" role="alert">No se pueden juntar: {vista.porque}</p>
              <div className="r21-botones"><button type="button" className="r21-boton" data-tipo="otro" onClick={() => { setElegida(null); setVista(null) }}>Elegir otra</button></div>
            </>
          )}
          {vista && vista.puede !== false && vista.queda && vista.seVa && (
            <>
              <div className="r23h-confirmar-titulo">{nombre} y {elegida.nombre} van a ser una sola ficha:</div>
              <dl className="r23m-quien">
                <dt>Queda</dt><dd><b>{vista.queda.nombre}</b>{vista.queda.nif ? ` · NIF ${vista.queda.nif}` : ''}<span className="r21-nota"> — porque {vista.porqueQueda}.</span></dd>
                <dt>Se archiva</dt><dd><b>{vista.seVa.nombre}</b><span className="r21-nota"> — no se borra: queda archivada, con una nota.</span></dd>
              </dl>
              {(vista.movidos ?? []).length > 0 && (
                <>
                  <div style={{ marginTop: 8, fontWeight: 600 }}>Pasa a la ficha que queda:</div>
                  <ul>{(vista.movidos ?? []).map((m) => <li key={m.tabla}>{lineaMovido(m)}</li>)}</ul>
                </>
              )}
              {(vista.avisos ?? []).map((a) => <div key={a.que} className="r21-falta">{a.texto}</div>)}
              <p className="r21-nota">La contabilidad (facturas y apuntes) no se toca. Si te equivocas, se deshace con un clic.</p>
              <div className="r21-botones">
                <button type="button" className="r21-boton" disabled={ocupado} onClick={() => void juntar()}>{ocupado ? 'Juntando…' : 'Sí, juntarlas'}</button>
                <button type="button" className="r21-boton" data-tipo="otro" disabled={ocupado} onClick={() => { setElegida(null); setVista(null) }}>Cancelar</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
