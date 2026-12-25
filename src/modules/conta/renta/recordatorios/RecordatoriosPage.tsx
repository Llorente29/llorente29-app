// src/modules/conta/renta/recordatorios/RecordatoriosPage.tsx
//
// REN17 · Los recordatorios de Renta (/conta/renta/recordatorios): un correo a quien no ha mandado su documentación o no ha dicho si aprueba su renta. Nacen
// APAGADOS; los enciende un administrador del CRM, que antes ve qué dicen y a quién le llegarían. Los manda la base por el correo conectado al CRM.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import Tostada from '@/modules/conta/crm/tareas/Tostada'
import SoloQuienLlevaRenta from '@/modules/conta/renta/mesa/SoloQuienLlevaRenta'
import { useHacer } from '@/modules/conta/renta/mesa/useHacer'
import { claveRenta } from '@/modules/conta/renta/mesa/useMesa'
import { MarcoRenta } from '@/modules/conta/renta/pantalla/MarcoRenta'
import * as api from './api'
import { comoHaIdo, cuantosClientes, leerAjuste, NOMBRE_QUE, type Ajuste, type Que, type Recordatorios } from './modelo'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/renta/inicio/inicio.css'
import '@/modules/conta/renta/tarifas/tarifas.css'
import './recordatorios.css'

const dia = (iso: string) => new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', day: 'numeric', month: 'long' }).format(new Date(iso))
const ficha = (x: { declaracion_id: string; ejercicio: number }) => `${rutaConta('renta/declaraciones')}?ano=${x.ejercicio}&ficha=${x.declaracion_id}`

export default function RecordatoriosPage() {
  const { accountId: cuenta } = useCuentaConta()
  return <MarcoRenta actual="recordatorios">{cuenta ? <SoloQuienLlevaRenta key={cuenta} cuenta={cuenta}><Pantalla cuenta={cuenta} /></SoloQuienLlevaRenta> : <p className="mesa-aparte">Cargando la cuenta…</p>}</MarcoRenta>
}

function Pantalla({ cuenta }: { cuenta: string }) {
  const { hacer, ocupado, tostada, callar } = useHacer(cuenta)
  const q = useQuery({ queryKey: [...claveRenta(cuenta), 'recordatorios'], queryFn: () => api.leer(cuenta) })
  const [ahora] = useState(() => Date.now())
  const d = q.data
  return (
    <div className="rin">
      <header className="rtf-cabeza"><div><h1>Recordatorios</h1><p>Un correo a quien no ha mandado su documentación o no ha dicho si aprueba su renta, con su mismo enlace.</p></div></header>
      {q.isError && <div className="tar-aviso" data-tono="falta" role="alert">{(q.error as Error).message}</div>}
      {q.isPending && <p className="rin-nada">Cargando los recordatorios…</p>}
      {d && <>
        <Ajustes key={`${d.encendido}-${d.cambiado_at}`} cuenta={cuenta} d={d} ocupado={ocupado} hacer={hacer} />
        <section className="rin-caja rtf-caja" aria-label="A quién le falta algo">
          <h2>A quién le falta algo</h2>
          {!d.esperan.length ? <p className="tar-gris">Nadie ahora mismo. Aquí sale quien ya tiene pedida su documentación, o su renta enseñada, y un enlace que vale.</p> : <ul className="rrc-lista">
            {d.esperan.map((x) => <li key={`${x.declaracion_id}-${x.que}`}>
              <span><Link to={ficha(x)}>{x.nombre}</Link><small>{NOMBRE_QUE[x.que]} · renta de {x.ejercicio} · {x.para ?? 'sin correo en su ficha: no le llegaría'}</small></span>
              <span className="rrc-cuando">{!x.para ? '' : `${x.numero === 1 ? 'El primero' : `El ${x.numero}.º`}, ${Date.parse(x.toca_at) <= ahora ? (d.encendido ? 'en el próximo reparto' : 'ya le tocaría') : `el ${dia(x.toca_at)}`}`}</span>
              <button type="button" className="tar-boton" disabled={ocupado} aria-label={`No recordarle a ${x.nombre}`} onClick={() => void hacer(async () => {
                await api.recordar(x.declaracion_id, false)
                return { texto: `A ${x.nombre} no se le mandará ningún recordatorio.`, deshacer: async () => { await api.recordar(x.declaracion_id, true); return `A ${x.nombre} se le puede recordar otra vez.` } }
              })}>No recordarle</button>
            </li>)}</ul>}
          {d.no_recordar.length > 0 && <details><summary>No se les recuerda: {d.no_recordar.length.toLocaleString('es-ES')}</summary><ul className="rrc-lista">
            {d.no_recordar.map((x) => <li key={x.declaracion_id}><span><Link to={ficha(x)}>{x.nombre}</Link><small>Renta de {x.ejercicio}</small></span>
              <button type="button" className="tar-boton" disabled={ocupado} aria-label={`Volver a recordarle a ${x.nombre}`} onClick={() => void hacer(async () => { await api.recordar(x.declaracion_id, true); return `A ${x.nombre} se le puede recordar otra vez.` })}>Volver a recordarle</button></li>)}</ul></details>}
        </section>
        <section className="rin-caja rtf-caja" aria-label="Lo que ha salido">
          <h2>Lo que ha salido</h2>
          {!d.hechos.length ? <p className="tar-gris">Ningún recordatorio todavía.</p> : <ul className="rrc-lista">
            {d.hechos.map((x) => <li key={x.id}><span><Link to={ficha(x)}>{x.nombre}</Link><small>{NOMBRE_QUE[x.que]} · {x.para}</small></span><span className="rrc-cuando" data-mal={x.estado === 'fallido'}>{comoHaIdo(x)} · {dia(x.at)}</span></li>)}</ul>}
        </section>
      </>}
      <div className="tar tar3-encima">{tostada && <Tostada tostada={tostada} cerrar={callar} />}</div>
    </div>
  )
}

function Ajustes({ cuenta, d, ocupado, hacer }: { cuenta: string; d: Recordatorios; ocupado: boolean; hacer: ReturnType<typeof useHacer>['hacer'] }) {
  const [b, setB] = useState<Record<keyof Ajuste, string>>({ a_los_dias: String(d.a_los_dias), cada_dias: String(d.cada_dias), veces: String(d.veces) })
  const [confirmar, setConfirmar] = useState(false)
  const leido = leerAjuste(b), ajuste = 'ajuste' in leido ? leido.ajuste : null, cambiado = !ajuste || ajuste.a_los_dias !== d.a_los_dias || ajuste.cada_dias !== d.cada_dias || ajuste.veces !== d.veces
  const nQ = useQuery({ queryKey: [...claveRenta(cuenta), 'recordatorios', 'cuantos', ajuste], queryFn: () => api.cuantos(cuenta, ajuste!), enabled: !!ajuste })
  const n = nQ.data ?? null
  const poner = (k: keyof Ajuste, v: string) => { setB({ ...b, [k]: v }); setConfirmar(false) }
  const guardar = (encendido: boolean) => void hacer(async () => {
    await api.poner(cuenta, encendido, ajuste!, encendido ? n : null)
    if (encendido === d.encendido) return 'Guardados los días y las veces.'
    return encendido ? `Recordatorios encendidos.${n ? ` En el próximo reparto les llega a ${cuantosClientes(n)}.` : ' Ahora mismo no le toca a nadie.'}` : 'Recordatorios apagados. No sale ninguno más.'
  })
  const cuadro = (k: keyof Ajuste, antes: string, despues: string) => <label><span>{antes}</span><span className="rtf-euros rrc-dias"><input className="tar-input" inputMode="numeric" autoComplete="off" disabled={!d.puedo_encender} value={b[k]} onChange={(e) => poner(k, e.target.value)} /><span>{despues}</span></span></label>
  return (
    <section className="rin-caja rtf-caja" aria-label="Cómo están">
      <p className="rrc-estado" data-si={d.encendido}><b>{d.encendido ? 'Encendidos' : 'Apagados'}</b>{d.encendido ? 'Salen solos, los días laborables de 10 a 13.' : 'No sale ningún correo a ningún cliente.'}</p>
      <div className="rtf-mas">{cuadro('a_los_dias', 'El primero, después de pedírselo', 'días')}{cuadro('cada_dias', 'Los siguientes, cada', 'días')}{cuadro('veces', 'Como mucho', 'veces')}</div>
      {'error' in leido && <div className="tar-aviso" data-tono="falta" role="alert">{leido.error}</div>}
      {(['documentacion', 'visto'] as const satisfies readonly Que[]).map((k) => <details key={k}><summary>Ver el correo: {NOMBRE_QUE[k].toLowerCase()}</summary><div className="rrc-correo"><b>{d.textos[k].asunto}</b><p>{d.textos[k].texto}</p></div></details>)}
      {!d.hay_correo && <div className="tar-aviso" data-tono="duda" role="status">No hay ningún correo conectado al CRM: sin él no pueden salir.</div>}
      {!d.puedo_encender ? <p className="tar-gris">Los enciende y los cambia un administrador del CRM.</p>
        : confirmar && ajuste ? <div className="mesa-botones" role="group" aria-label="Confirmar">
          <span>{n ? `En el próximo reparto les llegará un correo a ${cuantosClientes(n)}. Después salen solos.` : 'Ahora no le toca a nadie. Después salen solos.'}</span>
          <button type="button" className="tar-boton principal" disabled={ocupado || n === null} onClick={() => guardar(true)}>Sí, encenderlos</button><button type="button" className="tar-boton" onClick={() => setConfirmar(false)}>No</button></div>
        : <footer>
          {d.encendido ? <button type="button" className="tar-boton ren-boton" disabled={ocupado || !ajuste} onClick={() => guardar(false)}>Apagarlos</button>
            : <button type="button" className="tar-boton ren-boton principal" disabled={ocupado || !ajuste || n === null || !d.hay_correo} onClick={() => setConfirmar(true)}>Encenderlos…</button>}
          {cambiado && <button type="button" className="tar-boton ren-boton" disabled={ocupado || !ajuste || (d.encendido && n === null)} onClick={() => guardar(d.encendido)}>Guardar los cambios</button>}
          {ajuste && n !== null && d.puedo_encender && <p className="tar-gris">{d.encendido ? `Les toca ya a ${cuantosClientes(n)}.` : `Si los enciendes ahora, les tocaría ya a ${cuantosClientes(n)}.`}</p>}
        </footer>}
      {nQ.isError && <p className="tar-error" role="alert">{(nQ.error as Error).message}</p>}
    </section>
  )
}
