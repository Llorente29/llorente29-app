// src/modules/conta/crm/clientes/ficha/FichaPage.tsx
//
// CRM23 · La FICHA 360 de un cliente (módulo 3 del mapa, PR 3a), fiel a la maqueta aprobada por Julio el 14/12:
// cabecera con el estado ESTIMADO y su porqué, las cifras, los responsables por área (próximamente), en el centro la
// línea de tiempo única por días, y a la derecha lo que paga (con su tarifa y sus trabajadores), recibos, datos clave,
// relaciones, embudos y lo que hay en Bitrix24, en solo lectura. Lo que la maqueta dibuja y aún no existe sale como
// «Próximamente», sin inventar datos. En /conta/crm/clientes/:cliente.
//
// CRM24 (PR 3b): se ESCRIBE desde la ficha (nota, llamada y tarea; WhatsApp y correo llevan a la Bandeja) y la nota
// fijada va arriba de la línea de tiempo. Las notas se fijan, se sueltan y se borran desde la propia línea.
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle, ArrowLeft, CheckSquare, ChevronRight, CircleCheck, Clock, ExternalLink, FileText, GitBranch, IdCard, Link2, Mail,
  MessageSquare, Phone, Pin, PinOff, RefreshCw, StickyNote, Trash2, Users, Wallet,
} from 'lucide-react'
import * as canal from '@/modules/conta/crm/canal'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { rutaConta } from '@/config/navegacion'
import { colorDe, iniciales } from '@/modules/conta/crm/equipo/modelo'
import { euros } from '@/modules/conta/crm/clientes/modelo'
import { borrarNota, fijarNota, leerFicha360 } from '@/modules/conta/crm/clientes/ficha/api'
import {
  cifras, contarMomentos, datosClave, embudosDelCliente, FILTROS_TIEMPO, haceCuanto, horaMadrid, lineaDeTiempo, notaFijada, porDias, PROXIMAMENTE,
  relaciones, resumenCrm, type ClaseMomento, type Momento,
} from '@/modules/conta/crm/clientes/ficha/modelo'
import { Escribir } from '@/modules/conta/crm/clientes/ficha/Escribir'
import { LoQuePaga, Recibos } from '@/modules/conta/crm/clientes/ficha/LoQuePaga'
import { rutaFichaCliente, useLoQuePaga } from '@/modules/conta/crm/clientes/ficha/cobros'
import { BandaSuspendido } from '@/modules/conta/crm/clientes/ficha/BandaSuspendido'
import { Atributo, Chip, MarcoCrm, Vacio } from '@/modules/conta/crm/piel/Piel'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import './ficha.css'

const ICONO: Record<ClaseMomento, typeof Mail> = { conversacion: MessageSquare, nota: StickyNote, tarea: CheckSquare, crm: RefreshCw, cambio: GitBranch }
const COLOR: Record<ClaseMomento, string> = { conversacion: 'verde', nota: 'ambar', tarea: 'violeta', crm: 'turquesa', cambio: 'gris' }

export default function FichaClientePage() {
  const { accountId: cuenta, userId: yo } = useCuentaConta()
  const qc = useQueryClient()
  const { cliente = '' } = useParams()
  const q = useQuery({ queryKey: ['crm', cuenta, 'ficha360', cliente], enabled: !!cuenta && !!cliente, staleTime: 60_000, queryFn: () => leerFicha360(cuenta!, cliente) })
  const paga = useLoQuePaga(cuenta ?? null, cliente)
  const [filtro, setFiltro] = useState<'todo' | ClaseMomento>('todo')
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const ahora = useMemo(() => new Date(), [])
  const personasQ = useQuery({ queryKey: ['crm', cuenta, 'canal', 'personas'], enabled: !!cuenta, staleTime: 300_000, queryFn: () => canal.personas(cuenta!) })
  const autores = useMemo(() => new Map((personasQ.data ?? []).map((p) => [p.user_id, p.nombre])), [personasQ.data])

  const d = q.data
  const momentos = useMemo(() => (d ? lineaDeTiempo(d.actividad, d.registros, d.notas, autores) : []), [d, autores])
  const fijada = useMemo(() => notaFijada(momentos), [momentos])
  const cuantos = useMemo(() => contarMomentos(momentos), [momentos])
  const embudos = useMemo(() => (d ? embudosDelCliente(d.registros) : []), [d])
  const c = useMemo(() => (d ? cifras(d.estado, d.tareas, momentos, embudos, d.fuentes, ahora) : null), [d, momentos, embudos, ahora])
  const clave = useMemo(() => (d ? datosClave(d.party, d.fuentes) : null), [d])
  const rels = useMemo(() => (d ? relaciones(cliente, d.fuentes, d.duplicados, d.nombres) : []), [d, cliente])
  const crm = useMemo(() => (d ? resumenCrm(d.fuentes) : []), [d])
  const grupos = useMemo(() => porDias(momentos.filter((m) => (filtro === 'todo' || m.clase === filtro) && m.id !== fijada?.id), ahora), [momentos, filtro, ahora, fijada])
  const recargar = () => qc.invalidateQueries({ queryKey: ['crm', cuenta, 'ficha360', cliente] })
  const sobreNota = async (m: Momento, que: 'fijar' | 'soltar' | 'borrar') => {
    if (!m.nota || !cuenta) return
    setAviso(null)
    try {
      if (que === 'borrar') await borrarNota(cuenta, m.nota.id)
      else await fijarNota(cuenta, cliente, m.nota.id, que === 'fijar')
      await recargar()
      setAviso({ ok: true, texto: que === 'borrar' ? 'Nota borrada de la ficha.' : que === 'fijar' ? 'Nota fijada arriba de la línea de tiempo.' : 'Nota soltada: vuelve a su día.' })
    } catch (e) {
      setAviso({ ok: false, texto: `No se ha podido: ${(e as Error).message}` })
    }
  }
  const pintar = (m: Momento, enFijada = false) => {
    const I = enFijada ? Pin : ICONO[m.clase]
    const n = m.nota
    return (
      <li key={m.id} className={`fc-momento${enFijada ? ' fc-momento-fijada' : ''}`}>
        <span className={`crm-ico crm-c-${enFijada ? 'ambar' : COLOR[m.clase]} fc-momento-ico`} aria-hidden><I size={12} /></span>
        <div className="fc-momento-texto">
          <div className="fc-momento-cab"><b>{enFijada ? `Fijada · ${m.titulo}` : m.titulo}</b>
            <span className="fc-tenue fc-der">{enFijada ? haceCuanto(m.at, ahora) : horaMadrid(m.at)}</span></div>
          {m.de && <div className="fc-tenue">{m.de}</div>}
          {m.texto && <p className={`fc-momento-cuerpo${n ? ' fc-momento-nota' : ''}`}>{m.texto}</p>}
          {n && n.tipo !== 'sistema' && (
            <div className="fc-momento-acc">
              <button className="eq-boton eq-boton-chico" onClick={() => void sobreNota(m, n.fijada ? 'soltar' : 'fijar')}>
                {n.fijada ? <><PinOff size={12} aria-hidden />Soltar</> : <><Pin size={12} aria-hidden />Fijar arriba</>}
              </button>
              {(n.autorId === yo) && (
                <button className="eq-boton eq-boton-chico" onClick={() => { if (window.confirm('¿Borrar esta nota de la ficha?')) void sobreNota(m, 'borrar') }}>
                  <Trash2 size={12} aria-hidden />Borrar
                </button>
              )}
            </div>
          )}
        </div>
      </li>
    )
  }

  const volver = <Link className="cl-enlace fc-volver" to={rutaConta('crm/clientes')}><ArrowLeft size={14} aria-hidden />Clientes</Link>

  if (q.isError) return <MarcoCrm actual="clientes"><div className="crm-cuerpo">{volver}<p className="eq-error" role="alert">{(q.error as Error).message}</p></div></MarcoCrm>
  if (q.isLoading || !d) return <MarcoCrm actual="clientes"><div className="crm-cuerpo">{volver}<p className="fc-tenue">Cargando la ficha…</p></div></MarcoCrm>
  if (!d.party) {
    return (
      <MarcoCrm actual="clientes"><div className="crm-cuerpo">{volver}
        <Vacio icono={Users} titulo="Este cliente no está en esta cuenta">Puede que sea de otra cuenta o que se haya unido con otra ficha.</Vacio>
      </div></MarcoCrm>
    )
  }

  const nombre = d.party.name?.trim() || 'Sin nombre'
  const e = d.estado
  const debe = paga.data?.fila.debeCent ?? 0
  const servicios = paga.data?.servicios.length ?? null

  return (
    <MarcoCrm actual="clientes">
      <div className="fc">
        <nav className="fc-migas" aria-label="Dónde estás">{volver}<ChevronRight size={13} aria-hidden /><span>{nombre}</span></nav>

        {/* ── Cabecera ── */}
        <header className="fc-cab">
          <span className={`eq-cara eq-cara-${colorDe(cliente)} fc-cara`} aria-hidden>{iniciales(nombre)}</span>
          <div className="fc-cab-texto">
            <h1 className="fc-nombre">{nombre}</h1>
            <div className="fc-cab-linea">
              <span className="cl-nif">{clave?.nif ?? 'Sin NIF'}</span>
              {e?.solo_renta && <Chip tono="cielo" titulo={e.solo_renta_porque ?? undefined}>Solo renta</Chip>}
              {d.party.archived_at && <Chip tono="gris">Archivado</Chip>}
              {d.party.created_at && <span className="fc-tenue">En Sumied desde {new Date(d.party.created_at).toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid', month: 'long', year: 'numeric' })}</span>}
            </div>
          </div>
          <div className="fc-cab-botones">
            {clave?.telefonos[0] && <a className="eq-boton" href={`tel:${clave.telefonos[0]}`}><Phone size={14} aria-hidden />Llamar</a>}
            {clave?.correos[0] && <a className="eq-boton" href={`mailto:${clave.correos[0]}`}><Mail size={14} aria-hidden />Correo</a>}
            {clave?.enlaceCrm && <a className="eq-boton" href={clave.enlaceCrm} target="_blank" rel="noreferrer noopener"><ExternalLink size={14} aria-hidden />Abrir en Bitrix24</a>}
          </div>
        </header>

        <BandaSuspendido cuenta={cuenta!} partyId={cliente} />

        {/* ── Estado estimado y su porqué ── */}
        {e && (
          <section className={`fc-estado fc-estado-${e.revisar ? 'revisar' : e.estado}`} aria-label="Estado del cliente">
            <span className="fc-estado-et">{e.estimado ? 'Estimado' : 'Estado'}</span>
            <b>{e.estado === 'activo' ? 'Activo' : 'Inactivo'}</b>
            {e.revisar && <Chip tono="ambar" icono={AlertTriangle}>Por revisar</Chip>}
            <span className="fc-estado-porque">{e.porque}</span>
            {e.calculado_at && <span className="fc-tenue fc-der">Calculado {haceCuanto(e.calculado_at, ahora)} a las {horaMadrid(e.calculado_at)}</span>}
          </section>
        )}

        {/* ── Las cifras ── */}
        <section className="fc-cifras" aria-label="Cifras del cliente">
          <Cifra icono={Wallet} color="azul" et="Servicios" cifra={servicios === null ? '—' : String(servicios)} sub={paga.data ? `${paga.data.totalRecibo} en ${paga.data.mesRecibo}` : paga.isLoading ? 'Cargando…' : 'Sin cobros con el despacho'} />
          <Cifra icono={AlertTriangle} color={debe > 0 ? 'rosa' : 'gris'} et="Debe" cifra={debe > 0 ? euros(debe / 100) : '0 €'} sub={paga.data?.fila.devueltos.length ? `${paga.data.fila.devueltos.length} ${paga.data.fila.devueltos.length === 1 ? 'recibo devuelto' : 'recibos devueltos'}` : 'Nada pendiente'} rojo={debe > 0} />
          <Cifra icono={CheckSquare} color="violeta" et="Pendiente" cifra={`${c!.tareasAbiertas}`} sub={c!.tareasVencidas ? `${c!.tareasVencidas} vencida${c!.tareasVencidas === 1 ? '' : 's'}` : c!.tareasAbiertas === 1 ? 'tarea abierta' : 'tareas abiertas'} />
          <Cifra icono={GitBranch} color="ambar" et="Embudos" cifra={`${c!.embudosAbiertos}`} sub={`abiertos de ${embudos.length}`} />
          <Cifra icono={Clock} color="turquesa" et="Último contacto" cifra={haceCuanto(c!.ultimoContacto, ahora) ?? '—'} sub={c!.ultimoContacto ? 'correo o WhatsApp' : 'Sin conversaciones en Sumied'} />
          <Cifra icono={CircleCheck} color="verde" et="Al mes (estimado)" cifra={c!.alMes ? euros(c!.alMes) : '—'} sub={c!.alMes ? 'cobro activo' : 'sin cobro activo'} />
        </section>

        <div className="fc-cuerpo">
          {/* ── Centro: la línea de tiempo ── */}
          <main className="fc-centro">
            <Escribir cuenta={cuenta!} partyId={cliente} nombre={nombre} yo={yo ?? null} correo={clave?.correos[0] ?? null} alGuardar={recargar} />
            {aviso && <p className={aviso.ok ? 'fc-esc-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}

            {fijada && <ul className="fc-tiempo fc-fijada" aria-label="Nota fijada">{pintar(fijada, true)}</ul>}

            <div className="cl-filtros" role="tablist" aria-label="Qué ver en la línea de tiempo">
              {FILTROS_TIEMPO.map((f) => (
                <button key={f.id} role="tab" className="eq-pestana" aria-selected={filtro === f.id} onClick={() => setFiltro(f.id)}>
                  {f.etiqueta} <span className="eq-num">{cuantos[f.id].toLocaleString('es-ES')}</span>
                </button>
              ))}
            </div>

            {grupos.length === 0 && (
              <Vacio icono={MessageSquare} titulo={momentos.length ? 'Nada de este tipo' : 'Aún no hay actividad de este cliente'}>
                {momentos.length ? 'Prueba con «Todo».' : 'Aquí saldrán sus notas, llamadas, correos, WhatsApp, tareas y cambios en Bitrix24. Escribe la primera nota arriba.'}
              </Vacio>
            )}
            <ol className="fc-tiempo" aria-label="Línea de tiempo">
              {grupos.map((g) => (
                <li key={g.dia}>
                  <h3 className="fc-dia">{g.titulo}</h3>
                  <ul>{g.momentos.map((m) => pintar(m))}</ul>
                </li>
              ))}
            </ol>
            {d.actividadTotal + d.notas.length > momentos.length && (
              <p className="fc-tenue">Se enseñan las {momentos.length.toLocaleString('es-ES')} más recientes de {(d.actividadTotal + d.notas.length).toLocaleString('es-ES')}.</p>
            )}
          </main>

          {/* ── Lateral ── */}
          <aside className="fc-lado">
            <LoQuePaga partyId={cliente} q={paga} />
            <Recibos q={paga} />

            <section className="crm-tarjeta fc-panel" aria-label="Datos clave">
              <header className="fc-panel-cab"><IdCard size={15} aria-hidden /><b>Datos clave</b></header>
              <div className="crm-attrs">
                <Atributo icono={IdCard} nombre="NIF">{clave?.nif ?? 'Sin NIF'}</Atributo>
                {clave?.telefonos.map((t) => <Atributo key={t} icono={Phone} nombre="Teléfono"><a href={`tel:${t}`}>{t}</a></Atributo>)}
                {clave?.correos.map((m) => <Atributo key={m} icono={Mail} nombre="Correo"><a href={`mailto:${m}`}>{m}</a></Atributo>)}
                {!clave?.telefonos.length && !clave?.correos.length && <span className="fc-tenue">Sin teléfono ni correo en el CRM.</span>}
              </div>
              <p className="fc-tenue">Dirección de facturas, IBAN y DNI de socios: en la ficha de cobros (los datos delicados irán con su permiso).</p>
            </section>

            <section className="crm-tarjeta fc-panel" aria-label="Relaciones">
              <header className="fc-panel-cab"><Link2 size={15} aria-hidden /><b>Relaciones</b><span className="fc-tenue">{rels.length}</span></header>
              {rels.length === 0 && <p className="fc-tenue">Sin contactos ni fichas relacionadas.</p>}
              <ul className="fc-lista">
                {rels.map((r) => (
                  <li key={r.clave} className="fc-rel">
                    <span className={`eq-cara eq-cara-${colorDe(r.clave)}`} style={{ width: 28, height: 28, fontSize: 11 }} aria-hidden>{iniciales(r.nombre)}</span>
                    <div className="fc-rel-texto">
                      <div>{r.otraFicha ? <Link className="cl-enlace" to={rutaFichaCliente(r.otraFicha)}>{r.nombre}</Link> : <b>{r.nombre}</b>}</div>
                      <div className="fc-tenue">{r.detalle}</div>
                    </div>
                    <Chip tono={r.tono}>{r.papel}</Chip>
                    {r.url && <a href={r.url} target="_blank" rel="noreferrer noopener" className="cl-enlace" aria-label={`Ver ${r.nombre} en Bitrix24`}><ExternalLink size={12} aria-hidden /></a>}
                  </li>
                ))}
              </ul>
              {rels.some((r) => r.otraFicha) && <p className="fc-tenue">Unir o descartar duplicados llega con la bandeja de duplicados (PR 4).</p>}
            </section>

            <section className="crm-tarjeta fc-panel" aria-label="Embudos">
              <header className="fc-panel-cab"><GitBranch size={15} aria-hidden /><b>Embudos</b><span className="fc-tenue">{c!.embudosAbiertos} abiertos</span></header>
              {embudos.length === 0 && <p className="fc-tenue">No está en ningún embudo.</p>}
              <ul className="fc-lista">
                {embudos.slice(0, 12).map((x) => (
                  <li key={x.id} className="fc-embudo">
                    <div className="fc-servicio-fila">
                      <Chip tono={x.abierto ? 'azul' : x.cierre === 'ganado' ? 'verde' : 'gris'}>{x.embudo}</Chip>
                      <span className="fc-servicio-nombre">{x.titulo}</span>
                      {x.importe ? <span className="fc-der fc-importe">{euros(x.importe)}</span> : null}
                    </div>
                    <div className="fc-tenue">{x.paso}{x.desde ? ` · ${haceCuanto(x.desde, ahora)}` : ''}</div>
                  </li>
                ))}
              </ul>
              {embudos.length > 12 && <p className="fc-tenue">Y {embudos.length - 12} más, cerrados o antiguos.</p>}
            </section>

            <section className="crm-tarjeta fc-panel fc-bitrix" aria-label="En Bitrix24, solo lectura">
              <header className="fc-panel-cab"><RefreshCw size={15} aria-hidden /><b>En Bitrix24</b><Chip tono="turquesa">solo lectura</Chip>
                {clave?.enlaceCrm && <a className="cl-enlace fc-der" href={clave.enlaceCrm} target="_blank" rel="noreferrer noopener">Abrir</a>}</header>
              {crm.length === 0 && <p className="fc-tenue">No tiene ninguna ficha en Bitrix24.</p>}
              <div className="crm-attrs">
                {crm.map((r) => (
                  <div key={r.tipo} className="crm-attr"><span className="fc-et">{r.etiqueta}</span><span>{r.cuantas}{r.borradas ? ` · ${r.borradas} borrada${r.borradas === 1 ? '' : 's'} allí` : ''}</span></div>
                ))}
              </div>
              <p className="fc-tenue">Sumied lee Bitrix24 cada 10 minutos y nunca escribe en él.</p>
            </section>

            <section className="crm-tarjeta fc-panel fc-proximo" aria-label="Próximamente">
              <header className="fc-panel-cab"><FileText size={15} aria-hidden /><b>Próximamente en la ficha</b></header>
              <ul className="fc-lista">
                {PROXIMAMENTE.map((p) => <li key={p.id}><b>{p.titulo}.</b> <span className="fc-tenue">{p.que}</span></li>)}
              </ul>
            </section>
          </aside>
        </div>
      </div>
    </MarcoCrm>
  )
}

function Cifra({ icono: I, color, et, cifra, sub, rojo }: { icono: typeof Mail; color: string; et: string; cifra: string; sub: string; rojo?: boolean }) {
  return (
    <div className="crm-total fc-cifra">
      <span className={`crm-ico crm-ico-g crm-c-${color}`} aria-hidden><I size={16} /></span>
      <div className="crm-total-texto">
        <div className="crm-total-et">{et}</div>
        <div className={`crm-total-cifra${rojo ? ' fc-rojo' : ''}`}>{cifra}</div>
        <div className="crm-total-sub">{sub}</div>
      </div>
    </div>
  )
}
