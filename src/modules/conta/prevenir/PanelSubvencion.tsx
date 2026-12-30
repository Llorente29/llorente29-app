// src/modules/conta/prevenir/PanelSubvencion.tsx
//
// SUB2 · Una convocatoria: el plazo, para quién es, dónde se pide y a qué clientes encaja. «Interesa» y «Apartar» solo se apuntan; la tarea se
// crea para quien la pide y solo en Sumied.
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { AvisoHecho, Boton, Dialogo } from '@/modules/conta/diseno'
import { euros } from '@/modules/conta/lib/formato'
import { decidir, leerClientesDe, tareaPropia } from './api'
import { AVISOS, enDuda, enlaceOficial, enlaceSeguro, plazo, type ClienteDe, type Fila } from './subvenciones'

export function PanelSubvencion({ cuenta, f, de, ahora, hacer, ocupado, aviso, cerrar }: {
  cuenta: string; f: Fila; de: { party_id: string; nombre: string } | null; ahora: Date; hacer: (x: () => Promise<string>) => Promise<boolean>; ocupado: boolean
  aviso: { ok: boolean; texto: string } | null; cerrar: () => void
}) {
  const q = useQuery({ queryKey: ['cyn-subv', cuenta, 'clientes', f.numero], queryFn: () => leerClientesDe(cuenta, f.numero) })
  const p = plazo(f, ahora), sede = enlaceSeguro(f.sede_url), bases = enlaceSeguro(f.bases_url)
  const todos = (q.data ?? []).filter((c) => !de || c.party_id === de.party_id)
  const grupos: [string, ClienteDe[]][] = [['Encajan', todos.filter((c) => c.decision !== 'apartada' && !c.dudas.length)], ['Hay que mirarlos', todos.filter((c) => c.decision !== 'apartada' && c.dudas.length)], ['Apartados', todos.filter((c) => c.decision === 'apartada')]]
  const apartadaDelDespacho = !de && f.decision === 'apartada'
  const tarea = (c: ClienteDe) => hacer(() => tareaPropia(cuenta, c.party_id, `Subvención para ${c.cliente}: ${f.titulo.length > 90 ? `${f.titulo.slice(0, 89)}…` : f.titulo}`,
    [f.titulo, `${p.texto}, ${p.detalle}`, `Convocatoria: ${enlaceOficial(f.numero)}`, ...(sede ? [`Se pide en: ${sede}`] : []), ...c.dudas.map((x) => `Mirar: ${enDuda([x])}`), ...c.avisos.map((x) => AVISOS[x] ?? x)].join('\n')))
  return (
    <Dialogo lateral titulo={f.titulo} alCerrar={cerrar}
      acciones={de ? undefined : apartadaDelDespacho ? <Boton disabled={ocupado} onClick={() => void hacer(() => decidir(cuenta, f.numero, null, null))}>Recuperar</Boton>
        : <Boton disabled={ocupado} onClick={() => void hacer(() => decidir(cuenta, f.numero, null, 'apartada')).then((ok) => { if (ok) cerrar() })}>Apartar para todos</Boton>}>
      {aviso && <AvisoHecho tono={aviso.ok ? 'ok' : 'falta'}>{aviso.texto}</AvisoHecho>}
      <div className="prv-chips"><span className="prv-plazo prv-dos" data-prisa={p.prisa}><strong>{p.texto}</strong></span><span className="prv-nota">{p.detalle}</span></div>
      <dl className="prv-datos">
        <dt>Convoca</dt><dd>{[f.administracion, f.organo !== f.administracion ? f.organo : null].filter(Boolean).join(' · ') || 'No lo dice'}</dd>
        <dt>Presupuesto</dt><dd>{f.presupuesto ? `${euros(f.presupuesto)} en total` : 'No lo dice'}</dd>
        {!!f.instrumentos?.length && <><dt>Qué dan</dt><dd>{f.instrumentos.join(', ')}</dd></>}
        {f.finalidad && <><dt>Para qué</dt><dd>{f.finalidad}</dd></>}
        <dt>Zona</dt><dd>{f.regiones?.length ? f.regiones.join(', ') : 'No lo dice'}</dd>
        <dt>Actividad</dt><dd>{f.sectores?.length ? f.sectores.join(', ') : 'No lo dice'}</dd>
        <dt>Número</dt><dd>{f.numero}</dd>
      </dl>
      <div className="prv-botones"><a href={enlaceOficial(f.numero)} target="_blank" rel="noreferrer">Ver la convocatoria oficial</a>{bases && <a href={bases} target="_blank" rel="noreferrer">Las bases</a>}{sede && <a href={sede} target="_blank" rel="noreferrer">Dónde se pide</a>}</div>
      {q.isLoading && <p className="prv-nota">Buscando a quién encaja…</p>}
      {q.isError && <AvisoHecho tono="falta">{(q.error as Error).message}</AvisoHecho>}
      {q.data && !todos.length && <p className="prv-nota">Ya no encaja con ningún cliente.</p>}
      {grupos.map(([t, l]) => !!l.length && (
        <section key={t} className="prv-bloque" aria-label={t}><h3>{t} · {l.length}</h3><div>{l.map((c) => (
          <div key={c.party_id} className="prv-linea">
            <span className="prv-dos"><Link to={rutaConta(`crm/clientes/${c.party_id}`)}>{c.cliente}</Link>
              {!!c.dudas.length && <small>Por mirar: {enDuda(c.dudas)}</small>}{c.avisos.map((a) => <small key={a}>{AVISOS[a] ?? a}</small>)}{c.decision === 'interesa' && <small>Apuntado: le interesa</small>}</span>
            <span className="prv-botones">
              {c.decision ? <Boton variante="enlace" aria-label={`Quitar lo apuntado de ${c.cliente}`} disabled={ocupado} onClick={() => void hacer(() => decidir(cuenta, f.numero, c.party_id, null))}>{c.decision === 'apartada' ? 'Recuperar' : 'Quitar «interesa»'}</Boton> : <>
                <Boton variante="enlace" aria-label={`Le interesa a ${c.cliente}`} disabled={ocupado} onClick={() => void hacer(() => decidir(cuenta, f.numero, c.party_id, 'interesa'))}>Interesa</Boton>
                <Boton variante="enlace" aria-label={`Apartar para ${c.cliente}`} disabled={ocupado} onClick={() => void hacer(() => decidir(cuenta, f.numero, c.party_id, 'apartada'))}>Apartar</Boton></>}
              {c.decision !== 'apartada' && <Boton variante="enlace" aria-label={`Crear tarea para ${c.cliente}`} disabled={ocupado} onClick={() => void tarea(c)}>Crear tarea para mí</Boton>}
            </span>
          </div>))}</div></section>
      ))}
    </Dialogo>
  )
}
