// src/modules/conta/laboral/empresa/DatosEmpresa.tsx
//
// «Ficha de empresa» › La empresa (ASP5): Seguridad Social y sus cuentas, convenio y pagas, representante y Hacienda; al lado,
// la imagen del recibo, a dónde ir y lo que aún no se hace. Lo que ya es de la empresa (dirección, logotipo) se enseña y se
// cambia donde siempre.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaTuEmpresa, CONTA, rutaConta } from '@/config/navegacion'
import { Boton, Tarjeta } from '@/modules/conta/diseno'
import { useLeerConservando } from '@/modules/conta/libros/contexto'
import {
  CONVENIO_Y_PAGAS, HACIENDA, REPRESENTANTE, SEGURIDAD_SOCIAL, faltanDe,
  type Cuenta, type DatosDeEmpresa,
} from '../equipo/datosEmpresa'
import { guardarActividad, guardarCuenta, guardarEmpresa, leerDatosEmpresa, quitarSello, subirSello } from '../equipo/datosEmpresaService'
import { Bloque, Dato, type Guardar } from './Bloque'

export default function DatosEmpresa({ companyId }: { companyId: string }) {
  // Al releer tras guardar se queda lo que había a la vista: nada parpadea.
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
  if (leido.cargando && !d) return <p className="s-apoyo" role="status">Leyendo los datos de la empresa…</p>
  if (!d) return <p className="s-apoyo">Los datos laborales de la empresa solo los ve quien tiene el permiso de Laboral.</p>
  const faltan = faltanDe(d)
  const puede = d.puede_cambiar
  const fila = { ...d.datos, hacienda: d.empresa.hacienda }
  const empresa: Guardar = (c) => tras(guardarEmpresa(companyId, c), 'Datos de la empresa guardados.')
  const rep = d.representante_ficha
  const conRep = rep && !d.datos.representante_nombre
    ? { ...fila, representante_nombre: rep.nombre, representante_cargo: rep.cargo, representante_nif: rep.nif }
    : fila

  return (
    <>
      {faltan.length > 0 && <p className="s-aviso-lista" data-tono="falta" data-prueba="empresa-faltan"><b>{faltan.length === 1 ? 'Falta 1 dato' : `Faltan ${faltan.length} datos`}:</b> {faltan.join(', ')}.</p>}
      {hecho && <p className="s-aviso-lista" data-tono="seguro" role="status">{hecho}</p>}
      <div className="s-persona-columnas" data-prueba="equipo-datos-empresa">
        <div className="s-persona-principal">
          <Bloque titulo="Seguridad Social" que="Régimen, cuentas de cotización, mutua y oficina de empleo." prueba="empresa-ss"
            campos={SEGURIDAD_SOCIAL} fila={fila} convenios={d.convenios} puede={puede} guardar={empresa}
            antes={<><Dato etiqueta="NIF" valor={d.empresa.nif} /></>} despues={<Dato etiqueta="Tipo de empresa" valor={d.empresa.tipo} />}>
            <Cuentas d={d} puede={puede} companyId={companyId} tras={tras} />
          </Bloque>

          <Bloque titulo="Convenio, pagas y calendario" que="El convenio de la empresa. Su centro o cada persona pueden tener otro." prueba="empresa-convenio"
            campos={CONVENIO_Y_PAGAS} fila={fila} convenios={d.convenios} puede={puede} guardar={empresa} />

          <Bloque titulo="Dirección y representante" que="Contacto y quién firma los contratos." prueba="empresa-representante"
            campos={REPRESENTANTE} fila={conRep} convenios={d.convenios} puede={puede} guardar={empresa}
            antes={<><Dato etiqueta="Dirección" valor={d.empresa.direccion} /><Dato etiqueta="Teléfono" valor={d.empresa.telefono} /><Dato etiqueta="Correo" valor={d.empresa.correo} /></>}>
            <Link className="s-persona-enlace" to={rutaTuEmpresa()}>Cambiar la dirección y el contacto en Tu empresa</Link>
          </Bloque>

          <Bloque titulo="Hacienda" que="Administración, régimen fiscal y cuándo se repasa el IRPF." prueba="empresa-hacienda"
            campos={HACIENDA} fila={fila} convenios={d.convenios} puede={puede} guardar={empresa} />
        </div>
        <div className="s-persona-lateral">
          <div data-prueba="empresa-recibo">
            <Tarjeta titulo="Imagen del recibo">
              <dl className="ficha-datos">
                <Dato etiqueta="Logotipo" valor={d.empresa.logo ? 'Puesto' : null} />
                <Dato etiqueta="Sello" valor={d.datos.sello_path ? 'Puesto' : null} />
              </dl>
              <Link className="s-persona-enlace" to={rutaTuEmpresa()}>Cambiar el logotipo en Tu empresa</Link>
              {puede && <Sello d={d} companyId={companyId} tras={tras} />}
            </Tarjeta>
          </div>
          <Tarjeta titulo="Ir a">
            <ul className="ficha-lista-simple">
              <li><Link className="s-persona-enlace" to={rutaConta(CONTA.rutas.laboralPagina, { pagina: 'centros' })}>Centros de trabajo ({d.centros.length})</Link></li>
              <li><Link className="s-persona-enlace" to={rutaConta(CONTA.rutas.laboral)}>Trabajadores</Link></li>
              <li><Link className="s-persona-enlace" to={rutaTuEmpresa()}>Tu empresa</Link></li>
            </ul>
          </Tarjeta>
          <Tarjeta titulo="Pendiente">
            <ul className="ficha-lista-simple s-apoyo">
              <li>Cómo se reparten las nóminas: llega con el portal de cada trabajador.</li>
              <li>Desde qué cuenta se paga: llega con los pagos al banco.</li>
            </ul>
          </Tarjeta>
        </div>
      </div>
    </>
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
      <h3 className="ficha-subtitulo">Cuentas de cotización</h3>
      {d.cuentas.length === 0 && <p className="s-apoyo">Sin ninguna puesta.</p>}
      <ul className="ficha-lista lab-emp-lista">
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
