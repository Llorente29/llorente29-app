// src/modules/conta/crm/clientes/ficha/alta/Revisar.tsx
//
// Revisar la identificación de un cliente nuevo: lo que ha dicho, sus documentos, lo que se comprueba fuera, el riesgo y la decisión. Ya
// decidida, lo mismo para leer, con su historia. Solo le llega a quien puede (conta_alta_de_cliente no da los datos a nadie más).
import { useState, type ReactNode } from 'react'
import { AlertTriangle, ExternalLink, FileText } from 'lucide-react'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { diaYHora } from '@/lib/fechas'
import { ANOS_REVISION, revisarEl, riesgoPropuesto, TITULO_PAPEL } from '../../../../../../../supabase/functions/_shared/identificacion/datos'
import '../cobrosFicha.css'
import { abrirPapel, comprobar, decidir } from './api'
import { diaDe, faltaPara, type Alta, type Comprobacion, type Riesgo } from './modelo'

const RIESGOS: readonly { clave: Riesgo; nombre: string }[] = [{ clave: 'bajo', nombre: 'Bajo' }, { clave: 'normal', nombre: 'Normal' }, { clave: 'alto', nombre: 'Alto' }]
const COMPROBACIONES: Record<Comprobacion, { titulo: string; explica: string; ejemplo: string }> = {
  titulares: { titulo: 'Registro de titularidades reales', explica: 'Consulta quién consta como dueño y compáralo con lo que ha declarado.', ejemplo: 'Coincide con lo declarado' },
  sanciones: { titulo: 'Listas de sanciones', explica: 'Busca a la persona, a la empresa y a sus dueños en las listas de la Unión Europea y de la ONU.', ejemplo: 'No aparece en ninguna' },
}
const Dato = ({ que, children }: { que: string; children: ReactNode }) => <div><dt>{que}</dt><dd>{children || <span className="fc-serv-detalle">Sin decir</span>}</dd></div>
const edad = (nace: string, hoy: string) => Number(hoy.slice(0, 4)) - Number(nace.slice(0, 4)) - (hoy.slice(5) < nace.slice(5) ? 1 : 0)

function Apuntar({ a, cual, decide, alCambiar }: { a: Alta; cual: Comprobacion; decide: boolean; alCambiar: () => Promise<void> }) {
  const c = COMPROBACIONES[cual], hecha = a.comprobaciones?.[cual]
  const [texto, setTexto] = useState('')
  const [abierto, setAbierto] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const guardar = async () => {
    setOcupado(true); setFallo(null)
    try { await comprobar(a.id, cual, texto); await alCambiar(); setAbierto(false); setTexto('') } catch (e) { setFallo((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <li>
      <div><b>{c.titulo}</b>
        <p>{hecha ? `${hecha.resultado}. ${hecha.quien ?? 'Alguien'}, ${diaYHora(hecha.at)}.` : c.explica}{!hecha && cual === 'sanciones' && <> <a className="cl-enlace" href="https://www.sanctionsmap.eu" target="_blank" rel="noreferrer">Mapa de sanciones de la UE<ExternalLink size={12} aria-hidden /></a></>}</p>
      </div>
      {decide && !abierto && <button type="button" className="eq-boton eq-boton-chico" onClick={() => setAbierto(true)}>{hecha ? 'Cambiar' : 'Apuntar'}</button>}
      {abierto && (
        <form className="alta-apuntar" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          <label>Qué has encontrado<input className="fc-esc-campo" autoFocus maxLength={500} value={texto} placeholder={c.ejemplo} onChange={(e) => setTexto(e.target.value)} /></label>
          <button type="submit" className="eq-boton eq-boton-accion" disabled={ocupado || !texto.trim()}>{ocupado ? 'Guardando…' : 'Guardar'}</button>
          <button type="button" className="eq-boton" onClick={() => setAbierto(false)}>Cancelar</button>
          {fallo && <p className="eq-error" role="alert">{fallo}</p>}
        </form>
      )}
    </li>
  )
}

export default function Revisar({ a, decide, hoy: ahora, alCambiar }: { a: Alta; decide: boolean; hoy: Date; alCambiar: (frase?: string) => Promise<void> }) {
  const d = a.datos ?? null, hoy = hoyEnMadrid(ahora), propuesto = d ? riesgoPropuesto(d) : null
  const [riesgo, setRiesgo] = useState<Riesgo | null>(propuesto?.riesgo ?? null)
  const [porque, setPorque] = useState(propuesto?.motivos.join(' ') ?? '')
  const [fecha, setFecha] = useState(propuesto ? revisarEl(propuesto.riesgo, hoy) : '')
  const [otra, setOtra] = useState<'pedir' | 'no_seguir' | null>(null)
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const revisa = decide && a.estado === 'enviado'
  const elegir = (r: Riesgo) => { setRiesgo(r); setFecha(revisarEl(r, hoy)) }
  const hacer = async (que: () => Promise<{ frase: string }>) => {
    setOcupado(true); setFallo(null)
    try { await alCambiar((await que()).frase) } catch (e) { setFallo((e as Error).message) } finally { setOcupado(false) }
  }
  const abrir = async (id: string, ruta: string) => {
    // La pestaña se abre al pulsar: después de esperar, el navegador la bloquearía.
    const w = window.open('', '_blank'); setFallo(null)
    try { const url = await abrirPapel(id, ruta); if (w) { w.opener = null; w.location.href = url } else window.location.assign(url) } catch (e) { w?.close(); setFallo((e as Error).message) }
  }
  const falta = faltaPara(a, riesgo, porque), r = d?.representante
  return (
    <div className="alta-revisar">
      {d?.nif_de_otro && <p className="f4-aviso f4-aviso-rojo" role="note"><AlertTriangle size={15} aria-hidden /><span>El NIF que ha escrito, {d.nif}, ya es de otro cliente. Puede que ya lo tuvieras: únelos antes de seguir.</span></p>}
      {d && r && (
        <section><h4>Quién es</h4>
          <dl className="fc-cp">
            {d.tipo === 'empresa' && <><Dato que="Empresa">{d.nombre}</Dato><Dato que="NIF">{d.nif}</Dato></>}
            <Dato que={d.tipo === 'empresa' ? 'Firma' : 'Nombre'}>{r.nombre}{r.cargo && `, ${r.cargo}`}</Dato>
            <Dato que="DNI o NIE">{r.nif}{r.caduca && `, en vigor hasta el ${diaDe(r.caduca)}`}</Dato>
            <Dato que="Nació">{r.nacimiento && `${diaDe(r.nacimiento)} (${edad(r.nacimiento, hoy)} años), en ${r.lugar}`}</Dato>
            <Dato que="Nacionalidad">{r.nacionalidad}</Dato><Dato que="Domicilio">{d.domicilio}</Dato>{d.telefono && <Dato que="Teléfono">{d.telefono}</Dato>}
            <Dato que="A qué se dedica">{d.actividad}</Dato>
            <Dato que="Contrata">{d.cuenta_propia ? 'Por cuenta propia' : `Para otra persona: ${d.por_cuenta_de}`}</Dato>
            <Dato que="Cargo público">{d.cargo_publico ? d.cargo_publico_cual : 'Dice que no'}</Dato>
            {d.iban_final && <Dato que="Cuenta">Termina en {d.iban_final}. Autorizó los recibos al mandarlo.</Dato>}
            {d.respuesta && <Dato que="Contestó">{d.respuesta}</Dato>}
          </dl>
        </section>
      )}
      {d?.tipo === 'empresa' && (
        <section><h4>Los dueños</h4>
          {d.titulares.length ? <ul className="alta-lista">{d.titulares.map((t, i) => <li key={i}><div><b>{t.nombre}</b><p>{t.nif}. Nació el {diaDe(t.nacimiento)}. {t.nacionalidad}, vive en {t.residencia}.</p></div><b>{t.porcentaje?.toLocaleString('es-ES')} %</b></li>)}</ul>
            : <p>Dice que nadie tiene más del 25 %. Responden los administradores: {d.administradores}.</p>}
        </section>
      )}
      {!!a.papeles?.length && (
        <section><h4>Sus documentos</h4>
          <ul className="alta-papeles">{a.papeles.map((p) => <li key={p.id}><button type="button" className="eq-boton" onClick={() => void abrir(p.id, p.ruta)}><FileText size={15} aria-hidden /><span>{TITULO_PAPEL[p.que]}<small>{p.nombre}</small></span></button></li>)}</ul>
          <p className="alta-pie">Comprueba que la foto, el nombre y la fecha coinciden con lo que ha escrito. Queda apuntado quién abre cada uno.</p>
        </section>
      )}
      {d && (
        <section><h4>Lo que se mira fuera de Sumied</h4>
          <ul className="alta-lista">{d.tipo === 'empresa' && <Apuntar a={a} cual="titulares" decide={revisa} alCambiar={alCambiar} />}<Apuntar a={a} cual="sanciones" decide={revisa} alCambiar={alCambiar} /></ul>
        </section>
      )}
      {revisa ? (
        <section><h4>Riesgo</h4>
          <fieldset className="alta-riesgo"><legend className="alta-oculto">Riesgo</legend>{RIESGOS.map((x) => <label key={x.clave}><input type="radio" name={`riesgo-${a.id}`} checked={riesgo === x.clave} onChange={() => elegir(x.clave)} />{x.nombre}{propuesto?.riesgo === x.clave && <small>propuesto</small>}</label>)}</fieldset>
          <label className="alta-campo">Por qué<textarea className="fc-esc-campo" rows={2} maxLength={1000} value={porque} onChange={(e) => setPorque(e.target.value)} /></label>
          <label className="alta-campo alta-corto">Volver a revisarlo el<input className="fc-esc-campo" type="date" value={fecha} min={hoy} onChange={(e) => setFecha(e.target.value)} /></label>
          <p className="alta-pie">{riesgo === 'alto' ? 'Con riesgo alto, la norma pide revisarlo al menos una vez al año.' : `Proponemos ${ANOS_REVISION[riesgo ?? 'normal']} años. El plazo lo fija vuestro propio procedimiento.`}</p>
        </section>
      ) : a.decidido_at && (
        <section><h4>Lo que se decidió</h4><dl className="fc-cp">{a.riesgo && <Dato que="Riesgo">{RIESGOS.find((x) => x.clave === a.riesgo)?.nombre}</Dato>}<Dato que="Por qué">{a.riesgo_porque}</Dato>{a.revisar_el && <Dato que="Se revisa el">{diaDe(a.revisar_el)}</Dato>}</dl></section>
      )}
      {revisa && !otra && (
        <div className="alta-botones alta-decidir">
          <button type="button" className="eq-boton eq-boton-accion" disabled={ocupado || !!falta || !fecha} onClick={() => void hacer(() => decidir(a.id, { que: 'identificar', datos: { riesgo: riesgo!, porque, revisar_el: fecha } }))}>{ocupado ? 'Guardando…' : 'Dar por identificado'}</button>
          <button type="button" className="eq-boton" disabled={ocupado} onClick={() => setOtra('pedir')}>Pedirle algo más</button>
          <button type="button" className="cl-enlace" disabled={ocupado} onClick={() => setOtra('no_seguir')}>No seguir con este cliente</button>
          {falta && <p className="alta-pie" role="status">{falta}</p>}
        </div>
      )}
      {revisa && otra && (
        <form className="alta-otra" onSubmit={(e) => { e.preventDefault(); void hacer(() => decidir(a.id, otra === 'pedir' ? { que: 'pedir', datos: { que: texto } } : { que: 'no_seguir', datos: { porque: texto } })) }}>
          <label className="alta-campo">{otra === 'pedir' ? 'Qué le falta. Lo leerá tal cual al abrir su enlace' : 'Por qué no seguís. No se le enseña al cliente'}<textarea className="fc-esc-campo" rows={3} autoFocus maxLength={1000} value={texto} onChange={(e) => setTexto(e.target.value)} /></label>
          {otra === 'no_seguir' && a.pagado_at && <p className="alta-pie">Ya ha pagado: al guardarlo te queda una tarea para decidir si se le devuelve.</p>}
          <div className="alta-botones">
            <button type="submit" className={`eq-boton ${otra === 'pedir' ? 'eq-boton-accion' : 'eq-boton-peligro'}`} disabled={ocupado || !texto.trim()}>{ocupado ? 'Guardando…' : otra === 'pedir' ? 'Guardar lo que falta' : 'No seguir'}</button>
            <button type="button" className="eq-boton" onClick={() => { setOtra(null); setTexto('') }}>Volver</button>
          </div>
        </form>
      )}
      {fallo && <p className="eq-error" role="alert">{fallo}</p>}
      {!!a.historia?.length && <details className="alta-historia"><summary>Todo lo que ha pasado</summary><ol>{a.historia.map((h, i) => <li key={i}>{diaYHora(h.at)}. {h.que}{h.quien && ` (${h.quien})`}</li>)}</ol></details>}
    </div>
  )
}
