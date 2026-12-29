// src/modules/conta/laboral/importar/ActualizarCegid.tsx
//
// LAB3f · «Actualizar con Cegid» (Julio, 28/12: «un botón de actualizar y ya está»). Un solo botón: el servidor lee todas las
// empresas y trae a sus trabajadores con sus contratos, aunque se cierre la pantalla. Aquí se ve cómo va, UNA cifra con su desglose
// (regla 9), quién ha quedado por revisar, con su sí o su no, y cada empresa con su «Deshacer».

import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { Boton, BotonEnlace, Chip, Dialogo, Tarjeta, type TonoChip } from '@/modules/conta/diseno'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { CONTA, rutaConta } from '@/config/navegacion'
import { useApp } from '@/context/AppContext'
import { leerSoyAsesoria } from '@/modules/conta/services/despachoService'
import { useLeer, useLeerConservando } from '@/modules/conta/libros/contexto'
import { actualizarConCegid, decidirPersona, deshacerTraido, leerEstadoCegid, ponerCadaDia, resumenDeVuelta, type EmpresaVuelta, type EstadoCegid, type PersonaPorRevisar } from './actualizar'

const MILES = new Intl.NumberFormat('es-ES', { useGrouping: 'always' })
const num = (n: number) => MILES.format(n)
const cuantas = (n: number, una: string, varias: string) => `${num(n)} ${n === 1 ? una : varias}`
const mensaje = (e: unknown, si: string) => (e instanceof Error ? e.message : si)
const cuando = (iso: string) => new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const aLas = (iso: string) => new Date(iso).toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })
const dia = (iso: string) => iso.split('-').reverse().join('/')

const CHIP: Record<EmpresaVuelta['estado'], { texto: string; tono: TonoChip }> = {
  pendiente: { texto: 'En la cola', tono: 'neutro' }, hecha: { texto: 'Al día', tono: 'seguro' }, sin_nadie: { texto: 'Sin trabajadores', tono: 'neutro' },
  fallo: { texto: 'No se ha podido', tono: 'falta' }, deshecha: { texto: 'Deshecha', tono: 'duda' },
}
/** Cada cuánto se mira cómo va, mientras el servidor trabaja. */
const MIRAR_MS = 4000

export default function ActualizarCegid({ otrasFormas }: { otrasFormas: ReactNode }) {
  const leido = useLeerConservando(leerEstadoCegid, 'estado-cegid', 'estado-cegid')
  // Un fallo al mirar no borra lo que se veía: se enseña con su aviso y se vuelve a mirar.
  const [bueno, setBueno] = useState<EstadoCegid | null>(null)
  if (leido.datos && leido.datos !== bueno) setBueno(leido.datos)
  const e = leido.datos ?? bueno
  const mirar = leido.recargar
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState('')
  const [haciendo, setHaciendo] = useState('')
  const [deshacer, setDeshacer] = useState<EmpresaVuelta[] | null>(null)

  const r = e ? resumenDeVuelta(e) : null
  const enMarcha = r?.enMarcha === true
  useEffect(() => {
    if (!enMarcha) return
    // De una en una: la siguiente espera a que conteste la de antes.
    const t = setInterval(() => { if (document.visibilityState === 'visible' && !leido.cargando) mirar() }, MIRAR_MS)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- «mirar» solo pide otra lectura: vale la primera
  }, [enMarcha, leido.cargando])

  async function actualizar() {
    setError(''); setHecho(''); setHaciendo('pidiendo')
    try { await actualizarConCegid(); mirar() } catch (x) { setError(mensaje(x, 'No se ha podido empezar.')) } finally { setHaciendo('') }
  }
  async function decidir(p: PersonaPorRevisar, traer: boolean) {
    setError(''); setHecho('')
    setHaciendo('diciendo')
    try { await decidirPersona(p, traer); setHecho(`${p.nombre ?? `El código ${p.codigo}`}: ${traer ? 'se trae ahora' : 'no se trae, y no se vuelve a preguntar'}.`); mirar() } catch (x) { setError(mensaje(x, 'No se ha podido guardar.')) } finally { setHaciendo('') }
  }
  async function cadaDia(si: boolean) {
    setError('')
    try { await ponerCadaDia(si); mirar() } catch (x) { setError(mensaje(x, 'No se ha podido guardar.')) }
  }
  /** De lo último a lo primero: al revés, lo nuevo no dejaría quitar lo viejo. */
  async function quitar(empresas: EmpresaVuelta[]) {
    setDeshacer(null); setError(''); setHecho(''); setHaciendo('deshaciendo')
    const quedan: string[] = []
    let fichas = 0, datos = 0, contratos = 0
    for (const x of empresas) {
      for (const lote of x.traidos) {
        try {
          const d = await deshacerTraido(lote)
          fichas += d.borradas; datos += d.devueltos; contratos += d.contratos_quitados
          if (d.sin_deshacer.length) quedan.push(`${x.nombre}: ${d.sin_deshacer.map((s) => `${s.nombre ?? 'una ficha'} (${s.porque})`).join(' · ')}`)
        } catch (y) { quedan.push(`${x.nombre}: ${mensaje(y, 'no se ha podido deshacer.')}`); break }
      }
    }
    setHecho(`Deshecho: ${cuantas(fichas, 'ficha quitada', 'fichas quitadas')}, ${cuantas(contratos, 'contrato quitado', 'contratos quitados')} de fichas que ya estaban y ${cuantas(datos, 'dato devuelto', 'datos devueltos')} a como estaba.`)
    if (quedan.length) setError(`No se ha podido deshacer todo. ${quedan.join(' — ')}`)
    mirar(); setHaciendo('')
  }

  const nombreDe = (id: string) => e?.empresas.find((x) => x.id === id)?.nombre ?? 'Una empresa'
  const vistas = (e?.empresas ?? []).filter((x) => x.estado === 'fallo' || x.estado === 'deshecha' || !!x.cuenta || x.traidos.length > 0)
  const conTraidos = vistas.filter((x) => x.traidos.length > 0)
  const conFallo = e?.empresas.find((x) => x.estado === 'pendiente' && x.motivo)?.motivo
  const motivos = new Set((e?.empresas ?? []).filter((x) => x.estado === 'fallo').map((x) => x.motivo))
  const porRevisar = (e?.revisar ?? []).filter((p) => p.que !== 'no')
  const queNo = (e?.revisar ?? []).filter((p) => p.que === 'no')
  /** Mientras espera a que Cegid conteste, el botón sirve para no esperar más. */
  const trabajando = enMarcha && !e?.vuelta?.espera_hasta
  const vacios = Object.entries(r?.vacios ?? {}).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  // En la cuenta de un cliente no hay nada que pulsar: sus trabajadores los trae su despacho.
  const loLleva = e && !e.conexion ? e.lo_lleva : null
  const boton = loLleva ? null : e && !e.conexion
    ? <BotonEnlace a={rutaConta(CONTA.rutas.despachoConexionCegid)} variante="principal">Poner las claves de Cegid</BotonEnlace>
    : <Boton variante="principal" onClick={() => void actualizar()} disabled={!e || trabajando || haciendo !== ''} data-prueba="cegid-actualizar">{trabajando ? 'Actualizando…' : 'Actualizar con Cegid'}</Boton>

  return (
    <div className="s-pagina lab-traer" data-prueba="laboral-importar">
      <EncabezadoPagina titulo="Trabajadores de Cegid" principal={boton} frase={loLleva ? 'Sus trabajadores y sus contratos, los de ahora y los anteriores.' : 'Lee todas tus empresas en Cegid y pone al día sus trabajadores y sus contratos, los de ahora y los anteriores.'} />
      {hecho && <p className="s-aviso-lista" data-tono="seguro" role="status" data-prueba="cegid-hecho">{hecho}</p>}
      {(error || leido.error) && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="cegid-error">{error || leido.error}</p>}
      <div className="lab-traer-cuerpo">
        {!e || !r ? (!leido.error && <p className="lab-traer-gris" role="status">Mirando cómo está…</p>) : loLleva ? (
          <div data-prueba="cegid-lo-lleva">
            <Tarjeta titulo="Se actualizan solos cada mañana">
              <p className="lab-traer-gris">Los trae {loLleva} de Cegid a las 7:00, y los ves en Trabajadores. Aquí no tienes que hacer nada.</p>
            </Tarjeta>
          </div>
        ) : !e.vuelta ? (
          <Tarjeta titulo="Aún no se ha actualizado ninguna vez">
            <p className="lab-traer-gris">Pulsa «Actualizar con Cegid». Tarda unos quince minutos y puedes cerrar esta pantalla: sigue solo.</p>
          </Tarjeta>
        ) : (
          <div data-prueba="cegid-resumen">
            <Tarjeta titulo={r.personas ? `${cuantas(r.personas, 'trabajador', 'trabajadores')} en Cegid` : enMarcha ? 'Leyendo Cegid…' : 'En Cegid no hay trabajadores de tus empresas'}>
              {enMarcha && (
                <div className="lab-traer-avance" role="status" data-prueba="cegid-avance">
                  <progress max={r.empresas || 1} value={r.empresas - r.pendientes} aria-label="Empresas miradas" />
                  <span>{e.vuelta.espera_hasta ? `Cegid no contesta. Se sigue solo a las ${aLas(e.vuelta.espera_hasta)}.${conFallo ? ` ${conFallo}` : ''}`
                    : !e.abre ? 'De 23:55 a 7:00 no se lee Cegid. Sigue solo a las 7:00.'
                      : `Miradas ${num(r.empresas - r.pendientes)} de ${cuantas(r.empresas, 'empresa', 'empresas')}. Puedes cerrar esta pantalla: sigue solo.`}</span>
                </div>
              )}
              {r.personas > 0 && (
                <>
                  <p data-prueba="cegid-suma"><b>{num(r.enSumied)}</b> {r.enSumied === 1 ? 'está' : 'están'} en Sumied + <b>{num(r.revisar)}</b> por revisar{r.noTraer ? <> + <b>{num(r.noTraer)}</b> que has dicho que no</> : null} = {num(r.personas)}</p>
                  <p className="lab-traer-gris">{num(r.deAlta)} de alta y {num(r.deBaja)} de baja.{r.nuevas + r.completadas + r.contratos > 0 && ` En la última actualización: ${cuantas(r.nuevas, 'ficha nueva', 'fichas nuevas')}, ${cuantas(r.completadas, 'completada', 'completadas')} y ${cuantas(r.contratos, 'contrato', 'contratos')}.`}</p>
                </>
              )}
              {!enMarcha && e.vuelta.acabada_en && <p className="lab-traer-gris" data-prueba="cegid-cuando">Actualizado el {cuando(e.vuelta.acabada_en)}{e.vuelta.automatica ? ', solo' : ''}.</p>}
              {!enMarcha && r.fallos > 0 && <p className="s-aviso-lista" data-tono="duda" data-prueba="cegid-fallos">{cuantas(r.fallos, 'empresa no se ha podido leer', 'empresas no se han podido leer')}. {motivos.size === 1 ? [...motivos][0] : 'Su motivo, abajo.'}</p>}
              {r.otroContrato + r.situacion + r.sinCentro + r.conAviso > 0 && (
                <p className="lab-traer-gris">Para mirar en su ficha: {[
                  r.otroContrato ? `${num(r.otroContrato)} con otro contrato abierto en Sumied, que no se cambia` : '',
                  r.situacion ? `${num(r.situacion)} con una baja o una prórroga decidida en Sumied, que Cegid aún no tiene` : '',
                  r.sinCentro ? `${num(r.sinCentro)} sin centro de trabajo` : '',
                  r.conAviso ? `${num(r.conAviso)} con el NIF, la afiliación, el IBAN o un contrato mal en Cegid` : '',
                ].filter(Boolean).join(' · ')}.</p>
              )}
              {r.repetidas > 0 && <p className="lab-traer-gris" data-prueba="cegid-repetidas">Además, {cuantas(r.repetidas, 'ficha repetida', 'fichas repetidas')} en Cegid: la misma persona, con dos códigos en su empresa. Aquí tiene una sola ficha.</p>}
              {vacios.length > 0 && (
                <details className="lab-traer-paquete" data-prueba="cegid-vacios">
                  <summary>Lo que Cegid tiene vacío o a cero, y no se ha guardado</summary>
                  <ul className="lab-traer-faltas">{vacios.map(([que, n]) => <li key={que}><span>{que}</span><b>{num(n)} de {num(r.personas)}</b></li>)}</ul>
                </details>
              )}
              <label className="lab-traer-fila">
                <input type="checkbox" checked={e.vuelta.cada_dia} onChange={(x) => void cadaDia(x.target.checked)} data-prueba="cegid-cada-dia" />
                <span>Repetirlo solo cada mañana, a las 7:00</span>
              </label>
            </Tarjeta>
          </div>
        )}

        {e && porRevisar.length > 0 && (
          <div data-prueba="cegid-revisar">
            <Tarjeta titulo={`Por revisar: ${num(porRevisar.length)}`} apoyo="Di si se traen o no. Se recuerda y no se vuelve a preguntar.">
              <div className="lab-traer-rollo">
                <table className="s-tabla">
                  <thead><tr><th scope="col">Trabajador</th><th scope="col">Por qué</th><th scope="col">¿Se trae?</th></tr></thead>
                  <tbody>
                    {porRevisar.map((p) => (
                      <tr key={`${p.empresa}·${p.codigo}`} data-prueba="cegid-persona">
                        <td><b>{p.nombre ?? `Código ${p.codigo}`}</b><small className="lab-traer-gris lab-traer-linea">{nombreDe(p.empresa)} · código {p.codigo}{p.alta ? ` · alta ${dia(p.alta)}` : ''}{p.baja ? ` · baja ${dia(p.baja)}` : ''}</small></td>
                        <td>{p.motivo}</td>
                        <td>{p.dicho && enMarcha ? <span className="lab-traer-gris">Guardado</span> : (
                          <div className="lab-traer-si-no">
                            {p.que !== 'duda' && <Boton onClick={() => void decidir(p, true)} disabled={haciendo !== ''} aria-label={`Traer a ${p.nombre ?? p.codigo}`} data-prueba="cegid-si">Traer</Boton>}
                            <Boton onClick={() => void decidir(p, false)} disabled={haciendo !== ''} aria-label={`No traer a ${p.nombre ?? p.codigo}`} data-prueba="cegid-no">No traer</Boton>
                          </div>
                        )}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Tarjeta>
          </div>
        )}

        {queNo.length > 0 && (
          <details className="lab-traer-paquete" data-prueba="cegid-que-no">
            <summary><b>Has dicho que no: {num(queNo.length)}</b><small>Si alguno era un error, tráelo.</small></summary>
            <ul className="lab-traer-faltas">{queNo.map((p) => (
              <li key={`${p.empresa}·${p.codigo}`}><span>{p.nombre ?? `Código ${p.codigo}`} <small className="lab-traer-gris">· {nombreDe(p.empresa)}</small></span>
                {p.dicho && enMarcha ? <span className="lab-traer-gris">Guardado</span> : <Boton onClick={() => void decidir(p, true)} disabled={haciendo !== ''} aria-label={`Traer a ${p.nombre ?? p.codigo}`} data-prueba="cegid-al-final-si">Traer</Boton>}</li>
            ))}</ul>
          </details>
        )}

        {e && r && vistas.length > 0 && (
          <details className="lab-traer-paquete" data-prueba="cegid-empresas">
            <summary><b>Empresa por empresa</b><small>{num(r.conGente)} con trabajadores + {num(r.sinNadie)} sin ninguno{r.fallos ? ` + ${num(r.fallos)} que no se han podido` : ''}{r.deshechas ? ` + ${num(r.deshechas)} deshechas` : ''}{r.pendientes ? ` + ${num(r.pendientes)} en la cola` : ''} = {cuantas(r.empresas, 'empresa', 'empresas')}</small></summary>
            <Tarjeta compacta>
              <div className="lab-traer-rollo">
                <table className="s-tabla">
                  <thead><tr><th scope="col">Empresa</th><th scope="col">Trabajadores</th><th scope="col">Cómo está</th></tr></thead>
                  <tbody>
                    {vistas.map((x) => (
                      <tr key={x.id} data-prueba="cegid-empresa" data-estado={x.estado}>
                        <td><b>{x.nombre}</b> <span className="lab-traer-gris">· {x.codigo}</span></td>
                        <td>{x.cuenta ? num(x.cuenta.personas) : ''}</td>
                        <td>
                          <div className="lab-traer-fila">
                            <Chip tono={CHIP[x.estado].tono}>{CHIP[x.estado].texto}</Chip>
                            {x.traidos.length > 0 && !enMarcha && haciendo === '' && <Boton onClick={() => setDeshacer([x])} data-prueba="cegid-deshacer-una">Deshacer</Boton>}
                          </div>
                          {x.motivo && <small className="lab-traer-gris lab-traer-linea">{x.motivo}</small>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {conTraidos.length > 1 && !enMarcha && <div className="lab-traer-fila"><Boton onClick={() => setDeshacer(conTraidos)} disabled={haciendo !== ''} data-prueba="cegid-deshacer-todo">Deshacer todo lo traído</Boton></div>}
            </Tarjeta>
          </details>
        )}

        <p className="lab-traer-escudo"><ShieldCheck size={18} aria-hidden="true" />
          <span><b>En Cegid no cambia nada: solo se lee.</b> Cada mañana Sumied queda como Cegid: si allí cambia un dato o hay una baja, aquí también. Lo que Cegid tiene vacío no borra lo tuyo, y lo que decides en Vencimientos se respeta. Nadie recibe usuario, acceso ni correo, y no cambia ninguna cuota. No pasan a la ficha el sueldo, el IRPF, el sexo, la nacionalidad ni la parcialidad.</span></p>
        {otrasFormas}

        {deshacer && (
          <Dialogo titulo={deshacer.length === 1 ? `¿Deshacemos lo traído de ${deshacer[0].nombre}?` : '¿Deshacemos todo lo traído?'} alCerrar={() => setDeshacer(null)} acciones={(
            <>
              <Boton onClick={() => setDeshacer(null)}>Cancelar</Boton>
              <Boton variante="principal" onClick={() => void quitar(deshacer)} data-prueba="cegid-deshacer-si">Sí, deshacer</Boton>
            </>
          )}>
            <p>Se quita lo que ha entrado de {cuantas(deshacer.length, 'empresa', 'empresas')}. Lo que alguien haya cambiado después se queda, y se dice. No vuelve solo: vuelve si pulsas «Actualizar con Cegid».</p>
          </Dialogo>
        )}
      </div>
      {boton && <BotonPulgar>{boton}</BotonPulgar>}
    </div>
  )
}

/** El mismo botón, en la página de trabajadores: empieza y lleva a ver cómo va. Quien no puede traer ve la entrada de siempre. */
export function BotonActualizarCegid() {
  const { activeAccountId: cuenta } = useApp()
  const ir = useNavigate()
  const ruta = rutaConta(CONTA.rutas.laboralPagina, { pagina: 'importar-historial' })
  const estado = useLeer(cuenta ? async () => ((await leerSoyAsesoria(cuenta)).asesoria ? leerEstadoCegid() : null) : null, `${cuenta}:equipo-cegid`)
  const [error, setError] = useState('')
  const [pidiendo, setPidiendo] = useState(false)
  if (!estado.datos?.conexion) return <BotonEnlace a={ruta}>Traer de Cegid</BotonEnlace>
  async function empezar() {
    setPidiendo(true)
    try { await actualizarConCegid(); ir(ruta) } catch (x) { setError(mensaje(x, 'No se ha podido empezar.')); setPidiendo(false) }
  }
  return (
    <>
      <Boton onClick={() => void empezar()} disabled={pidiendo} data-prueba="equipo-cegid">{pidiendo ? 'Empezando…' : 'Actualizar con Cegid'}</Boton>
      {error && <span role="alert" className="s-aviso-lista" data-tono="falta">{error}</span>}
    </>
  )
}
