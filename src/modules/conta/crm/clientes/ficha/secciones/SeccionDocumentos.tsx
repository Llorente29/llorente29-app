// FD14 · Sección «Documentos» (§4.14). La ficha es la biblia del cliente: lo que el despacho debe tener de él, si lo tiene,
// si caducó y si se le pidió. Regla 7: los requeridos se ven todos (también los que tiene), ordenados con lo que falta y lo
// caducado arriba; los archivos se ven todos, también las versiones anteriores y los archivados. Regla 8: subir, archivar
// y pedir contestan con contenido o fallan en pantalla. «Pedir al cliente» escribe el correo y solo sale al pulsar
// «Enviar»: por la cola de la bandeja, con el Gmail de quien escribe y la firma del despacho.
import { useMemo, useRef, useState, type DragEvent } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { Archive, ArchiveRestore, Download, Mail, Paperclip, Upload, X } from 'lucide-react'
import { Chip } from '@/modules/conta/crm/piel/Piel'
import * as canal from '@/modules/conta/crm/canal'
import { conFirma, firmaDe } from '@/modules/conta/crm/firmaModelo'
import { Esqueleto, Tarjeta, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import { diaMadridDe } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import {
  archivarDocumento, cabecera, enlaceDocumento, leerDocumentos, ponerDeSerie, subirDocumento,
} from '@/modules/conta/crm/clientes/ficha/apiDocumentos'
import {
  contarRequeridos, diasParaCaducar, ETIQUETA_ESTADO, fechaCorta, lineaRequerido, ordenarRequeridos, pedibles, problemaArchivo,
  proximoLunes, repartirArchivos, sugerirRequerido, tamanoLegible, textoPeticion, TONO_ESTADO, AVISO_CADUCA_DIAS,
  type ArchivoCliente, type DocumentosCliente, type RequeridoCliente,
} from '@/modules/conta/crm/clientes/ficha/modeloDocumentos'
import { clavePapeles, leerComo, pedirPapeles } from '@/modules/conta/crm/documentosPedidos/api'
import { fraseReclamar, leerSueltos } from '@/modules/conta/crm/documentosPedidos/modelo'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/ficha/documentos.css'

function tipoCorto(a: ArchivoCliente): string {
  const m = a.tipo_mime ?? ''
  if (m === 'application/pdf') return 'PDF'
  if (m.startsWith('image/')) return 'Imagen'
  if (/word|officedocument\.word/.test(m)) return 'Word'
  if (/excel|spreadsheet/.test(m)) return 'Excel'
  if (/pkcs12/.test(m)) return 'Certificado'
  return (a.nombre.match(/\.([a-z0-9]{1,5})$/i)?.[1] ?? 'Archivo').toUpperCase()
}

/** Lo que sube el cliente desde su enlace va a la carpeta de su petición (conta_crm_papeles_entrar). */
const subidoPorCliente = (ruta: string) => ruta.includes('/papeles-')

/** Elegir como qué se guarda (y hasta cuándo vale) antes de subir. */
function DialogoGuardar({ archivo, requeridos, fijo, alCancelar, alGuardar }: {
  archivo: File; requeridos: RequeridoCliente[]; fijo: string | null
  alCancelar: () => void; alGuardar: (requerido: string | null, caducaEl: string | null) => void
}) {
  const [req, setReq] = useState<string>(fijo ?? sugerirRequerido(archivo.name, requeridos) ?? '')
  const [caduca, setCaduca] = useState('')
  const elegido = requeridos.find((r) => r.id === req)
  return (
    <>
      <div className="fdoc-velo" onClick={alCancelar} aria-hidden />
      <div className="fdoc-dialogo" role="dialog" aria-modal="true" aria-label={`Guardar ${archivo.name}`}>
        <header><h3>Guardar «{archivo.name}»</h3><p>{tamanoLegible(archivo.size)} · en los documentos del cliente</p></header>
        <div className="fdoc-dialogo-cuerpo">
          <label className="fdoc-campo">Como
            <select value={req} onChange={(e) => setReq(e.target.value)}>
              <option value="">Otro documento (sin requerido)</option>
              {requeridos.map((r) => <option key={r.id} value={r.id}>{r.nombre} · {ETIQUETA_ESTADO[r.estado].toLowerCase()}</option>)}
            </select>
          </label>
          <label className="fdoc-campo">Caduca el (opcional)
            <input type="date" value={caduca} onChange={(e) => setCaduca(e.target.value)} />
          </label>
          {elegido?.caduca_meses && !caduca && <p className="fdoc-nota">Sin fecha, caduca a los {elegido.caduca_meses} meses de hoy, como dice la lista del despacho.</p>}
          {elegido?.archivo_id && <p className="fdoc-nota">Ya tiene uno: el que hay queda como versión anterior, no se pisa.</p>}
        </div>
        <footer>
          <button className="eq-boton" onClick={alCancelar}>Cancelar</button>
          <button className="eq-boton eq-boton-accion" onClick={() => alGuardar(req || null, caduca || null)}><Upload size={14} aria-hidden />Guardar</button>
        </footer>
      </div>
    </>
  )
}

/** «Pedir al cliente»: elegir lo que falta, revisar el correo y enviarlo (solo al pulsar). */
function DialogoPedir({ cuenta, partyId, nombre, datos, hoy, alCerrar, alPedido }: {
  cuenta: string; partyId: string; nombre: string; datos: DocumentosCliente; hoy: string; alCerrar: () => void; alPedido: (texto: string) => void
}) {
  const lista = pedibles(datos.requeridos)
  const [marcados, setMarcados] = useState<string[]>(lista.map((r) => r.id))
  const inicial = textoPeticion(nombre, lista.map((r) => r.nombre))
  const [asunto, setAsunto] = useState(inicial.asunto)
  const [texto, setTexto] = useState(inicial.texto)
  const [tocado, setTocado] = useState(false)
  const [recordar, setRecordar] = useState(proximoLunes(hoy))
  const [otras, setOtras] = useState('')
  const [reclamar, setReclamar] = useState(true)
  const comoQ = useQuery({ queryKey: [...clavePapeles(cuenta), 'como'], staleTime: 60_000, queryFn: () => leerComo(cuenta) })
  const como = comoQ.data, sueltos = leerSueltos(otras), cuantas = marcados.length + sueltos.length
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const firmaQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'firma'], staleTime: 300_000, queryFn: () => canal.firma(cuenta) })
  const firma = firmaDe(firmaQ.data)
  const escribir = (ids: string[], escrito: string) => {
    if (tocado) return
    const t = textoPeticion(nombre, [...lista.filter((r) => ids.includes(r.id)).map((r) => r.nombre), ...leerSueltos(escrito)])
    setAsunto(t.asunto); setTexto(t.texto)
  }
  const alternar = (id: string) => {
    const nuevos = marcados.includes(id) ? marcados.filter((x) => x !== id) : [...marcados, id]
    setMarcados(nuevos); escribir(nuevos, otras)
  }
  const enviar = async () => {
    setEnviando(true); setFallo(null)
    try {
      const r = await pedirPapeles(cuenta, partyId, { requeridos: marcados, sueltos, asunto, texto: conFirma(texto, firma), recordar, reclamar })
      alPedido(r.texto)
    } catch (e) {
      setFallo(e instanceof Error ? e.message : String(e))
    } finally { setEnviando(false) }
  }
  return (
    <>
      <div className="fdoc-velo" onClick={alCerrar} aria-hidden />
      <div className="fdoc-dialogo" role="dialog" aria-modal="true" aria-label="Pedir documentos al cliente">
        <header>
          <h3>Pedir documentos a {nombre}</h3>
          <p>{datos.para ? <>Sale a <strong>{datos.para}</strong> desde tu correo de Nexo, con la firma del despacho. Nada sale hasta que pulses «Enviar».</> : 'Este cliente no tiene correo en su ficha de Nexo: añádelo antes de pedir.'}</p>
        </header>
        <div className="fdoc-dialogo-cuerpo">
          <fieldset className="fdoc-marcas" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="fdoc-campo" style={{ marginBottom: 4 }}>Qué pedir</legend>
            {!lista.length && <span className="fdoc-nota">De la lista del despacho no le falta nada por pedir.</span>}
            {lista.map((r) => (
              <label key={r.id} className="fdoc-marca">
                <input type="checkbox" checked={marcados.includes(r.id)} onChange={() => alternar(r.id)} />
                {r.nombre}<Chip tono={TONO_ESTADO[r.estado]}>{ETIQUETA_ESTADO[r.estado]}</Chip>
              </label>
            ))}
          </fieldset>
          <label className="fdoc-campo">Otras cosas, una por línea (opcional)
            <textarea className="fdoc-otras" value={otras} placeholder="La factura de la luz de marzo" onChange={(e) => { setOtras(e.target.value); escribir(marcados, e.target.value) }} />
          </label>
          <label className="fdoc-campo">Asunto<input value={asunto} onChange={(e) => { setAsunto(e.target.value); setTocado(true) }} /></label>
          <label className="fdoc-campo">Correo<textarea value={texto} onChange={(e) => { setTexto(e.target.value); setTocado(true) }} /></label>
          <p className="fdoc-nota">Donde pone {'{enlace}'} irá su enlace para subirlos.{firma ? ' Debajo irá la firma del despacho.' : ''}</p>
          <label className="fdoc-marca"><input type="checkbox" checked={reclamar && !!como?.encendido} disabled={!como?.encendido || !como.hay_correo} onChange={(e) => setReclamar(e.target.checked)} />Recordárselo solo hasta que llegue</label>
          {como && <p className="fdoc-nota">{fraseReclamar(como)}{!como.encendido && como.puedo_encender && <> <Link to={rutaConta('crm/documentos')}>Encenderlos</Link></>}</p>}
          <label className="fdoc-campo">{reclamar && como?.encendido ? 'Tarea para ti si no contesta, como pronto el' : 'Si falta algo, crear una tarea el'}
            <input type="date" value={recordar} min={hoy} onChange={(e) => setRecordar(e.target.value)} />
          </label>
          {fallo && <div className="fdoc-error" role="alert">No se ha enviado: {fallo}</div>}
        </div>
        <footer>
          <button className="eq-boton" onClick={alCerrar}>Cancelar</button>
          <button className="eq-boton eq-boton-accion" disabled={enviando || !cuantas || !recordar || !datos.para || !texto.trim()} onClick={() => void enviar()}>
            <Mail size={14} aria-hidden />{enviando ? 'Enviando…' : `Enviar · ${cuantas} documento${cuantas === 1 ? '' : 's'}`}
          </button>
        </footer>
      </div>
    </>
  )
}

function FilaRequerido({ r, hoy, puede, alSubir, alPedir }: { r: RequeridoCliente; hoy: string; puede: boolean; alSubir: () => void; alPedir: () => void }) {
  const linea = lineaRequerido(r, hoy)
  const d = diasParaCaducar(r.caduca_el, hoy)
  const tono = r.estado === 'caducado' ? 'rojo' : r.estado === 'tiene' && d != null && d <= AVISO_CADUCA_DIAS ? 'ambar' : undefined
  return (
    <li className="fdoc-fila">
      <div style={{ display: 'grid', gap: 3, minWidth: 0 }}>
        <div className="fdoc-fila-principal">
          <span className="fdoc-nombre">{r.nombre}</span>
          <Chip tono={TONO_ESTADO[r.estado]}>{ETIQUETA_ESTADO[r.estado]}</Chip>
        </div>
        {linea && <span className="fdoc-linea" data-tono={tono}>{linea}</span>}
      </div>
      {puede && (
        <div className="fdoc-acciones">
          {(r.estado === 'falta' || r.estado === 'caducado') && (
            <button className="eq-boton eq-boton-chico" onClick={alPedir} aria-label={`Pedir ${r.nombre} al cliente`}><Mail size={12} aria-hidden />Pedir</button>
          )}
          <button className="eq-boton eq-boton-chico" onClick={alSubir} aria-label={`Subir ${r.nombre}`}>
            <Upload size={12} aria-hidden />{r.estado === 'tiene' || r.estado === 'caducado' ? 'Sustituir' : 'Subir'}
          </button>
        </div>
      )}
    </li>
  )
}

export default function SeccionDocumentos({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId, nombre, ahora } = ctx
  const hoy = diaMadridDe(ahora)
  const avisar = useAviso()
  const qc = useQueryClient()
  const clave = ['crm', cuenta, 'documentos', partyId]
  const docQ = useQuery({ queryKey: clave, staleTime: 60_000, queryFn: () => leerDocumentos(cuenta, partyId) })
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], staleTime: 300_000, queryFn: () => canal.personas(cuenta) })
  const nombres = useMemo(() => new Map((personasQ.data ?? []).map((p) => [p.user_id, p.nombre])), [personasQ.data])
  const entrada = useRef<HTMLInputElement>(null)
  const [paraRequerido, setParaRequerido] = useState<string | null>(null)
  const [pendiente, setPendiente] = useState<{ archivo: File; fijo: string | null } | null>(null)
  const [subiendo, setSubiendo] = useState<string | null>(null)
  const [encima, setEncima] = useState(false)
  const [pidiendo, setPidiendo] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const d = docQ.data
  const requeridos = useMemo(() => ordenarRequeridos(d?.requeridos ?? [], hoy), [d?.requeridos, hoy])
  const cuenta3 = contarRequeridos(requeridos)
  const { vigentes, anteriores, archivados } = repartirArchivos(d?.archivos ?? [])
  const nombreReq = useMemo(() => new Map((d?.requeridos ?? []).map((r) => [r.id, r.nombre])), [d?.requeridos])
  const puede = ctx.yo != null
  const refrescar = () => qc.invalidateQueries({ queryKey: clave })

  const elegido = async (archivo: File | undefined, fijo: string | null) => {
    setFallo(null)
    if (!archivo) return
    const problema = problemaArchivo(archivo.name, archivo.size, await cabecera(archivo))
    if (problema) { setFallo(problema); avisar(problema, { mal: true }); return }
    setPendiente({ archivo, fijo })
  }
  const guardar = async (requerido: string | null, caducaEl: string | null) => {
    if (!pendiente) return
    const { archivo } = pendiente
    setPendiente(null); setSubiendo(archivo.name)
    try {
      const r = await subirDocumento(cuenta, partyId, archivo, archivo.name, { requerido, caducaEl })
      avisar(r.texto)
      await refrescar()
    } catch (e) {
      const t = e instanceof Error ? e.message : String(e)
      setFallo(t); avisar(t, { mal: true })
    } finally { setSubiendo(null) }
  }
  const archivar = async (a: ArchivoCliente, si: boolean) => {
    try { avisar(await archivarDocumento(a.id, si)); await refrescar() } catch (e) {
      avisar(e instanceof Error ? e.message : String(e), { mal: true })
    }
  }
  const abrir = async (a: ArchivoCliente, bajar: boolean) => {
    try { window.open(await enlaceDocumento(a.ruta, bajar ? a.nombre : undefined), '_blank', 'noopener') } catch (e) {
      avisar(e instanceof Error ? e.message : String(e), { mal: true })
    }
  }
  const soltar = (e: DragEvent) => {
    e.preventDefault(); setEncima(false)
    if (puede) void elegido(e.dataTransfer.files?.[0], null)
  }
  const ponerLista = async () => {
    try { avisar(await ponerDeSerie(cuenta)); await refrescar() } catch (e) { avisar(e instanceof Error ? e.message : String(e), { mal: true }) }
  }

  if (docQ.isLoading) return <Tarjeta titulo="Requeridos"><Esqueleto filas={4} /></Tarjeta>
  if (docQ.isError || !d) {
    return <Tarjeta titulo="Requeridos"><div className="fdoc-error" role="alert">No se han podido leer los documentos: {(docQ.error as Error)?.message ?? 'sin respuesta'}</div></Tarjeta>
  }

  const fila = (a: ArchivoCliente, marca: 'anterior' | 'archivado' | null) => (
    <tr key={a.id} data-apagada={marca != null}>
      <td>
        <div style={{ display: 'grid', gap: 2 }}>
          <button className="fdoc-enlace" onClick={() => void abrir(a, false)} title={`Abrir ${a.nombre}`}>{a.nombre}</button>
          <span className="fdoc-linea">
            {a.requerido_id ? nombreReq.get(a.requerido_id) ?? 'Requerido desactivado' : 'Otro documento'}
            {a.origen === 'correo' ? ' · llegó por correo' : ''}
            {a.caduca_el ? ` · caduca el ${fechaCorta(a.caduca_el)}` : ''}
          </span>
          {marca && <span><Chip tono="gris">{marca === 'anterior' ? 'Versión anterior' : `Archivado el ${fechaCorta(diaMadridDe(a.archivado_at!))}`}</Chip></span>}
        </div>
      </td>
      <td className="fdoc-col-tipo">{tipoCorto(a)}</td>
      <td className="fdoc-col-quien">{a.subido_por ? nombres.get(a.subido_por) ?? 'Alguien del despacho' : subidoPorCliente(a.ruta) ? 'El cliente' : 'Sumied'}</td>
      <td className="fdoc-num">{fechaCorta(diaMadridDe(a.creado_at))} · {tamanoLegible(a.bytes)}</td>
      <td className="fdoc-num" style={{ textAlign: 'right' }}>
        <span className="fdoc-acciones">
          <button className="eq-boton eq-boton-chico" onClick={() => void abrir(a, true)} aria-label={`Bajar ${a.nombre}`} title="Bajar"><Download size={12} aria-hidden /></button>
          {puede && (marca === 'archivado'
            ? <button className="eq-boton eq-boton-chico" onClick={() => void archivar(a, false)} aria-label={`Sacar ${a.nombre} de Archivados`} title="Sacar de Archivados"><ArchiveRestore size={12} aria-hidden /></button>
            : <button className="eq-boton eq-boton-chico" onClick={() => void archivar(a, true)} aria-label={`Archivar ${a.nombre}`} title="Archivar"><Archive size={12} aria-hidden /></button>)}
        </span>
      </td>
    </tr>
  )

  return (
    <div className="fdoc">
      <div className="fdoc-barra">
        <span className="fdoc-cuenta"><strong>{cuenta3.texto}</strong>{d.tipo_cliente ? '' : ' · sin tipo de cliente: se piden los de todos'}</span>
        {puede && (
          <span className="fdoc-barra-der">
            <button className="eq-boton eq-boton-chico" onClick={() => { setParaRequerido(null); entrada.current?.click() }}><Upload size={12} aria-hidden />Subir</button>
            <button className="eq-boton eq-boton-chico eq-boton-accion" onClick={() => setPidiendo(true)}><Mail size={12} aria-hidden />Pedir al cliente</button>
          </span>
        )}
        <input ref={entrada} type="file" hidden onChange={(e) => { void elegido(e.target.files?.[0], paraRequerido); e.target.value = '' }} />
      </div>
      {fallo && (
        <div className="fdoc-error" role="alert" style={{ display: 'flex', gap: 8, alignItems: 'start' }}>
          <span style={{ flex: 1 }}>{fallo}</span>
          <button className="eq-boton eq-boton-chico" onClick={() => setFallo(null)} aria-label="Cerrar el aviso"><X size={12} aria-hidden /></button>
        </div>
      )}

      <Tarjeta titulo="Requeridos" sub={cuenta3.texto} sinCuerpo
        pie={<span>La lista la define el despacho por tipo de cliente{d.puede_ajustar ? ' (en Ajustes de Nexo)' : ''}.</span>}>
        {requeridos.length ? (
          <ul className="fdoc-lista" aria-label="Documentos requeridos">
            {requeridos.map((r) => (
              <FilaRequerido key={r.id} r={r} hoy={hoy} puede={puede}
                alSubir={() => { setParaRequerido(r.id); entrada.current?.click() }} alPedir={() => setPidiendo(true)} />
            ))}
          </ul>
        ) : (
          <div className="fdoc-pista" style={{ borderTop: 0 }}>
            El despacho aún no tiene lista de documentos requeridos.
            {d.puede_ajustar && <> <button className="eq-boton eq-boton-chico" onClick={() => void ponerLista()}>Poner la lista de serie</button></>}
          </div>
        )}
      </Tarjeta>

      <div className={`fdoc-soltar`} data-encima={encima}
        onDragOver={(e) => { if (puede) { e.preventDefault(); setEncima(true) } }} onDragLeave={() => setEncima(false)} onDrop={soltar}>
        <Tarjeta titulo="Archivos" sub={`${vigentes.length} vigente${vigentes.length === 1 ? '' : 's'}${anteriores.length ? ` · ${anteriores.length} anterior${anteriores.length === 1 ? '' : 'es'}` : ''}${archivados.length ? ` · ${archivados.length} archivado${archivados.length === 1 ? '' : 's'}` : ''}`} sinCuerpo>
          {subiendo && <div style={{ padding: '10px 14px', display: 'grid', gap: 6 }}><span className="fdoc-linea"><Paperclip size={11} aria-hidden /> Subiendo «{subiendo}»…</span><div className="fdoc-progreso" role="progressbar" aria-label={`Subiendo ${subiendo}`}><i /></div></div>}
          {d.archivos.length ? (
            <table className="fdoc-tabla">
              <thead><tr><th>Nombre</th><th className="fdoc-col-tipo">Tipo</th><th className="fdoc-col-quien">Subido por</th><th>Fecha · tamaño</th><th aria-label="Acciones" /></tr></thead>
              <tbody>
                {vigentes.map((a) => fila(a, null))}
                {anteriores.map((a) => fila(a, 'anterior'))}
                {archivados.map((a) => fila(a, 'archivado'))}
              </tbody>
            </table>
          ) : null}
          <div className="fdoc-pista" style={d.archivos.length ? undefined : { borderTop: 0 }}>
            {d.archivos.length ? 'Arrastra aquí un archivo para guardarlo en sus documentos.' : 'Aún no hay archivos de este cliente. Arrastra uno aquí o usa «Subir».'}
            {' '}Máximo 25 MB: PDF, imagen, Office, certificado o texto.
          </div>
        </Tarjeta>
      </div>

      {pendiente && <DialogoGuardar archivo={pendiente.archivo} requeridos={requeridos} fijo={pendiente.fijo} alCancelar={() => setPendiente(null)} alGuardar={(r, c) => void guardar(r, c)} />}
      {pidiendo && <DialogoPedir cuenta={cuenta} partyId={partyId} nombre={nombre} datos={{ ...d, requeridos }} hoy={hoy}
        alCerrar={() => setPidiendo(false)} alPedido={(t) => { setPidiendo(false); avisar(t); void refrescar() }} />}
    </div>
  )
}
