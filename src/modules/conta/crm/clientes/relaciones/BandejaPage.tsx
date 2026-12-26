// src/modules/conta/crm/clientes/relaciones/BandejaPage.tsx
//
// CRM25 · La BANDEJA DE DUPLICADOS (módulo 3 del mapa, PR 4), en /conta/crm/clientes/duplicados. Las propuestas del motor
// de identidad (CRM21) y las relaciones que dice Bitrix24, para que una persona las decida: las dos fichas lado a lado
// (nombre, NIF, contacto, si cobra, si tiene contabilidad o código de Cegid) y un botón por decisión.
//   · «Unir»: primero dice qué pasaría (en seco, por el mismo camino: cuál queda y por qué, lo que pasa a ella y los
//     avisos) y se confirma. Se puede deshacer desde «Hechas». En Bitrix24 siguen las dos fichas: no se toca.
//   · «No son el mismo»: se descarta y no vuelve. «Relacionar»: pasa a ser una relación con su papel.
// Regla 7: ninguna se esconde (pestañas con su número). Regla 8: cada decisión confirma con contenido o falla en pantalla.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowLeft, Check, Copy, ExternalLink, GitMerge, Link2, Undo2, Users, X } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { rutaConta } from '@/config/navegacion'
import { euros } from '@/modules/conta/crm/clientes/modelo'
import { rutaFichaCliente } from '@/modules/conta/crm/clientes/ficha/cobros'
import {
  decidirRelacion, descartarDuplicado, deshacerUnion, leerBandeja, reabrirDuplicado, relacionarDuplicado, unir, verUnir,
} from '@/modules/conta/crm/clientes/relaciones/api'
import {
  contarBandeja, llevaPorcentaje, loQuePasa, ORIGEN, PAPELES, papelEnPalabras, papelPorDefecto, PESTANAS,
  type LadoDuplicado, type Papel, type PestanaBandeja, type PropuestaDuplicado, type PropuestaRelacion, type ResultadoUnir,
} from '@/modules/conta/crm/clientes/relaciones/modelo'
import { Cabecera, Chip, MarcoCrm, Total, Vacio } from '@/modules/conta/crm/piel/Piel'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import '@/modules/conta/crm/clientes/ficha/ficha.css'
import './relaciones.css'

type Aviso = { ok: boolean; texto: string; deshacer?: () => Promise<unknown> } | null
const DE_50_EN_50 = 50

export default function BandejaDuplicadosPage() {
  const { accountId: cuenta } = useCuentaConta()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'bandeja'], enabled: !!cuenta, staleTime: 30_000, queryFn: () => leerBandeja(cuenta!) })
  const [pestana, setPestana] = useState<PestanaBandeja>('confirmar')
  const [hasta, setHasta] = useState(DE_50_EN_50)
  const [aviso, setAviso] = useState<Aviso>(null)
  const [ocupada, setOcupada] = useState<string | null>(null)
  const cuantos = useMemo(() => contarBandeja(q.data), [q.data])
  const b = q.data

  const refrescar = () => Promise.all(['bandeja', 'clientes', 'ficha360', 'relaciones', 'identidad-resumen'].map((k) => qc.invalidateQueries({ queryKey: ['crm', cuenta, k] })))
  const hacer = async (clave: string, fn: () => Promise<unknown>, ok: string, mal: string, deshacer?: () => Promise<unknown>) => {
    setOcupada(clave); setAviso(null)
    try { await fn(); setAviso({ ok: true, texto: ok, deshacer }); await refrescar() } catch (e) { setAviso({ ok: false, texto: `${mal}: ${(e as Error).message}` }) } finally { setOcupada(null) }
  }
  const alDeshacer = async () => {
    if (!aviso?.deshacer) return
    const fn = aviso.deshacer
    setAviso(null)
    await hacer('deshacer', fn, 'Deshecho: todo vuelve a estar como antes.', 'No se ha podido deshacer')
  }

  const duplicados = (b?.duplicados ?? []).filter((d) => (pestana === 'relaciones' ? d.clase === 'relacion' : d.clase === pestana))
  const relacionesBitrix = pestana === 'relaciones' ? b?.relaciones ?? [] : []
  const enPestana = duplicados.length + relacionesBitrix.length

  return (
    <MarcoCrm actual="clientes">
      <Cabecera titulo="Duplicados y relaciones"
        sub={q.isLoading ? 'Cargando las propuestas…' : `${(cuantos.confirmar + cuantos.revisar + cuantos.relaciones).toLocaleString('es-ES')} propuestas por decidir. Sumied las encuentra solo cada 10 minutos; aquí decides tú. En Bitrix24 no cambia nada.`}
        derecha={<Link className="eq-boton crm-solo-menu-antes" to={rutaConta('crm/clientes')}><ArrowLeft size={14} aria-hidden /> Clientes</Link>} />
      <div className="crm-cuerpo cl bd">
        {q.isError && <p className="eq-error" role="alert">{(q.error as Error).message}</p>}
        {b && (
          <section className="crm-totales" aria-label="Lo decidido">
            <Total icono={GitMerge} color="verde" etiqueta="Unidas" cifra={b.decididas.unidas} sub="Fichas del mismo cliente, ya en una" alAbrir={() => setPestana('hechas')} />
            <Total icono={Link2} color="violeta" etiqueta="Relaciones" cifra={b.decididas.relaciones} sub="Confirmadas: se ven en las dos fichas" />
            <Total icono={X} color="gris" etiqueta="Descartadas" cifra={b.decididas.descartadas} sub="No eran el mismo: no vuelven" />
          </section>
        )}

        <div className="cl-filtros" role="tablist" aria-label="Qué propuestas ver">
          {PESTANAS.map((p) => (
            <button key={p.id} role="tab" className="eq-pestana" aria-selected={pestana === p.id} onClick={() => { setPestana(p.id); setHasta(DE_50_EN_50) }}>
              {p.etiqueta} <span className="eq-num">{cuantos[p.id].toLocaleString('es-ES')}</span>
            </button>
          ))}
        </div>
        <p className="cl-nota">{PESTANAS.find((p) => p.id === pestana)!.ayuda}</p>

        {aviso && (
          <p className={aviso.ok ? 'fc-esc-ok bd-aviso' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>
            {aviso.texto}
            {aviso.ok && aviso.deshacer && <button className="cl-enlace" onClick={() => void alDeshacer()}><Undo2 size={12} aria-hidden /> Deshacer</button>}
          </p>
        )}

        {pestana === 'hechas' ? (
          b && b.uniones.length === 0
            ? <Vacio icono={GitMerge} titulo="Aún no se ha unido ninguna ficha desde aquí" />
            : (
              <ul className="bd-hechas">
                {(b?.uniones ?? []).map((u) => (
                  <li key={u.id} className="crm-tarjeta bd-hecha">
                    <div>
                      <div>{u.resumen}</div>
                      <div className="fc-tenue">{u.quien} · {new Date(u.at).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' })}
                        {' · '}<Link className="cl-enlace" to={rutaFichaCliente(u.queda)}>Ver la ficha</Link></div>
                    </div>
                    {u.deshecha ? <Chip>Deshecha</Chip> : (
                      <button className="eq-boton" disabled={!!ocupada} onClick={() => void hacer(`u:${u.id}`, () => deshacerUnion(cuenta!, u.id), 'Deshecho: las dos fichas vuelven a estar como antes (también lo de Nexo).', 'No se ha podido deshacer')}>
                        <Undo2 size={13} aria-hidden /> Deshacer
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )
        ) : (
          <>
            {b && enPestana === 0 && <Vacio icono={Check} titulo="Nada por decidir aquí">Cuando Sumied encuentre algo nuevo, saldrá en esta pestaña.</Vacio>}
            <ul className="bd-lista">
              {duplicados.slice(0, hasta).map((d) => (
                <TarjetaDuplicado key={d.id} cuenta={cuenta!} d={d} ocupada={ocupada} hacer={hacer} />
              ))}
              {relacionesBitrix.slice(0, Math.max(0, hasta - duplicados.length)).map((r) => (
                <TarjetaRelacionBitrix key={r.id} r={r} ocupada={ocupada}
                  confirmar={() => void hacer(`r:${r.id}`, () => decidirRelacion(cuenta!, r.id, true), `Confirmada: ${r.conNombre ?? 'la persona'} es ${papelEnPalabras(r.papel, r.porcentaje, false).toLowerCase()} de ${r.nombre}.`, 'No se ha confirmado')}
                  descartar={() => void hacer(`r:${r.id}`, () => decidirRelacion(cuenta!, r.id, false), `Descartada. Sumied no volverá a proponerla.`, 'No se ha descartado')} />
              ))}
            </ul>
            {enPestana > hasta && (
              <div className="cl-pie">Mostrando {hasta} de {enPestana.toLocaleString('es-ES')}
                <button className="eq-boton" onClick={() => setHasta(hasta + DE_50_EN_50)}>Ver {Math.min(DE_50_EN_50, enPestana - hasta)} más</button>
              </div>
            )}
          </>
        )}
      </div>
    </MarcoCrm>
  )
}

type Hacer = (clave: string, fn: () => Promise<unknown>, ok: string, mal: string, deshacer?: () => Promise<unknown>) => Promise<void>

function Lado({ l, etiqueta }: { l: LadoDuplicado; etiqueta?: string }) {
  return (
    <div className="bd-lado">
      {etiqueta && <div className="bd-lado-et">{etiqueta}</div>}
      <div className="bd-nombre">{l.party ? <Link className="cl-enlace" to={rutaFichaCliente(l.party)}>{l.nombre ?? 'Sin nombre'}</Link> : <b>{l.nombre ?? 'Sin nombre'}</b>}
        {l.url && <a href={l.url} target="_blank" rel="noreferrer noopener" className="cl-enlace" aria-label="Ver en Bitrix24"><ExternalLink size={11} aria-hidden /></a>}</div>
      <div className="bd-datos">
        <span>{l.nif ? `NIF ${l.nif}` : 'Sin NIF'}</span>
        {(l.telefono || l.correo) && <span>{[l.telefono, l.correo].filter(Boolean).join(' · ')}</span>}
      </div>
      <div className="bd-chips">
        {l.estado === 'activo' ? <Chip tono="verde">Activo{l.cobroAlMes ? ` · ${euros(Number(l.cobroAlMes))}/mes` : ''}</Chip> : l.estado ? <Chip>Inactivo</Chip> : null}
        {l.soloRenta && <Chip tono="turquesa">Solo renta</Chip>}
        {l.contabilidad && <Chip tono="azul" titulo="Tiene facturas o apuntes: si se une, queda esta">Contabilidad</Chip>}
        {l.codigo && <Chip tono="cielo" titulo="Código de cliente de Cegid">Cegid {l.codigo}</Chip>}
        {l.fuentes ? <span className="fc-tenue">{l.fuentes} {l.fuentes === 1 ? 'ficha' : 'fichas'} de Nexo</span> : null}
      </div>
    </div>
  )
}

function TarjetaDuplicado({ cuenta, d, ocupada, hacer }: { cuenta: string; d: PropuestaDuplicado; ocupada: string | null; hacer: Hacer }) {
  const [vista, setVista] = useState<ResultadoUnir | { puede: false; porque: string } | null>(null)
  const [mirando, setMirando] = useState(false)
  const [relacionar, setRelacionar] = useState<{ papel: Papel; pct: string } | null>(null)
  const ocupado = ocupada === `d:${d.id}` || mirando
  const sinFicha = !d.a.party || !d.b.party

  const ver = async () => {
    setMirando(true)
    try { setVista(await verUnir(cuenta, d.a.party!, d.b.party!, d.id)) } catch (e) { setVista({ puede: false, porque: (e as Error).message }) } finally { setMirando(false) }
  }
  const confirmarUnion = async () => {
    let union: string | undefined
    await hacer(`d:${d.id}`, async () => { const r = await unir(cuenta, d.a.party!, d.b.party!, d.id); union = r.crmUnion; return r },
      vista && 'queda' in vista ? `${vista.frase}${vista.fraseCrm ? ` ${vista.fraseCrm.replace(/^Unidas: [^.]*\. /, '')}` : ''}` : 'Unidas.',
      'No se han unido', async () => { if (union) await deshacerUnion(cuenta, union) })
    setVista(null)
  }

  return (
    <li className="crm-tarjeta bd-tarjeta">
      <div className="bd-motivo">
        {d.clase === 'relacion' ? <Link2 size={14} aria-hidden /> : d.clase === 'revisar' ? <AlertTriangle size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
        <span>{d.motivo}</span>
      </div>
      <div className="bd-par">
        <Lado l={d.a} />
        <span className="bd-y" aria-hidden>{d.clase === 'relacion' ? '↔' : '='}</span>
        <Lado l={d.b} />
      </div>

      {vista && 'queda' in vista && (
        <div className="bd-vista" role="region" aria-label="Lo que pasará al unir">
          <p><b>Queda «{vista.queda.nombre}»</b>, porque {vista.porqueQueda}. «{vista.seVa.nombre}» se archiva (no se borra).</p>
          {loQuePasa(vista).length > 0 && <p className="fc-tenue">Pasa a la que queda: {loQuePasa(vista).join(', ')}.</p>}
          {vista.avisos.map((a) => <p key={a.que + a.texto} className="bd-aviso-ambar"><AlertTriangle size={12} aria-hidden /> {a.texto}</p>)}
          <p className="fc-tenue">En Bitrix24 siguen las dos fichas. Se puede deshacer desde «Hechas».</p>
          <div className="bd-botones">
            <button className="eq-boton eq-boton-accion" disabled={ocupado} onClick={() => void confirmarUnion()}><GitMerge size={13} aria-hidden /> {ocupado ? 'Uniendo…' : 'Sí, unirlas'}</button>
            <button className="eq-boton" disabled={ocupado} onClick={() => setVista(null)}>Cancelar</button>
          </div>
        </div>
      )}
      {vista && !('queda' in vista) && <p className="eq-error" role="alert">No se pueden unir: {vista.porque}</p>}

      {relacionar && (
        <div className="bd-vista" role="region" aria-label="Relacionar">
          <div className="rl-fila">
            <label className="rl-campo">Una es la
              <select className="fc-esc-campo" value={relacionar.papel} onChange={(e) => setRelacionar({ ...relacionar, papel: e.target.value as Papel })} aria-label="Qué es">
                {PAPELES.map((p) => <option key={p.id} value={p.id}>{p.etiqueta}</option>)}
              </select>
            </label>
            {llevaPorcentaje(relacionar.papel) && (
              <label className="rl-campo rl-pct">%<input className="fc-esc-campo" inputMode="decimal" value={relacionar.pct} onChange={(e) => setRelacionar({ ...relacionar, pct: e.target.value })} aria-label="Porcentaje" /></label>
            )}
          </div>
          <p className="fc-tenue">Si una es una sociedad, la relación se apunta en ella (la persona es su administradora, socia o titular).</p>
          <div className="bd-botones">
            <button className="eq-boton eq-boton-accion" disabled={!!ocupada} onClick={() => void hacer(`d:${d.id}`, () => relacionarDuplicado(cuenta, d.id, relacionar.papel,
              llevaPorcentaje(relacionar.papel) && relacionar.pct.trim() ? Number(relacionar.pct.replace(',', '.')) : null),
              `Relacionadas: ${d.a.nombre} y ${d.b.nombre} (${PAPELES.find((p) => p.id === relacionar.papel)!.etiqueta.toLowerCase()}). Se ve en las dos fichas.`, 'No se han relacionado',
              () => reabrirDuplicado(cuenta, d.id))}><Link2 size={13} aria-hidden /> Guardar la relación</button>
            <button className="eq-boton" onClick={() => setRelacionar(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {!vista && !relacionar && (
        <div className="bd-botones">
          {d.clase !== 'relacion' && (
            <button className="eq-boton eq-boton-accion" disabled={ocupado || sinFicha || !!ocupada} onClick={() => void ver()} title={sinFicha ? 'Una de las dos no tiene ficha de cliente: dala de alta antes' : undefined}>
              <GitMerge size={13} aria-hidden /> {mirando ? 'Mirando…' : 'Son el mismo: unir'}
            </button>
          )}
          <button className={d.clase === 'relacion' ? 'eq-boton eq-boton-accion' : 'eq-boton'} disabled={sinFicha || !!ocupada} onClick={() => setRelacionar({ papel: papelPorDefecto(d.papel), pct: '' })}>
            <Link2 size={13} aria-hidden /> Relacionar
          </button>
          <button className="eq-boton" disabled={!!ocupada} onClick={() => void hacer(`d:${d.id}`, () => descartarDuplicado(cuenta, d.id),
            `Descartada: ${d.a.nombre} y ${d.b.nombre} no son el mismo. No volverá a salir.`, 'No se ha descartado', () => reabrirDuplicado(cuenta, d.id))}>
            <X size={13} aria-hidden /> {d.clase === 'relacion' ? 'No tienen relación' : 'No son el mismo'}
          </button>
        </div>
      )}
    </li>
  )
}

function TarjetaRelacionBitrix({ r, ocupada, confirmar, descartar }: { r: PropuestaRelacion; ocupada: string | null; confirmar: () => void; descartar: () => void }) {
  return (
    <li className="crm-tarjeta bd-tarjeta">
      <div className="bd-motivo"><Users size={14} aria-hidden /><span>{ORIGEN[r.origen]}{r.detalle ? ` (${r.detalle.replace(/^Bitrix24: /, '')})` : ''}</span></div>
      <div className="bd-par">
        <div className="bd-lado">
          <div className="bd-nombre">{r.conParty ? <Link className="cl-enlace" to={rutaFichaCliente(r.conParty)}>{r.conNombre}</Link> : <b>{r.conNombre}</b>}</div>
          <div className="bd-datos"><span>{r.conParty ? (r.conNif ? `NIF ${r.conNif}` : 'Ficha de cliente') : 'Sin ficha en Sumied'}</span></div>
        </div>
        <span className="bd-y bd-papel">{papelEnPalabras(r.papel, r.porcentaje, false)} de</span>
        <div className="bd-lado">
          <div className="bd-nombre"><Link className="cl-enlace" to={rutaFichaCliente(r.party)}>{r.nombre}</Link></div>
          <div className="bd-datos"><span>{r.nif ? `NIF ${r.nif}` : 'Sin NIF'}</span></div>
        </div>
      </div>
      <div className="bd-botones">
        <button className="eq-boton eq-boton-accion" disabled={!!ocupada} onClick={confirmar}><Check size={13} aria-hidden /> Es correcto</button>
        <button className="eq-boton" disabled={!!ocupada} onClick={descartar}><X size={13} aria-hidden /> No</button>
      </div>
    </li>
  )
}
