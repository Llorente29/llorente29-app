// src/modules/conta/crm/embudos/clientes/FichaCliente.tsx
//
// EMB2 · Un cliente nuevo, abierto a pantalla completa (maqueta «Negocio», aprobada por Julio el 23/12):
//   · Arriba: llamar, correo, WhatsApp y su recorrido, con el paso de ahora en color. Se pulsa otro paso y se mueve.
//   · Izquierda: el importe en grande y sus datos, que se cambian ahí mismo; y en pestañas, el equipo, los documentos y lo que
//     han hecho las automatizaciones.
//   · Derecha: escribir (nota, tarea, llamada, WhatsApp o correo), lo que hay por hacer y todo lo que ha pasado.
// Los copiados de Bitrix24 se leen y se les puede escribir y crear tareas; sus datos y su paso se cambian allí.
import { telefonoParaLlamar } from '@/modules/conta/crm/modelo'
import { useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, CalendarClock, Check, CheckCircle2, Euro, ExternalLink, FileText, Mail, MessageCircle, PenLine, Phone, Settings2, StickyNote, type LucideIcon } from 'lucide-react'
import { diaYHora } from '@/lib/fechas'
import { rutaConta } from '@/config/navegacion'
import { useEjecuciones, useHistorial, useReglas } from '@/modules/conta/crm/useCrm'
import Comentarios, { type PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import * as tareas from '@/modules/conta/crm/tareas/api'
import { SubirArchivo } from '@/modules/conta/crm/tareas/piezasTarea'
import { diaCorto, estaAbierta, fechaDeFila, plazo, type ArchivoAdjunto } from '@/modules/conta/crm/tareas/modelo'
import { tamano } from '@/modules/conta/crm/bandejaModelo'
import type { Hacer } from '../PanelEmbudo'
import { BotonQuien, type AbrirPersona } from '../piezas'
import { siguientePaso, type PasoEmbudo } from '../modelo'
import { elegibles, loQueFalta, MOTIVO } from './pide'
import * as api from './api'
import EscribirFicha from './EscribirFicha'
import { eur, historialDe, leerImporte, opcionesDe, tiempoEnPaso, type Campo, type ColumnaClientes, type Fuente, type IconoHecho, type Prospecto, type TarjetaCliente } from './modelo'
import FirmasFicha from './FirmasFicha'
import HacerDocumento from './HacerDocumento'
import MandarFirma from './MandarFirma'
import MandarPresupuesto from './MandarPresupuesto'
import PonerCita from './PonerCita'
import PresupuestosFicha from './PresupuestosFicha'
import type { Escribir } from './piezas'

const ICONO: Record<IconoHecho, LucideIcon> = { whatsapp: MessageCircle, correo: Mail, llamada: Phone, nota: StickyNote, tarea: CheckCircle2, paso: ArrowRight, cambio: Settings2, pago: Euro, firma: PenLine }
const PESTANAS = [['datos', 'Datos'], ['equipo', 'Equipo'], ['documentos', 'Documentos'], ['automatizaciones', 'Automatizaciones']] as const
type Pestana = (typeof PESTANAS)[number][0]
const ESTADO_EJECUCION: Record<string, string> = { pendiente: 'A punto de empezar', esperando: 'Esperando', hecha: 'Hecha', revisar: 'Ha fallado, hay que mirarla', cancelada: 'Cancelada' }

export default function FichaCliente({ cuenta, t, cols, campos, fuente, yo, personas, nombreDe, ocupado, hacer, escribir, ponerEscribir, alMover, abrirPersona, alCambiarEmbudo, embudo, alVolver, decir, aPlantillas }: {
  cuenta: string; t: TarjetaCliente; cols: ColumnaClientes[]; campos: readonly Campo[]; fuente: Fuente; yo: string | null; personas: PersonaChat[]; nombreDe: (u: string | null) => string
  ocupado: boolean; hacer: Hacer; escribir: Escribir; ponerEscribir: (e: Escribir) => void; alMover: ((t: TarjetaCliente, a: PasoEmbudo) => void) | null; abrirPersona: AbrirPersona | null
  /** Abre el menú con los pasos de los demás embudos; null si no hay otro. */
  alCambiarEmbudo: ((ancla: HTMLElement) => void) | null; embudo: string
  /** EMB9 · A las plantillas de documento del despacho. */
  aPlantillas: () => void
  alVolver: () => void; decir: (ok: boolean, texto: string) => void
}) {
  const [pestana, setPestana] = useState<Pestana>('datos')
  const [filtro, setFiltro] = useState<'' | 'conversacion' | 'cambio'>('')
  const [quitando, setQuitando] = useState(false)
  const [presupuesto, setPresupuesto] = useState(false)
  const [documento, setDocumento] = useState(false)
  const [cita, setCita] = useState(false)
  const [firmar, setFirmar] = useState<ArchivoAdjunto | null>(null)
  const f = t.ficha
  const soloLectura = fuente.deBitrix
  const tareasQ = useQuery({ queryKey: ['crm', 'tareas', cuenta, 'ficha', t.id], queryFn: () => tareas.leerTareas(cuenta, 'ficha', { registro_id: t.id }) })
  const historialQ = useHistorial(t.id)
  const archivosQ = useQuery({ queryKey: ['crm', 'ficha', t.id, 'archivos'], queryFn: () => tareas.leerArchivos('registro', t.id) })
  const conversacionesQ = useQuery({ queryKey: ['crm', 'ficha', t.id, 'conversaciones'], queryFn: () => api.leerConversaciones(cuenta, t.id) })
  const firmasQ = useQuery({ queryKey: ['crm', 'ficha', t.id, 'firmas'], queryFn: () => api.leerFirmas(t.id), refetchInterval: 60_000 })
  const presupuestosQ = useQuery({ queryKey: ['crm', 'ficha', t.id, 'presupuestos'], queryFn: () => api.leerPresupuestos(t.id), refetchInterval: 60_000 })
  const presupuestos = presupuestosQ.data ?? []
  const ejecucionesQ = useEjecuciones(t.id)
  const reglasQ = useReglas(cuenta, fuente.objetoId)
  const abiertas = (tareasQ.data ?? []).filter((x) => estaAbierta(x.estado) && !x.padre_id)
  const pasos = useMemo(() => cols.map((c) => c.paso), [cols])
  const hechos = useMemo(() => historialDe(historialQ.data ?? [], { pasos, campos, persona: nombreDe }), [historialQ.data, pasos, campos, nombreDe])
  const vistos = hechos.filter((h) => !filtro || h.clase === filtro)
  const archivos = archivosQ.data ?? [], ejecuciones = ejecucionesQ.data ?? []
  const camino = cols.filter((c) => c.paso.id !== 'sin-paso' && (c.paso.cierre !== 'perdido' || c.paso.id === t.paso.id))
  const aqui = camino.findIndex((c) => c.paso.id === t.paso.id)
  const color = cols.find((c) => c.paso.id === t.paso.id)?.color
  const perdido = cols.find((c) => c.paso.cierre === 'perdido')?.paso
  // EMB3 · Lo que pide el paso para seguir, dicho en su sitio antes de intentar moverlo.
  const sigue = alMover && siguientePaso(pasos, t.paso)
  const pide = new Set(sigue ? loQueFalta(f, pasos, t.paso, sigue, campos).obligatorios : [])
  const falta = (campo: string) => (sigue && pide.has(campo) ? `hace falta para pasar a «${sigue.nombre}»` : undefined)
  const cifra: Record<Pestana, number> = { datos: 0, equipo: 0, documentos: archivos.length, automatizaciones: ejecuciones.length }
  const guardar = (cambios: Parameters<typeof api.guardar>[1], frase: string) => hacer(async () => { await api.guardar(f, cambios); return frase })

  const hecha = (x: (typeof abiertas)[number]) => void hacer(async () => {
    await tareas.cambiarTarea(x.id, { estado: 'hecha' })
    const texto = `Hecho: «${x.titulo}».`
    // Al cerrar una que se repite nace la siguiente: deshacerlo no la quitaría (como en Tareas).
    return x.repetir ? texto : { texto, deshacer: async () => { await tareas.cambiarTarea(x.id, { estado: x.estado }); return `«${x.titulo}» vuelve a estar por hacer.` } }
  })

  return (
    <div className="cln-ficha">
      <header className="cln-cab">
        <div className="cln-cab-linea">
          <button type="button" className="tar-icono tf-cuadro" aria-label="Volver al embudo" title="Volver al embudo (Esc)" onClick={alVolver}><ArrowLeft size={17} /></button>
          <div className="cln-cab-nombre"><h1>{t.nombre}</h1><span>{[t.tipo, `en ${fuente.deBitrix ? `${fuente.nombre}, de Bitrix24` : embudo}`].filter(Boolean).join(', ')}</span></div>
          {t.telefono ? <a className="tar-boton" href={telefonoParaLlamar(t.telefono)} onClick={() => ponerEscribir('llamada')}><Phone size={15} aria-hidden />Llamar</a> : null}
          {t.correo && <button type="button" className="tar-boton" onClick={() => ponerEscribir('correo')}><Mail size={15} aria-hidden />Correo</button>}
          {(t.telefono || t.sinContestar) && <button type="button" className="tar-boton" onClick={() => ponerEscribir('whatsapp')}><MessageCircle size={15} aria-hidden />WhatsApp</button>}
          {!soloLectura && <button type="button" className="tar-boton" onClick={() => setPresupuesto(true)}><FileText size={15} aria-hidden />Presupuesto</button>}
          {!soloLectura && <button type="button" className="tar-boton" onClick={() => setCita(true)}><CalendarClock size={15} aria-hidden />Cita</button>}
          {f.party_id && <Link className="tar-boton" to={rutaConta(`crm/clientes/${f.party_id}`)}>Su ficha de cliente</Link>}
          {soloLectura && t.url && <a className="tar-boton principal" href={t.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} aria-hidden />Abrir en Bitrix24</a>}
        </div>
        <div className="cln-pasos" role="group" aria-label="Paso">
          {camino.map((c, i) => (
            <button key={c.paso.id} type="button" aria-current={i === aqui ? 'step' : undefined} data-pasado={i <= aqui} disabled={!alMover || ocupado || i === aqui} style={i <= aqui ? { background: color } : undefined}
              title={!alMover ? 'Se mueve en Bitrix24' : i === aqui ? undefined : `Mover a ${c.paso.nombre}`} onClick={() => alMover!(t, c.paso)}>
              {i < aqui && <Check size={13} strokeWidth={3} aria-hidden />}<span>{c.paso.nombre}</span>
            </button>
          ))}
        </div>
      </header>

      <div className="cln-dos">
        <div className="cln-izq">
          <div className="tar-barra-vistas" role="tablist" aria-label="Qué se ve de la ficha">
            {PESTANAS.map(([k, n]) => <button key={k} type="button" role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)}>{n}{cifra[k] > 0 && <span className="tar-num">{cifra[k]}</span>}</button>)}
          </div>

          {pestana === 'datos' && <>
            <section className="cln-tarjeta cln-importe" aria-label="Importe">
              <CajaTexto key={`importe-${f.importe}`} grande nombre="Importe" valor={t.importeCent ? eur(t.importeCent) : ''} hueco="Sin importe" fijo={soloLectura || ocupado}
                alGuardar={(v) => {
                  const n = leerImporte(v)
                  if (Number.isNaN(n)) { decir(false, 'El importe tiene que ser un número, por ejemplo 1.200 o 48,40.'); return Promise.resolve(false) }
                  return guardar({ importe: n }, n === null ? 'Importe quitado.' : `Importe guardado: ${eur(Math.round(n * 100))}.`)
                }} />
              <span data-parado={t.parada}>{t.paso.cierre ? t.paso.nombre : tiempoEnPaso(t)}{t.parada && `, lo normal son ${t.paso.dias_max}`}<small>Entró el {diaCorto(f.creado_at)}</small></span>
              {falta('importe') && <p className="cln-falta">El importe {falta('importe')}</p>}
            </section>
            {presupuestosQ.isError && <p className="tar-error" role="alert">No se han podido leer sus presupuestos.</p>}
            {presupuestos.length > 0 && <PresupuestosFicha lista={presupuestos} nombre={t.nombre} fijo={soloLectura} ocupado={ocupado} hacer={hacer} decir={decir} />}
            <section className="cln-tarjeta" aria-label="Datos">
              {soloLectura && <p className="tar-gris">Estos datos vienen de Bitrix24 y se cambian allí. Aquí puedes escribirle, apuntar notas y crear tareas.</p>}
              <div className="cln-datos">
                <Dato nombre="Nombre"><CajaTexto key={f.titulo} nombre="Nombre" valor={f.titulo} fijo={soloLectura || ocupado} alGuardar={(v) => (v ? guardar({ titulo: v }, 'Nombre guardado.') : (decir(false, 'El nombre no puede quedarse vacío.'), Promise.resolve(false)))} /></Dato>
                <Dato nombre="Lo lleva" falta={falta('responsable_id')}>{abrirPersona ? <BotonQuien t={t} yo={yo} nombreDe={nombreDe} abrir={abrirPersona} /> : <span className="cln-fijo">{nombreDe(t.responsableId)}</span>}</Dato>
                <Dato nombre="Teléfono" falta={falta('contacto') && `${falta('contacto')}, o el correo`}><CajaTexto key={`t${f.telefono}`} nombre="Teléfono" tipo="tel" valor={f.telefono ?? ''} fijo={soloLectura || ocupado} alGuardar={(v) => guardar({ telefono: v || null }, v ? 'Teléfono guardado.' : 'Teléfono quitado.')} /></Dato>
                <Dato nombre="Correo"><CajaTexto key={`c${f.correo}`} nombre="Correo" tipo="email" valor={f.correo ?? ''} fijo={soloLectura || ocupado} alGuardar={(v) => guardar({ correo: v || null }, v ? 'Correo guardado.' : 'Correo quitado.')} /></Dato>
                <Dato nombre="NIF" falta={falta('nif')}><CajaTexto key={`n${f.nif}`} nombre="NIF" valor={f.nif ?? ''} fijo={soloLectura || ocupado} alGuardar={(v) => guardar({ nif: v || null }, v ? 'NIF guardado.' : 'NIF quitado.')} /></Dato>
                {campos.filter((c) => !c.clave.startsWith('proximo_paso') && (`datos.${c.clave}` !== MOTIVO || t.paso.cierre === 'perdido')).map((c) => <Dato key={c.clave} nombre={c.nombre} falta={falta(`datos.${c.clave}`)}><CampoPropio c={c} f={f} fijo={soloLectura || ocupado} guardar={guardar} /></Dato>)}
              </div>
            </section>
            {!soloLectura && (
              <div className="emb-quitar">
                {perdido && !t.paso.cierre && <button type="button" className="tar-boton" disabled={ocupado} onClick={() => alMover!(t, perdido)}>Marcar como «{perdido.nombre}»</button>}
                {alCambiarEmbudo && <button type="button" className="tar-boton" disabled={ocupado} aria-haspopup="menu" onClick={(e) => alCambiarEmbudo(e.currentTarget)}>Pasar a otro embudo</button>}
                {quitando ? <>
                  <span>Se quita del tablero y un administrador puede recuperarlo durante 30 días.</span>
                  <button type="button" className="tar-boton" disabled={ocupado} onClick={() => void hacer(async () => { await api.quitar(t.id); return `${t.nombre} se ha quitado del tablero.` }).then((ok) => { setQuitando(false); if (ok) alVolver() })}>Sí, quitarlo</button>
                  <button type="button" className="tar-boton" onClick={() => setQuitando(false)}>No</button>
                </> : <button type="button" className="tar-enlace" onClick={() => setQuitando(true)}>Quitar del tablero</button>}
              </div>
            )}
          </>}

          {pestana === 'equipo' && (
            <section className="cln-tarjeta cln-equipo" aria-label="Conversación del equipo">
              <Comentarios cuenta={cuenta} objeto="registro" id={t.id} personas={personas} yo={yo} placeholder="Escribir al equipo. El cliente no lo ve" />
            </section>
          )}

          {pestana === 'documentos' && (
            <section className="cln-tarjeta" aria-label="Documentos">
              {!soloLectura && <button type="button" className="tar-boton" style={{ justifySelf: 'start' }} onClick={() => setDocumento(true)}><FileText size={14} aria-hidden />Hacer desde una plantilla</button>}
              <SubirArchivo alSubir={(fs) => hacer(async () => {
                for (const a of fs) await tareas.subirArchivo(cuenta, 'registro', t.id, a)
                return fs.length === 1 ? `Subido «${fs[0].name}».` : `Subidos ${fs.length} archivos.`
              })} />
              {archivosQ.isError && <p className="tar-error" role="alert">{(archivosQ.error as Error).message}</p>}
              <ul className="tf-archivos">
                {archivos.map((a) => (
                  <li key={a.id}><span className="tf-archivo-texto">
                    <button type="button" className="tar-enlace" title={a.nombre} onClick={() => void tareas.enlaceArchivo(a.ruta, a.nombre).then((u) => window.open(u, '_blank', 'noopener')).catch((e: Error) => decir(false, e.message))}>{a.nombre}</button>
                    <span className="tar-gris">{[a.bytes ? tamano(a.bytes) : '', a.subido_por ? nombreDe(a.subido_por) : ''].filter(Boolean).join(' · ')}</span>
                  </span>{!soloLectura && a.tipo_mime === 'application/pdf' && <button type="button" className="tar-boton" aria-label={`Mandar a firmar ${a.nombre}`} onClick={() => setFirmar(a)}><PenLine size={14} aria-hidden />Mandar a firmar</button>}</li>
                ))}
              </ul>
              {archivosQ.isSuccess && !archivos.length && <p className="tar-gris">Sin documentos todavía.</p>}
              {firmasQ.isError && <p className="tar-error" role="alert">{(firmasQ.error as Error).message}</p>}
              <FirmasFicha lista={firmasQ.data ?? []} nombre={t.nombre} fijo={soloLectura} ocupado={ocupado} hacer={hacer} decir={decir} />
            </section>
          )}

          {pestana === 'automatizaciones' && (
            <section className="cln-tarjeta" aria-label="Automatizaciones">
              {ejecucionesQ.isError && <p className="tar-error" role="alert">{(ejecucionesQ.error as Error).message}</p>}
              {ejecuciones.map((e) => (
                <div key={e.id} className="cln-regla"><b>{reglasQ.data?.find((r) => r.id === e.regla_id)?.nombre ?? 'Automatización'}</b>
                  <span className="tar-gris">{ESTADO_EJECUCION[e.estado] ?? e.estado}{e.estado === 'esperando' ? ` hasta el ${diaYHora(e.despertar_at)}` : `, ${diaYHora(e.creado_at)}`}</span>
                  {e.error && <span className={e.estado === 'cancelada' ? 'tar-gris' : 'tar-error'}>{e.error}</span>}</div>
              ))}
              {ejecucionesQ.isSuccess && !ejecuciones.length && <p className="tar-gris">Ninguna automatización ha actuado con {t.nombre}.</p>}
            </section>
          )}
        </div>

        <section className="cln-der" aria-label="Historial">
          <EscribirFicha cuenta={cuenta} t={t} yo={yo} personas={personas} que={escribir} poner={ponerEscribir} conversaciones={conversacionesQ.data} hacer={hacer} />

          <h2>Por hacer{abiertas.length > 0 && <span className="tar-num">{abiertas.length}</span>}</h2>
          {tareasQ.isError && <p className="tar-error" role="alert">{(tareasQ.error as Error).message}</p>}
          {abiertas.map((x) => (
            <div key={x.id} className="cln-hacer" data-plazo={plazo(x)}>
              <button type="button" className="tl-circulo" disabled={ocupado} aria-label={`Marcar «${x.titulo}» como hecha`} title="Marcar hecha" onClick={() => hecha(x)}><Check size={12} strokeWidth={3} aria-hidden /></button>
              <span><b>{x.titulo}</b><small>{plazo(x) === 'vencidas' ? `Venció: ${fechaDeFila(x.vence_at).toLowerCase()}` : fechaDeFila(x.vence_at)}, {x.responsable_id === yo ? 'es tuya' : nombreDe(x.responsable_id)}</small></span>
              <Link className="tar-boton" to={`${rutaConta('crm/tareas')}?vista=todas&lado=${x.id}`}>Abrir</Link>
            </div>
          ))}
          {tareasQ.isSuccess && !abiertas.length && !t.paso.cierre && <button type="button" className="cln-hacer cln-hacer-nada" onClick={() => ponerEscribir('tarea')}>Sin nada previsto. Pon qué toca hacer y cuándo.</button>}

          <div className="cln-hist-cab"><h2>Historial</h2>
            <div role="group" aria-label="Qué se ve del historial">{([['', 'Todo'], ['conversacion', 'Conversación'], ['cambio', 'Cambios']] as const).map(([k, n]) => <button key={k} type="button" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{n}</button>)}</div></div>
          {historialQ.isError && <p className="tar-error" role="alert">{(historialQ.error as Error).message}</p>}
          <ol className="cln-hist">
            {vistos.map((h) => {
              const I = ICONO[h.icono]
              return (
                <li key={h.id} data-icono={h.icono}><span aria-hidden><I size={15} /></span>
                  <div><p><b>{h.titulo}</b><time dateTime={h.at}>{diaYHora(h.at)}</time></p>{h.texto && <p>{h.texto}</p>}{h.quien && <small>{h.quien}</small>}</div></li>
              )
            })}
          </ol>
          {historialQ.isSuccess && !vistos.length && <p className="tar-gris">{filtro ? 'Nada de esto todavía.' : 'Aún no ha pasado nada.'}</p>}
          {hechos.length >= 200 && <p className="tar-gris">Se ven los 200 últimos.</p>}
        </section>
      </div>
      {presupuesto && <MandarPresupuesto cuenta={cuenta} t={t} pasos={pasos} campos={campos} conversaciones={conversacionesQ.data} hayOtro={presupuestos.some((p) => p.estado === 'enviado')} ocupado={ocupado} hacer={hacer} cerrar={() => setPresupuesto(false)} />}
      {cita && <PonerCita cuenta={cuenta} ficha={{ id: t.id, nombre: t.nombre, responsableId: t.responsableId }} yo={yo} personas={personas} hacer={hacer} ocupado={ocupado} cerrar={() => setCita(false)} alAcabar={async () => undefined} />}
      {documento && <HacerDocumento cuenta={cuenta} t={t} campos={campos} responsable={nombreDe(t.responsableId)} ocupado={ocupado} hacer={hacer} cerrar={() => setDocumento(false)} alFirmar={(a) => { setDocumento(false); setFirmar(a) }} aPlantillas={aPlantillas} />}
      {firmar && <MandarFirma cuenta={cuenta} t={t} archivo={firmar} pasos={pasos} conversaciones={conversacionesQ.data} hayOtro={(firmasQ.data ?? []).some((f) => f.archivo_id === firmar.id && f.estado === 'enviado')} ocupado={ocupado} hacer={hacer} cerrar={() => setFirmar(null)} />}
    </div>
  )
}

function Dato({ nombre, falta, children }: { nombre: string; falta?: string; children: ReactNode }) {
  return <div className="cln-dato" data-falta={!!falta}><span>{nombre}{falta && `, ${falta}`}</span>{children}</div>
}

/** Una caja que se guarda al salir o con Intro, y vuelve atrás con Esc. Si no se guarda, lo escrito se queda. */
function CajaTexto({ nombre, valor, tipo = 'text', hueco = 'Sin apuntar', fijo, grande = false, alGuardar }: {
  nombre: string; valor: string; tipo?: string; hueco?: string; fijo: boolean; grande?: boolean; alGuardar: (v: string) => Promise<unknown>
}) {
  const [v, setV] = useState(valor)
  return (
    <input className="cln-caja" data-grande={grande} type={tipo} aria-label={nombre} value={v} placeholder={hueco} readOnly={fijo} autoComplete="off" onChange={(e) => setV(e.target.value)}
      onBlur={() => { if (!fijo && v.trim() !== valor) void alGuardar(v.trim()) }}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setV(valor) } }} />
  )
}

function CampoPropio({ c, f, fijo, guardar }: { c: Campo; f: Prospecto; fijo: boolean; guardar: (cambios: { datos: Record<string, unknown> }, frase: string) => Promise<boolean> }) {
  const valor = f.datos?.[c.clave]
  const poner = (v: unknown) => guardar({ datos: { ...f.datos, [c.clave]: v === '' ? null : v } }, `${c.nombre}: guardado.`)
  const todas = opcionesDe([c], c.clave), opciones = todas.filter((o) => o.clave === valor || elegibles([o]).length > 0)
  if (opciones.length) {
    return (
      <select className="cln-caja" aria-label={c.nombre} value={typeof valor === 'string' ? valor : ''} disabled={fijo} onChange={(e) => void poner(e.target.value)}>
        <option value="">Sin apuntar</option>{typeof valor === 'string' && valor && !opciones.some((o) => o.clave === valor) && <option value={valor}>{valor}</option>}
        {opciones.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}
      </select>
    )
  }
  const texto = valor == null ? '' : String(valor)
  return <CajaTexto key={texto} nombre={c.nombre} tipo={c.tipo === 'fecha' ? 'date' : 'text'} valor={texto} fijo={fijo} alGuardar={(v) => poner(c.tipo === 'numero' && v && Number.isFinite(Number(v.replace(',', '.'))) ? Number(v.replace(',', '.')) : v)} />
}
