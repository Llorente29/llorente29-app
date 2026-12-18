// src/modules/conta/crm/cobros/CobrosPage.tsx
//
// C7a · El tablero del embudo «Cobros» (maqueta aprobada por Julio el 17/12): una tarjeta por nota de cargo, que mueve la
// base con lo que ya pasa en Cobros (nota, cargo, cobrado, devuelto, vuelto a pasar, avisos, suspensión). Aquí no se
// mueve nada a mano: la nota se cambia en Revisar el cobro. Arriba, el ajuste de la empresa (solo administradores):
// encendido y a quién van las tareas de los devueltos. Es el tablero pequeño hasta la pantalla de embudos del CRM
// (módulo 4); no sale en el menú del CRM: se llega desde Revisar el cobro.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Euro, RotateCcw, Settings } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useEquipo } from '@/modules/conta/crm/equipo/useEquipo'
import { Cabecera, Chip, MarcoCrm, Total, Vacio } from '@/modules/conta/crm/piel/Piel'
import { rutaCobroGestoria, rutaConta } from '@/config/navegacion'
import { guardarAjuste, leerAjuste, leerEmbudoCobros, leerTareas, leerTarjetas, type AjusteCobros } from './api'
import { cifras, clienteDe, columnas, diaMes, euros, mesesDe, nombreMes, RECOBRO } from './modelo'
import AjusteCobranza from '@/modules/conta/crm/cobranza/AjusteCobranza'
import './cobros.css'

function Ajuste({ empresa, a, alGuardar }: { empresa: string; a: AjusteCobros; alGuardar: (t: string) => void }) {
  const { accountId } = useCuentaConta()
  const { equipo } = useEquipo(accountId)
  const [abierto, setAbierto] = useState(false)
  const [enc, setEnc] = useState(a.encendido)
  const [para, setPara] = useState(a.tarea_para ?? '')
  const [dias, setDias] = useState(a.tarea_dias)
  const [error, setError] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const conAcceso = equipo.filter((p) => p.user_id && p.con_acceso)
  if (!a.puede_cambiar && !abierto) {
    return <p className="cob-ajuste-linea">{a.encendido ? `Encendido · las tareas de los devueltos van a ${a.tarea_para_nombre ?? 'nadie en concreto (sin asignar)'}` : 'Apagado para esta empresa. Lo enciende un administrador.'}</p>
  }
  if (!abierto) {
    return (
      <p className="cob-ajuste-linea">
        {a.encendido ? <>Encendido · tareas de los devueltos para <b>{a.tarea_para_nombre ?? 'sin asignar'}</b>, en {a.tarea_dias} días hábiles</> : 'Apagado para esta empresa.'}
        {' '}<button type="button" className="cob-boton" onClick={() => setAbierto(true)}><Settings size={13} aria-hidden /> Cambiar</button>
      </p>
    )
  }
  const guardar = async () => {
    setGuardando(true); setError(null)
    try {
      const r = await guardarAjuste(empresa, { encendido: enc, tarea_para: para || null, tarea_dias: dias })
      setAbierto(false)
      alGuardar(r.encendido
        ? `Guardado. Embudo de Cobros encendido${r.traidas ? `: ${r.traidas} notas traídas` : ''}; las tareas de los devueltos van a ${r.tarea_para_nombre ?? 'sin asignar'}.`
        : 'Guardado. Embudo de Cobros apagado para esta empresa: las tarjetas se quedan como están y ya no se mueven.')
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setGuardando(false) }
  }
  return (
    <fieldset className="cob-ajuste">
      <legend>Embudo de Cobros de esta empresa</legend>
      <label><input type="checkbox" checked={enc} onChange={(e) => setEnc(e.target.checked)} /> Encendido (las notas de cargo entran y se mueven solas)</label>
      <label>La tarea de un cargo devuelto va a{' '}
        <select value={para} onChange={(e) => setPara(e.target.value)}>
          <option value="">Nadie en concreto (sin asignar)</option>
          {conAcceso.map((p) => <option key={p.user_id!} value={p.user_id!}>{p.nombre ?? p.correo ?? p.user_id}</option>)}
        </select>
      </label>
      <label>Vence en <input type="number" min={0} max={30} value={dias} onChange={(e) => setDias(Number(e.target.value))} /> días hábiles</label>
      {error && <p role="alert" className="cob-error">{error}</p>}
      <div className="cob-ajuste-botones">
        <button type="button" className="cob-boton cob-principal" disabled={guardando} onClick={guardar}>{guardando ? 'Guardando…' : 'Guardar'}</button>
        <button type="button" className="cob-boton" onClick={() => setAbierto(false)}>Cancelar</button>
      </div>
    </fieldset>
  )
}

export default function CobrosPage() {
  const { accountId: cuenta } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params, setParams] = useSearchParams()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa ?? empresas[0] ?? null
  const qc = useQueryClient()
  const [hecho, setHecho] = useState<string | null>(null)
  const k = ['crm', cuenta, 'cobros', empresa?.id]
  const qAjuste = useQuery({ queryKey: [...k, 'ajuste'], queryFn: () => leerAjuste(empresa!.id), enabled: !!empresa })
  const qEmbudo = useQuery({ queryKey: ['crm', cuenta, 'cobros', 'embudo'], queryFn: () => leerEmbudoCobros(cuenta!), enabled: !!cuenta })
  const embudoId = qEmbudo.data?.embudoId ?? null
  const qTarjetas = useQuery({ queryKey: [...k, 'tarjetas', embudoId], queryFn: () => leerTarjetas(cuenta!, embudoId!, empresa!.id), enabled: !!cuenta && !!embudoId && !!empresa, refetchInterval: 60_000 })
  const tarjetas = useMemo(() => qTarjetas.data ?? [], [qTarjetas.data])
  const meses = useMemo(() => mesesDe(tarjetas), [tarjetas])
  const mes = params.get('mes') && meses.includes(params.get('mes')!) ? params.get('mes')! : meses[0] ?? null
  const delMes = useMemo(() => tarjetas.filter((t) => t.datos.mes === mes), [tarjetas, mes])
  const qTareas = useQuery({ queryKey: [...k, 'tareas', delMes.map((t) => t.id).join()], queryFn: () => leerTareas(cuenta!, delMes.map((t) => t.id)), enabled: !!cuenta && delMes.length > 0 })
  const { persona } = useEquipo(cuenta)
  const pasos = useMemo(() => qEmbudo.data?.pasos ?? [], [qEmbudo.data])
  const cols = useMemo(() => columnas(pasos, delMes, qTareas.data ?? [], new Date()), [pasos, delMes, qTareas.data])
  const c = cifras(pasos, delMes)
  const cambiar = (clave: string, valor: string) => { const p = new URLSearchParams(params); p.set(clave, valor); setParams(p, { replace: true }) }
  const recargar = async (t: string) => { setHecho(t); await qc.invalidateQueries({ queryKey: ['crm', cuenta, 'cobros'] }) }
  const visibles = cols.filter((col) => col.paso.cierre !== 'perdido' || col.tarjetas.length > 0)

  return (
    <MarcoCrm actual="cobros">
      <Cabecera
        titulo={<>Cobros{mes ? <> · notas de {nombreMes(mes)}</> : null}</>}
        sub="Una tarjeta por nota de cargo. Se mueve sola con lo que pasa en Cobros; la nota se cambia en Revisar el cobro."
        derecha={<>
          {empresas.length > 1 && (
            <label className="cob-elige">Empresa{' '}
              <select value={empresa?.id ?? ''} onChange={(e) => cambiar('empresa', e.target.value)}>
                {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
              </select>
            </label>
          )}
          {meses.length > 0 && (
            <label className="cob-elige">Mes{' '}
              <select value={mes ?? ''} onChange={(e) => cambiar('mes', e.target.value)}>
                {meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
              </select>
            </label>
          )}
          <Link className="cob-boton" to={rutaCobroGestoria(empresa?.id ?? null, mes)}>Revisar el cobro</Link>
        </>}
      />
      {hecho && <p role="status" className="cob-hecho"><CheckCircle2 size={14} aria-hidden /> {hecho}</p>}
      {qAjuste.data && empresa && <Ajuste key={`${empresa.id}:${qAjuste.dataUpdatedAt}`} empresa={empresa.id} a={qAjuste.data} alGuardar={recargar} />}
      {/* CBV3 · La cobranza de fin de mes de la cuenta (las tareas por responsable de la cobranza viva). */}
      {cuenta && <AjusteCobranza cuenta={cuenta} />}
      {(qAjuste.isError || qEmbudo.isError || qTarjetas.isError) && (
        <p role="alert" className="cob-error">{((qAjuste.error ?? qEmbudo.error ?? qTarjetas.error) as Error).message}</p>
      )}
      {qAjuste.data && !qAjuste.data.encendido && delMes.length === 0 ? (
        <Vacio icono={Euro} titulo="El embudo de Cobros está apagado para esta empresa">
          Al encenderlo entran sus notas de cargo y cada una se mueve sola: por cargar, cargada, cobrada o devuelta, avisos y suspensión.
        </Vacio>
      ) : delMes.length === 0 && !qTarjetas.isLoading ? (
        <Vacio icono={Euro} titulo="Aún no hay notas de cargo">Salen aquí en cuanto se emiten en Revisar el cobro.</Vacio>
      ) : (
        <>
          <section className="crm-totales" aria-label="Resumen del mes">
            <Total icono={Euro} color="azul" etiqueta="Notas" cifra={c.notas} sub={euros(c.totalCent)} />
            <Total icono={CheckCircle2} color="verde" etiqueta="Cobrado" cifra={euros(c.cobradoCent)} />
            <Total icono={RotateCcw} color="ambar" etiqueta="Pendiente" cifra={euros(c.pendienteCent)} />
            <Total icono={AlertTriangle} color="rosa" etiqueta="En recobro" cifra={c.devueltas} sub="devueltas sin cobrar" />
          </section>
          <div className="cob-tablero" role="list" aria-label="Embudo de Cobros">
            {visibles.map((col) => (
              <section key={col.paso.id} className="cob-columna" role="listitem" aria-label={`${col.paso.nombre}: ${col.tarjetas.length}`}>
                <h2 style={{ borderTopColor: col.paso.color ?? undefined }}><span>{col.paso.nombre}</span><span>{col.tarjetas.length}</span></h2>
                {col.tarjetas.map((t) => {
                  const quien = t.tarea ? persona(t.tarea.responsable_id)?.nombre ?? 'sin asignar' : null
                  return (
                    <article key={t.id} className={`cob-tarjeta${t.parada ? ' cob-parada' : ''}`} title={t.parada ? `Lleva ${t.dias} días aquí (más de ${col.paso.dias_max})` : undefined}>
                      <b>{clienteDe(t)}</b>
                      <div className="cob-linea">{t.datos.numero} · {euros(Math.round((t.importe ?? 0) * 100))}</div>
                      <div className="cob-linea">
                        {col.paso.clave === 'por_cargar' && diaMes(t.datos.cargo_el) ? `carga el ${diaMes(t.datos.cargo_el)}` : null}
                        {(RECOBRO as readonly string[]).includes(col.paso.clave) && t.datos.motivo ? t.datos.motivo : null}
                        {t.dias > 0 && !['cobrado', 'cerrado', 'anulado'].includes(col.paso.clave) ? ` · ${t.dias} ${t.dias === 1 ? 'día' : 'días'} aquí` : null}
                      </div>
                      {t.tarea && <Chip tono="ambar">Tarea: {quien}{t.tarea.vence_at ? ` · vence ${diaMes(t.tarea.vence_at.slice(0, 10))}` : ''}</Chip>}
                      {t.party_id && <Link className="cob-enlace" to={rutaConta(`crm/clientes/${t.party_id}`)}>Ficha</Link>}
                    </article>
                  )
                })}
              </section>
            ))}
          </div>
        </>
      )}
    </MarcoCrm>
  )
}
