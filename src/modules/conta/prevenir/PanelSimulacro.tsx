// src/modules/conta/prevenir/PanelSimulacro.tsx
//
// SIM2 · El simulacro de un cliente: cada cosa que pediría el inspector, con lo que falta y ejemplos. El despacho puede decir que lo tiene o que
// no aplica, crear su tarea o copiar la lista. Nada de aquí escribe al cliente.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { AvisoHecho, Boton, Campo, Chip, Dialogo, Texto } from '@/modules/conta/diseno'
import { fecha } from '@/modules/conta/certificados/modelo'
import { euros } from '@/modules/conta/lib/formato'
import { decir, tareaPropia } from './api'
import { COMPROBACIONES, cuanto, ESTADO_HUECO, estadoDe, faltan, GRUPOS, PREGUNTAS, reaparece, textoParaCopiar, type Comprobacion, type Grupo, type Nota, type Simulacro } from './comprobaciones'

type Hacer = (f: () => Promise<string>) => Promise<boolean>
interface Comun { cuenta: string; s: Simulacro; hacer: Hacer; ocupado: boolean }

export function PanelSimulacro({ cuenta, s, hacer, ocupado, pasar, aviso, cerrar }: Comun & { pasar: () => void; aviso: { ok: boolean; texto: string } | null; cerrar: () => void }) {
  const pendientes = faltan(s), resto = COMPROBACIONES.filter((c) => !pendientes.includes(c))
  const comun = { cuenta, s, hacer, ocupado }
  const copiar = () => void hacer(async () => {
    await navigator.clipboard.writeText(textoParaCopiar(s, euros))
    return `Copiado lo que le falta a ${s.cliente}. Sumied no lo ha mandado a nadie.`
  })
  const tarea = () => void hacer(() => tareaPropia(cuenta, s.party_id, `Preparar la documentación de ${s.cliente} por si hay inspección`, textoParaCopiar(s, euros), pendientes.map((c) => c.titulo)))
  return (
    <Dialogo lateral titulo={s.cliente} alCerrar={cerrar} explicacion={s.hecho_at ? `Mirado el ${fecha(s.hecho_at)}. Se miran los últimos cuatro años y el actual.` : 'Todavía no se ha pasado el simulacro a este cliente.'}
      acciones={<><Boton disabled={ocupado} onClick={copiar}>Copiar la lista</Boton>{!!pendientes.length && <Boton disabled={ocupado} onClick={tarea}>Crear tarea para mí</Boton>}
        <Boton variante="principal" disabled={ocupado} onClick={pasar}>Volver a mirar</Boton></>}>
      {aviso && <AvisoHecho tono={aviso.ok ? 'ok' : 'falta'}>{aviso.texto}</AvisoHecho>}
      {s.fallo && <AvisoHecho tono="falta">La última vez no se pudo mirar: {s.fallo}</AvisoHecho>}
      <div className="prv-botones"><Link to={rutaConta(`crm/clientes/${s.party_id}`)}>Ver la ficha del cliente</Link><Link to={rutaConta(`despacho/subvenciones?de=${s.party_id}`)}>Ver sus subvenciones</Link></div>
      {(Object.keys(GRUPOS) as Grupo[]).map((g) => {
        const l = pendientes.filter((c) => c.grupo === g)
        return l.length ? <section key={g} className="prv-lista" aria-label={GRUPOS[g]}><h3 className="prv-grupo">{GRUPOS[g]}</h3>{l.map((c) => <Falta key={c.clave} c={c} {...comun} />)}</section> : null
      })}
      {!pendientes.length && s.hecho_at && <p className="prv-nota">No le falta nada de lo que se ha podido mirar.</p>}
      <section className="prv-bloque" aria-label="Pregúntaselo al cliente">
        <h3>Pregúntaselo al cliente</h3>
        <p className="prv-nota">También se lo pedirían, y Sumied no lo puede ver.</p>
        <div>{PREGUNTAS.map((p) => <Linea key={p.clave} clave={p.clave} titulo={p.titulo} detalle={p.pide} nota={s.notas[p.clave]} {...comun} />)}</div>
      </section>
      <section className="prv-bloque" aria-label="Lo demás que se mira">
        <h3>Lo demás que se mira</h3>
        <div>{resto.map((c) => {
          const e = estadoDe(s, c.clave)
          return <Linea key={c.clave} clave={c.clave} titulo={c.titulo} estado={ESTADO_HUECO[e]} detalle={e === 'sin_mirar' && s.hecho_at ? c.sinMirar : undefined} nota={e === 'lo_tiene' || e === 'no_aplica' ? s.notas[c.clave] : undefined} sinBotones={e === 'bien' || e === 'sin_mirar'} {...comun} />
        })}</div>
      </section>
    </Dialogo>
  )
}

const deNota = (n: Nota) => `${n.que === 'lo_tiene' ? 'Lo tiene' : 'No aplica'}${n.motivo ? `: ${n.motivo}` : ''}. Lo apuntó ${n.por ?? 'alguien del despacho'} el ${fecha(n.at)}.`

function Falta({ c, cuenta, s, hacer, ocupado }: Comun & { c: Comprobacion }) {
  const h = s.huecos[c.clave], q = cuanto(c, h, euros)
  const quedan = (h.n ?? 0) - (h.ej?.length ?? 0)
  return (
    <article className="prv-bloque" aria-label={c.titulo}>
      <div className="prv-cabeza"><h3>{c.titulo}</h3><Chip tono={c.grave ? 'falta' : 'duda'}>{c.grave ? 'Grave' : 'Pendiente'}</Chip></div>
      {q && <p><strong>{q}</strong></p>}
      <p className="prv-nota">{c.pide}</p>
      {!!h.ej?.length && <ul className="prv-lista prv-ejemplos">{h.ej.map((e, i) => <li key={i}>{e}</li>)}{quedan > 0 && c.grupo !== 'responder' && c.clave !== 'numeracion' && <li>y {quedan.toLocaleString('es-ES')} más</li>}</ul>}
      {reaparece(s, c.clave) && <p className="prv-nota">Vuelve a salir porque hay más que cuando se apuntó. {deNota(s.notas[c.clave])}</p>}
      <div className="prv-botones"><Link to={rutaConta(`crm/clientes/${s.party_id}?s=${c.ficha}`)}>Ir a arreglarlo</Link><Decir clave={c.clave} titulo={c.titulo} cuenta={cuenta} s={s} hacer={hacer} ocupado={ocupado} /></div>
    </article>
  )
}

function Linea({ clave, titulo, estado, detalle, nota, sinBotones, cuenta, s, hacer, ocupado }: Comun & {
  clave: string; titulo: string; estado?: { nombre: string; tono: 'falta' | 'seguro' | 'neutro' | string }; detalle?: string; nota?: Nota; sinBotones?: boolean
}) {
  return (
    <div className="prv-linea">
      <span className="prv-dos"><span>{titulo}</span>{(nota || detalle) && <small>{nota ? deNota(nota) : detalle}</small>}</span>
      <span className="prv-botones">
        {estado && !nota && <Chip tono={estado.tono as 'neutro'}>{estado.nombre}</Chip>}
        {nota ? <Boton variante="enlace" aria-label={`Quitar lo apuntado de ${titulo}`} disabled={ocupado} onClick={() => void hacer(() => decir(cuenta, s.party_id, clave, null, null))}>Quitar</Boton>
          : !sinBotones && <Decir clave={clave} titulo={titulo} cuenta={cuenta} s={s} hacer={hacer} ocupado={ocupado} />}
      </span>
    </div>
  )
}

/** «Lo tiene» de un clic; «No aplica», con su porqué: lo leerá quien lo mire después. */
function Decir({ clave, titulo, cuenta, s, hacer, ocupado }: Comun & { clave: string; titulo: string }) {
  const [motivo, setMotivo] = useState<string | null>(null)
  if (motivo !== null) return (
    <span className="prv-botones">
      <Campo etiqueta="Por qué no aplica">{(p) => <Texto {...p} valor={motivo} alCambiar={setMotivo} maxLength={500} />}</Campo>
      <Boton disabled={ocupado || !motivo.trim()} onClick={() => void hacer(() => decir(cuenta, s.party_id, clave, 'no_aplica', motivo)).then((ok) => { if (ok) setMotivo(null) })}>Guardar</Boton>
      <Boton variante="fantasma" onClick={() => setMotivo(null)}>Cancelar</Boton>
    </span>
  )
  return <>
    <Boton variante="enlace" aria-label={`Lo tiene: ${titulo}`} disabled={ocupado} onClick={() => void hacer(() => decir(cuenta, s.party_id, clave, 'lo_tiene', null))}>Lo tiene</Boton>
    <Boton variante="enlace" aria-label={`No aplica: ${titulo}`} disabled={ocupado} onClick={() => setMotivo('')}>No aplica</Boton>
  </>
}
