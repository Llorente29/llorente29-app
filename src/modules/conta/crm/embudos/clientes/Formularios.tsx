// src/modules/conta/crm/embudos/clientes/Formularios.tsx
//
// EMB8 · Embudos › Formularios: los que hay, con su enlace para mandar y su código para la web, y el editor de uno. Quien lo rellena entra
// como ficha en el paso elegido o, si se le mandó desde la suya, completa la suya. Los cambia un administrador; el enlace lo copia cualquiera.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowLeft, ArrowUp, Code, Copy, ExternalLink, Plus, Trash2, X } from 'lucide-react'
import type { PersonaChat } from '@/modules/conta/crm/comentarios/Comentarios'
import type { Hacer } from '../PanelEmbudo'
import * as api from './api'
import {
  codigoWeb, faltaEnFormulario, formularioDe, formularioNuevo, moverPregunta, paraGuardarForm, preguntables, urlFormulario, type BorradorForm, type Formulario, type PreguntaForm,
} from './formularios'
import type { Campo } from './modelo'
import type { EmpresaCobro } from './presupuesto'

export interface PasoDestino { id: string; embudo_id: string; nombre: string; embudo: string }
interface Props {
  cuenta: string; objetoId: string; esAdmin: boolean; personas: PersonaChat[]
  /** Los pasos abiertos de todos los embudos de Sumied: a uno de ellos va la ficha. */
  pasos: readonly PasoDestino[]
  /** 'lista', 'nuevo' o el id del que se edita. */
  cual: string; abrir: (cual: string | null) => void; hacer: Hacer; ocupado: boolean
}

export default function Formularios(p: Props) {
  const { cuenta, cual, abrir } = p
  const formulariosQ = useQuery({ queryKey: ['crm', cuenta, 'formularios'], queryFn: () => api.leerFormularios(cuenta) })
  const camposQ = useQuery({ queryKey: ['crm', cuenta, 'formularios-campos', p.objetoId], queryFn: () => api.leerCampos(cuenta, p.objetoId) })
  const empresasQ = useQuery({ queryKey: ['crm', cuenta, 'presupuesto-formas'], queryFn: () => api.leerFormas(cuenta), staleTime: 60_000 })
  const fallo = formulariosQ.error ?? camposQ.error ?? empresasQ.error
  if (fallo) return <div className="tar crm-cuerpo"><div className="tar-aviso" data-tono="falta" role="alert">{fallo.message}</div><button type="button" className="tar-boton" onClick={() => abrir(null)}>Volver</button></div>
  if (!formulariosQ.data || !camposQ.data || !empresasQ.data || !p.pasos.length) return <p className="tar-gris" style={{ padding: 24 }}>Abriendo los formularios…</p>
  const releer = async () => { await formulariosQ.refetch() }
  const f = formulariosQ.data.find((x) => x.id === cual) ?? null
  if (p.esAdmin && (cual === 'nuevo' || f)) return <Editor key={cual} {...p} f={f} campos={camposQ.data} empresas={empresasQ.data} releer={releer} />
  return <Lista {...p} formularios={formulariosQ.data} campos={camposQ.data} empresas={empresasQ.data} releer={releer} />
}

function Lista({ cuenta, esAdmin, personas, pasos, abrir, hacer, ocupado, formularios, releer }: Props & { formularios: Formulario[]; campos: Campo[]; empresas: EmpresaCobro[]; releer: () => Promise<void> }) {
  const [codigo, setCodigo] = useState<string | null>(null)
  const copiar = (texto: string, dicho: string) => void hacer(async () => {
    try { await navigator.clipboard.writeText(texto) } catch { throw new Error('El navegador no ha dejado copiarlo. Ábrelo y copia la dirección.') }
    return dicho
  })
  return (
    <div className="ede">
      <header className="cln-cab">
        <div className="cln-cab-linea">
          <button type="button" className="tar-icono tf-cuadro" aria-label="Volver a Embudos" title="Volver a Embudos" onClick={() => abrir(null)}><ArrowLeft size={17} /></button>
          <h1 className="for-titulo">Formularios</h1>
          {esAdmin && <button type="button" className="tar-boton principal" onClick={() => abrir('nuevo')}><Plus size={15} aria-hidden />Nuevo formulario</button>}
        </div>
      </header>
      {!formularios.length && (
        <section className="cln-tarjeta for-vacio"><h2>Que el cliente escriba sus datos, no tú</h2>
          <p>Mándalo desde una ficha y lo que conteste se guarda en ella. O pon el enlace en tu web o en tu firma del correo: quien lo rellene entra solo en el embudo.</p>
          {esAdmin ? <button type="button" className="tar-boton principal" onClick={() => abrir('nuevo')}>Crear el primero</button> : <p className="tar-gris">Los crea un administrador del despacho.</p>}</section>
      )}
      <ul className="for-lista">
        {formularios.map((f) => {
          const paso = pasos.find((x) => x.id === f.paso_id), url = urlFormulario(window.location.origin, f.token), quien = personas.find((x) => x.user_id === f.responsable_id)?.nombre
          return (
            <li key={f.id} className="cln-tarjeta" data-apagada={!f.activo}>
              <div className="for-cab">
                <div><h2>{f.nombre}</h2>
                  <p className="tar-gris">{f.envios ? `${f.envios === 1 ? '1 respuesta' : `${f.envios} respuestas`}, la última el ${new Date(f.ultimo_at!).toLocaleDateString('es-ES', { day: 'numeric', month: 'long' })}` : 'Aún sin respuestas'} · {f.campos.length} preguntas</p></div>
                {esAdmin && <input type="checkbox" role="switch" className="ede-switch" aria-label={`${f.nombre}: abierto`} title={f.activo ? 'Abierto' : 'Cerrado'} checked={f.activo} disabled={ocupado}
                  onChange={(e) => { const activo = e.target.checked; void hacer(async () => { await api.guardarFormulario(cuenta, { ...paraGuardarForm({ ...formularioDe(f), activo }, () => f.embudo_id) }); await releer(); return activo ? `«${f.nombre}» vuelve a recibir respuestas.` : `«${f.nombre}» está cerrado: quien abra el enlace lo verá.` }) }} />}
              </div>
              <p>{paso ? <>Quien lo rellena va a «{paso.nombre}», de {paso.embudo}{quien ? `, y lo lleva ${quien}` : ''}.</> : <span className="ede-ojo">El paso al que iba ya no está. Edítalo y elige otro.</span>}</p>
              <div className="for-botones">
                <button type="button" className="tar-boton" disabled={!f.activo} onClick={() => copiar(url, `Enlace de «${f.nombre}» copiado.`)}><Copy size={14} aria-hidden />Copiar enlace</button>
                <button type="button" className="tar-boton" disabled={!f.activo} aria-expanded={codigo === f.id} onClick={() => setCodigo(codigo === f.id ? null : f.id)}><Code size={14} aria-hidden />Ponerlo en mi web</button>
                <a className="tar-boton" href={url} target="_blank" rel="noopener"><ExternalLink size={14} aria-hidden />Verlo</a>
                {esAdmin && <button type="button" className="tar-boton" onClick={() => abrir(f.id)}>Editar</button>}
              </div>
              {codigo === f.id && <div className="for-codigo"><p>Pega esto en tu web, donde quieras que salga:</p><textarea readOnly className="tar-input" rows={5} aria-label="Código para la web" value={codigoWeb(url, f.titulo, f.campos.length)} onFocus={(e) => e.target.select()} />
                <button type="button" className="tar-boton" onClick={() => copiar(codigoWeb(url, f.titulo, f.campos.length), 'Código copiado.')}>Copiar el código</button></div>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Editor({ cuenta, personas, pasos, abrir, hacer, ocupado, f, campos, empresas, releer }: Props & { f: Formulario | null; campos: Campo[]; empresas: EmpresaCobro[]; releer: () => Promise<void> }) {
  const [inicial] = useState<BorradorForm>(() => (f ? formularioDe(f) : formularioNuevo(empresas[0]?.id ?? '', pasos[0].id)))
  const [b, setB] = useState(inicial)
  const [aviso, setAviso] = useState<string | null>(null)
  const [saliendo, setSaliendo] = useState(false)
  const [quitando, setQuitando] = useState(false)
  const cambiado = b !== inicial, todas = preguntables(campos), libres = todas.filter((x) => !b.campos.some((c) => c.campo === x.campo))
  const poner = (c: Partial<BorradorForm>) => { setB({ ...b, ...c }); setAviso(null); setSaliendo(false) }
  const pregunta = (i: number, c: Partial<PreguntaForm>) => poner({ campos: b.campos.map((x, j) => (j === i ? { ...x, ...c } : x)) })
  const embudos = [...new Map(pasos.map((x) => [x.embudo_id, x.embudo]))]
  const empresa = empresas.find((e) => e.id === b.empresa_id)

  const guardar = () => {
    const mal = faltaEnFormulario(b, campos)
    if (mal) return setAviso(mal)
    void hacer(async () => {
      await api.guardarFormulario(cuenta, paraGuardarForm(b, (x) => pasos.find((y) => y.id === x)?.embudo_id ?? null))
      await releer()
      return f ? `«${b.nombre.trim()}» guardado, con ${b.campos.length} preguntas.` : `«${b.nombre.trim()}» creado. Ya puedes copiar su enlace o mandarlo desde una ficha.`
    }).then((ok) => { if (ok) abrir('lista') })
  }
  const quitar = () => void hacer(async () => { await api.guardarFormulario(cuenta, { id: f!.id, quitar: true }); await releer(); return `«${f!.nombre}» se ha quitado. Lo contestado sigue en cada ficha.` }).then((ok) => { if (ok) abrir('lista'); else setQuitando(false) })

  return (
    <div className="ede">
      <header className="cln-cab">
        <div className="cln-cab-linea">
          <button type="button" className="tar-icono tf-cuadro" aria-label="Volver a Formularios" title="Volver a Formularios" onClick={() => (cambiado ? setSaliendo(true) : abrir('lista'))}><ArrowLeft size={17} /></button>
          <input className="ede-nombre" autoFocus={!f} value={b.nombre} maxLength={80} aria-label="Nombre del formulario" placeholder="Nombre del formulario, por ejemplo Alta de autónomo" onChange={(e) => poner({ nombre: e.target.value })} />
          {f && <button type="button" className="tar-boton" onClick={() => setQuitando(true)}><Trash2 size={14} aria-hidden />Quitar el formulario</button>}
          <button type="button" className="tar-boton principal" disabled={ocupado || (!!f && !cambiado)} onClick={guardar}>{ocupado ? 'Guardando…' : f ? 'Guardar cambios' : 'Crear formulario'}</button>
        </div>
        {saliendo && <div className="tar-aviso" data-tono="duda" role="alert"><span>Hay cambios sin guardar.</span><button type="button" className="tar-boton" onClick={() => abrir('lista')}>Salir sin guardar</button><button type="button" className="tar-boton" onClick={() => setSaliendo(false)}>Seguir aquí</button></div>}
        {quitando && f && <div className="tar-aviso" data-tono="duda" role="alert"><span>El enlace de «{f.nombre}» deja de valer. Lo contestado sigue en cada ficha.</span><button type="button" className="tar-boton" disabled={ocupado} onClick={quitar}>Sí, quitarlo</button><button type="button" className="tar-boton" onClick={() => setQuitando(false)}>No</button></div>}
        {aviso && <div className="tar-aviso" data-tono="falta" role="alert">{aviso}</div>}
      </header>

      <div className="ede-tres for-tres">
        <section className="cln-tarjeta" aria-label="Lo que ve el cliente">
          <h2>Lo que ve el cliente</h2>
          <label className="tn-campo"><span>Título</span><input className="tar-input" value={b.titulo} maxLength={120} placeholder="Por ejemplo, Tus datos para el alta" onChange={(e) => poner({ titulo: e.target.value })} /></label>
          <label className="tn-campo"><span>Texto de arriba</span><textarea className="tar-input" rows={3} value={b.texto} maxLength={1000} placeholder="Si quieres explicar para qué es" onChange={(e) => poner({ texto: e.target.value })} /></label>
          <label className="tn-campo"><span>Al enviarlo, le dice</span><textarea className="tar-input" rows={2} value={b.gracias} maxLength={500} placeholder={`${empresa?.nombre ?? 'Tu despacho'} se pondrá en contacto contigo.`} onChange={(e) => poner({ gracias: e.target.value })} /></label>
          {empresas.length > 1 && <label className="tn-campo"><span>Empresa que lo pide</span><select className="tar-select" value={b.empresa_id} onChange={(e) => poner({ empresa_id: e.target.value })}>{empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}</select></label>}
        </section>

        <section className="cln-tarjeta" aria-label="Preguntas">
          <h2>Qué pregunta</h2>
          <ol className="for-preguntas">
            {b.campos.map((c, i) => (
              <li key={c.campo}>
                <input className="tar-input" aria-label={`Pregunta ${i + 1}`} value={c.etiqueta} maxLength={200} onChange={(e) => pregunta(i, { etiqueta: e.target.value })} />
                <div><small>{todas.find((x) => x.campo === c.campo)?.nombre ?? 'Un dato que ya no está'}</small>
                  <label><input type="checkbox" checked={c.obligatorio} onChange={(e) => pregunta(i, { obligatorio: e.target.checked })} />Obligatoria</label>
                  <button type="button" className="tar-icono" aria-label={`Subir «${c.etiqueta}»`} title="Subir" disabled={!i} onClick={() => poner({ campos: moverPregunta(b.campos, i, -1) })}><ArrowUp size={15} /></button>
                  <button type="button" className="tar-icono" aria-label={`Bajar «${c.etiqueta}»`} title="Bajar" disabled={i === b.campos.length - 1} onClick={() => poner({ campos: moverPregunta(b.campos, i, 1) })}><ArrowDown size={15} /></button>
                  <button type="button" className="tar-icono" aria-label={`Quitar «${c.etiqueta}»`} title="Quitar" onClick={() => poner({ campos: b.campos.filter((_, j) => j !== i) })}><X size={15} /></button></div>
              </li>
            ))}
          </ol>
          {libres.length > 0 && b.campos.length < 40 && <select className="tar-select" aria-label="Añadir una pregunta" value="" onChange={(e) => { const x = libres.find((y) => y.campo === e.target.value); if (x) poner({ campos: [...b.campos, { campo: x.campo, etiqueta: x.etiqueta, obligatorio: false }] }) }}>
            <option value="" disabled>Añadir una pregunta…</option>{libres.map((x) => <option key={x.campo} value={x.campo}>{x.nombre}</option>)}</select>}
          <p className="tar-gris">Cada respuesta se guarda en ese dato de la ficha.</p>
        </section>

        <section className="cln-tarjeta" aria-label="Al contestar">
          <h2>Cuando lo rellenan</h2>
          <label className="tn-campo"><span>La ficha va a</span><select className="tar-select" value={pasos.some((x) => x.id === b.paso_id) ? b.paso_id : ''} onChange={(e) => poner({ paso_id: e.target.value })}>
            <option value="" disabled>Elegir paso</option>{embudos.map(([id, nombre]) => <optgroup key={id} label={nombre}>{pasos.filter((x) => x.embudo_id === id).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</optgroup>)}</select></label>
          <label className="tn-campo"><span>Si es alguien nuevo, lo lleva</span><select className="tar-select" value={b.responsable_id} onChange={(e) => poner({ responsable_id: e.target.value })}><option value="">Nadie todavía</option>{personas.map((x) => <option key={x.user_id} value={x.user_id}>{x.nombre}</option>)}</select></label>
          <ul className="for-pasa">
            <li>Si se lo mandas desde su ficha, lo que conteste se guarda en ella. Solo la mueve hacia delante.</li>
            <li>Si no, y ya hay una con su correo o su teléfono, completa lo que falte sin cambiar lo que ya estaba.</li>
            <li>Si no hay ninguna, crea una nueva.</li>
            <li>Avisa a quien la lleva, y las respuestas quedan en su historial.</li>
          </ul>
        </section>
      </div>
    </div>
  )
}
