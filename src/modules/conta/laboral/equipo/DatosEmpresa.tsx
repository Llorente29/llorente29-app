// src/modules/conta/laboral/equipo/DatosEmpresa.tsx
//
// «Datos laborales de la empresa», plegado en Equipo (maqueta aprobada el 27/12): Seguridad Social y sus cuentas, convenio y
// pagas, representante, Hacienda, imagen del recibo y centros de trabajo. Lo que ya es de la empresa (dirección, logotipo) se
// enseña y se cambia donde siempre.

import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { rutaTuEmpresa, CONTA, rutaConta } from '@/config/navegacion'
import { Boton, Campo as Casilla, Selector, Texto } from '@/modules/conta/diseno'
import { useLeerConservando } from '@/modules/conta/libros/contexto'
import { Plegado, TodaviaNo } from '../piezas/Piezas'
import {
  CENTRO, CONVENIO_Y_PAGAS, HACIENDA, REPRESENTANTE, SEGURIDAD_SOCIAL, cambiosDe, casillaDe, conRepresentanteEntero, faltanDe, resumenDe, textoDe,
  type Campo, type CentroDatos, type Convenio, type Cuenta, type DatosDeEmpresa, type Fila,
} from './datosEmpresa'
import { guardarActividad, guardarCentro, guardarCuenta, guardarEmpresa, leerDatosEmpresa, quitarSello, subirSello } from './datosEmpresaService'
import '../ficha/ficha.css'

/** Guarda y dice qué pasó: null si fue bien; si no, el porqué. */
type Guardar = (cambios: Fila) => Promise<string | null>

export default function DatosEmpresa({ companyId }: { companyId: string }) {
  // Al releer tras guardar se queda lo que había a la vista: el plegado no se cierra ni parpadea.
  const leido = useLeerConservando(() => leerDatosEmpresa(companyId), `${companyId}:datos-empresa`, companyId)
  const d = leido.datos
  const [hecho, setHecho] = useState('')

  /** Todo lo que guarda pasa por aquí: se relee y se dice qué se guardó. */
  const tras = async (porque: Promise<string | null>, dicho: string): Promise<string | null> => {
    setHecho('')
    const r = await porque
    if (r === null) { leido.recargar(); setHecho(dicho) }
    return r
  }

  if (leido.error) return <p className="s-aviso-lista" data-tono="falta" role="alert">{leido.error}</p>
  if (!d) return null
  const faltan = faltanDe(d)
  const puede = d.puede_cambiar
  const fila = { ...d.datos, hacienda: d.empresa.hacienda }
  const empresa: Guardar = (c) => tras(guardarEmpresa(companyId, c), 'Datos de la empresa guardados.')
  const rep = d.representante_ficha
  const conRep = rep && !d.datos.representante_nombre
    ? { ...fila, representante_nombre: rep.nombre, representante_cargo: rep.cargo, representante_nif: rep.nif }
    : fila

  return (
    <Plegado titulo="Datos laborales de la empresa" prueba="equipo-datos-empresa"
      resumen={`${faltan.length ? `${faltan.length === 1 ? 'Falta 1 dato' : `Faltan ${faltan.length} datos`} · ` : ''}${resumenDe(d)}`}>
      <div className="lab-emp">
        {faltan.length > 0 && <p data-prueba="empresa-faltan"><span className="lab-chip" data-tono="falta">Falta</span> {faltan.join(', ')}.</p>}
        {hecho && <p className="s-aviso-lista" role="status">{hecho}</p>}

        <Bloque titulo="Seguridad Social" que="Régimen, cuentas de cotización, mutua y oficina de empleo." prueba="empresa-ss"
          campos={SEGURIDAD_SOCIAL} fila={fila} convenios={d.convenios} puede={puede} guardar={empresa}
          antes={<Dato etiqueta="NIF" valor={d.empresa.nif} />} despues={<Dato etiqueta="Tipo de empresa" valor={d.empresa.tipo} />}>
          <Cuentas d={d} puede={puede} companyId={companyId} tras={tras} />
        </Bloque>

        <Bloque titulo="Convenio, pagas y calendario" que="El convenio de la empresa. Su centro o cada persona pueden tener otro." prueba="empresa-convenio"
          campos={CONVENIO_Y_PAGAS} fila={fila} convenios={d.convenios} puede={puede} guardar={empresa} />

        <Bloque titulo="Dirección y representante" que="Contacto y quién firma los contratos." prueba="empresa-representante"
          campos={REPRESENTANTE} fila={conRep} convenios={d.convenios} puede={puede} guardar={empresa}
          antes={<><Dato etiqueta="Dirección" valor={d.empresa.direccion} /><Dato etiqueta="Teléfono" valor={d.empresa.telefono} /><Dato etiqueta="Correo" valor={d.empresa.correo} /></>}>
          <Link className="lab-eq-enlace" to={rutaTuEmpresa()}>Cambiar la dirección y el contacto en Tu empresa</Link>
        </Bloque>

        <Bloque titulo="Hacienda" que="Administración, régimen fiscal y cuándo se repasa el IRPF." prueba="empresa-hacienda"
          campos={HACIENDA} fila={fila} convenios={d.convenios} puede={puede} guardar={empresa} />

        <section className="lab-emp-bloque" data-prueba="empresa-recibo">
          <h3>Imagen del recibo</h3>
          <dl className="ficha-datos">
            <Dato etiqueta="Logotipo" valor={d.empresa.logo ? 'Puesto' : null} />
            <Dato etiqueta="Sello" valor={d.datos.sello_path ? 'Puesto' : null} />
          </dl>
          <Link className="lab-eq-enlace" to={rutaTuEmpresa()}>Cambiar el logotipo en Tu empresa</Link>
          {puede && <Sello d={d} companyId={companyId} tras={tras} />}
        </section>

        <Plegado titulo="Centros de trabajo" prueba="empresa-centros" resumen="Dirección, responsable y lo que tengan distinto de la empresa.">
          {d.centros.length === 0 && <p className="lab-eq-gris">Todavía no hay centros de esta empresa.</p>}
          {d.centros.map((c) => <Centro key={c.id} c={c} convenios={d.convenios} puede={puede} guardar={(x) => tras(guardarCentro(c.id, x), `Centro «${c.nombre}» guardado.`)} />)}
          <Link className="lab-eq-enlace" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'centros' })}>Añadir un centro o cambiar su nombre y dirección</Link>
        </Plegado>

        <TodaviaNo titulo="Cómo se reparten las nóminas" que="A quién van, con qué clave y si salen en un solo fichero." cuando="el portal de cada trabajador" />
        <TodaviaNo titulo="Desde qué cuenta se paga" que="Una para las nóminas y otra para la Seguridad Social." cuando="los pagos al banco" />
      </div>
    </Plegado>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: ReactNode }) {
  return <div><dt>{etiqueta}</dt><dd>{valor || <span className="ficha-vacio">Sin poner</span>}</dd></div>
}

/** Un bloque que enseña sus datos y, con «Cambiar», sus casillas. Guardar manda solo lo que ha cambiado. */
function Bloque({ titulo, que, prueba, campos, fila, convenios, puede, guardar, antes, despues, pistas, children }: {
  titulo: string; que?: string; prueba: string; campos: Campo[]; fila: Fila; convenios: Convenio[]; puede: boolean; guardar: Guardar
  antes?: ReactNode; despues?: ReactNode; pistas?: Record<string, string>; children?: ReactNode
}) {
  const [casillas, setCasillas] = useState<Record<string, string> | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState('')
  async function enviar() {
    const cambios = conRepresentanteEntero(cambiosDe(campos, fila, casillas ?? {}), fila)
    if (Object.keys(cambios).length === 0) { setCasillas(null); return }
    setOcupado(true); setFallo('')
    const porque = await guardar(cambios)
    setOcupado(false)
    if (porque === null) setCasillas(null)
    else setFallo(porque)
  }
  return (
    <section className="lab-emp-bloque" data-prueba={prueba}>
      <div className="ficha-caja-cabeza">
        <h3>{titulo}</h3>
        {puede && !casillas && <Boton onClick={() => { setFallo(''); setCasillas({}) }} data-prueba={`${prueba}-cambiar`}>Cambiar</Boton>}
      </div>
      {que && <p className="lab-eq-gris">{que}</p>}
      {!casillas ? (
        <dl className="ficha-datos">
          {antes}
          {campos.map((c) => <Dato key={c.col} etiqueta={c.etiqueta} valor={textoDe(c, fila[c.col], convenios)} />)}
          {despues}
        </dl>
      ) : (
        <form className="ficha-form" onSubmit={(e) => { e.preventDefault(); void enviar() }}>
          <div className="ficha-casillas">
            {campos.map((c) => {
              const v = casillas[c.col] ?? casillaDe(c, fila[c.col])
              const poner = (n: string) => setCasillas((x) => ({ ...x, [c.col]: n }))
              const opciones = c.clase === 'sino' ? [{ valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }] : c.opciones
              return (
                <Casilla key={c.col} etiqueta={c.etiqueta}>
                  {(x) => opciones
                    ? <Selector {...x} valor={v} alCambiar={poner} opciones={[{ valor: '', texto: '—' }, ...opciones]} data-prueba={`${prueba}-${c.col}`} />
                    : <>
                        <Texto {...x} valor={v} alCambiar={poner} inputMode={c.clase === 'numero' ? 'numeric' : undefined} data-prueba={`${prueba}-${c.col}`}
                          list={c.clase === 'convenio' ? `${prueba}-convenios` : undefined} placeholder={c.clase === 'convenio' ? 'Código del convenio' : pistas?.[c.col]} />
                        {c.clase === 'convenio' && <datalist id={`${prueba}-convenios`}>{convenios.map((o) => <option key={o.codigo} value={o.codigo}>{o.nombre ?? o.codigo}</option>)}</datalist>}
                      </>}
                </Casilla>
              )
            })}
          </div>
          {fallo && <p className="s-aviso-lista" data-tono="falta" role="alert">{fallo}</p>}
          <div className="ficha-botones">
            <Boton variante="principal" type="submit" disabled={ocupado} data-prueba={`${prueba}-guardar`}>{ocupado ? 'Guardando…' : 'Guardar'}</Boton>
            <Boton variante="fantasma" onClick={() => setCasillas(null)}>Cancelar</Boton>
          </div>
        </form>
      )}
      {children}
    </section>
  )
}

type Tras = (porque: Promise<string | null>, dicho: string) => Promise<string | null>

function Cuentas({ d, puede, companyId, tras }: { d: DatosDeEmpresa; puede: boolean; companyId: string; tras: Tras }) {
  const [nueva, setNueva] = useState('')
  const [nota, setNota] = useState('')
  const [fallo, setFallo] = useState('')
  const enviar = async (porque: Promise<string | null>, dicho: string) => {
    setFallo('')
    const r = await tras(porque, dicho)
    if (r) setFallo(r)
    return r
  }
  return (
    <div className="lab-emp-cuentas" data-prueba="empresa-cuentas">
      <h4>Cuentas de cotización</h4>
      {d.cuentas.length === 0 && <p className="lab-eq-gris">Sin ninguna puesta.</p>}
      <ul className="lab-eq-centros">
        {d.cuentas.map((c) => <FilaCuenta key={c.cuenta} c={c} puede={puede} conMarca={d.con_marca} companyId={companyId} enviar={enviar} />)}
      </ul>
      {puede && d.cuentas_en_contratos.map((c) => (
        <p key={c}>Los contratos usan la {c}. <Boton onClick={() => void enviar(guardarCuenta(companyId, c), `Cuenta ${c} añadida.`)}>Añadirla</Boton></p>
      ))}
      {puede && (
        <form className="lab-emp-linea" onSubmit={(e) => {
          e.preventDefault()
          void enviar(guardarCuenta(companyId, nueva, { p_nota: nota.trim() || undefined }), 'Cuenta de cotización añadida.').then((r) => { if (!r) { setNueva(''); setNota('') } })
        }}>
          <input className="s-control" value={nueva} onChange={(e) => setNueva(e.target.value)} placeholder="28 0000000 00" aria-label="Cuenta de cotización nueva" data-prueba="empresa-cuenta-nueva" />
          <input className="s-control" value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Para qué es (si quieres)" aria-label="Para qué es" />
          <Boton type="submit" disabled={!nueva.trim()} data-prueba="empresa-cuenta-anadir">Añadir cuenta</Boton>
        </form>
      )}
      {fallo && <p className="s-aviso-lista" data-tono="falta" role="alert">{fallo}</p>}
    </div>
  )
}

function FilaCuenta({ c, puede, conMarca, companyId, enviar }: {
  c: Cuenta; puede: boolean; conMarca: boolean; companyId: string; enviar: Tras
}) {
  const [cnae, setCnae] = useState<string | null>(null)
  const [quitando, setQuitando] = useState(false)
  return (
    <li>
      <span>
        <b>{c.cuenta}</b>
        <small>{[c.principal ? 'Principal' : null, c.nota, c.actividad ? `CNAE ${c.actividad.codigo} (${c.actividad.version})` : 'Sin CNAE'].filter(Boolean).join(' · ')}</small>
      </span>
      {puede && (
        <span className="lab-emp-linea">
          {conMarca && (cnae === null
            ? <Boton variante="fantasma" onClick={() => setCnae(c.actividad?.version === '2025' ? c.actividad.codigo : '')}>CNAE</Boton>
            : <form className="lab-emp-linea" onSubmit={(e) => {
                e.preventDefault()
                void enviar(guardarActividad(companyId, c.cuenta, cnae.trim(), c.actividad?.version === '2025' ? c.actividad.desde : undefined), 'CNAE guardado.').then((r) => { if (!r) setCnae(null) })
              }}>
                <input className="s-control" value={cnae} onChange={(e) => setCnae(e.target.value)} inputMode="numeric" placeholder="CNAE de 2025" aria-label={`CNAE de la cuenta ${c.cuenta}`} />
                <Boton type="submit" variante="principal" disabled={!cnae.trim()}>Guardar</Boton>
                <Boton variante="fantasma" onClick={() => setCnae(null)}>Cancelar</Boton>
              </form>)}
          {!c.principal && <Boton variante="fantasma" onClick={() => void enviar(guardarCuenta(companyId, c.cuenta, { p_principal: true }), `La principal es ahora la ${c.cuenta}.`)}>Principal</Boton>}
          {!quitando
            ? <Boton variante="fantasma" onClick={() => setQuitando(true)}>Quitar</Boton>
            : <>
                <span>¿Quitar la {c.cuenta}?</span>
                <Boton onClick={() => void enviar(guardarCuenta(companyId, c.cuenta, { p_quitar: true }), `Cuenta ${c.cuenta} quitada.`)}>Sí, quitar</Boton>
                <Boton variante="fantasma" onClick={() => setQuitando(false)}>No</Boton>
              </>}
        </span>
      )}
    </li>
  )
}

function Sello({ d, companyId, tras }: { d: DatosDeEmpresa; companyId: string; tras: Tras }) {
  const [fallo, setFallo] = useState('')
  const enviar = async (porque: Promise<string | null>, dicho: string) => { setFallo(''); const r = await tras(porque, dicho); if (r) setFallo(r) }
  return (
    <div className="lab-emp-linea">
      <label className="lab-emp-fichero">
        {d.datos.sello_path ? 'Cambiar el sello' : 'Subir el sello'} (PNG, JPG o WebP, hasta 1 MB)
        <input type="file" accept="image/png,image/jpeg,image/webp" data-prueba="empresa-sello"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void enviar(subirSello(d.empresa.cuenta, companyId, f, (d.datos.sello_path as string) || null), `Sello puesto: «${f.name}».`) }} />
      </label>
      {!!d.datos.sello_path && <Boton variante="fantasma" onClick={() => void enviar(quitarSello(companyId, String(d.datos.sello_path)), 'Sello quitado.')}>Quitar el sello</Boton>}
      {fallo && <p className="s-aviso-lista" data-tono="falta" role="alert">{fallo}</p>}
    </div>
  )
}

function Centro({ c, convenios, puede, guardar }: { c: CentroDatos; convenios: Convenio[]; puede: boolean; guardar: Guardar }) {
  const telefono = c.datos.telefono ?? c.telefono_local
  return (
    <Bloque titulo={c.nombre} prueba={`empresa-centro`} campos={CENTRO} fila={{ ...c.datos, telefono }} convenios={convenios} puede={puede} guardar={guardar}
      antes={<Dato etiqueta="Dirección" valor={c.direccion} />}
      pistas={c.telefono_local ? { telefono: `Vacío: el del local, ${c.telefono_local}` } : undefined} />
  )
}
