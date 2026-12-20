// src/modules/conta/gestoria/cuotas/AprobarCuotas.tsx
//
// CUO2 · El bloque «Aprobar el cobro de {mes}» de «Lo que se cobrará en el mes»: botón con confirmación («N clientes, M cuotas · total €»), el
// estado de lo aprobado, los cambios tras aprobar y «Personas que aprueban cuotas» (solo un administrador las cambia). Solo pinta: lo calcula
// conta-cobro (la misma vara que la nota) y lo comprueba la base.
import { useState } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/tarifa/precio'
import type { Aprobadores, VistaAprobacion } from './datos'

const cuando = (iso: string) => new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function BloqueAprobar({ vista, mesTexto, alAprobar }: { vista: VistaAprobacion; mesTexto: string; alAprobar: (n: number, totalCent: number) => Promise<string> }) {
  const [confirmar, setConfirmar] = useState(false)
  const [trabajando, setTrabajando] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const a = vista.aprobacion
  const p = vista.para ?? { n: 0, n_cuotas: 0, total_cent: 0, problemas: [], fuera: [], pausada: false, clientes: [] }
  const lanzar = async () => {
    setTrabajando(true)
    try { setAviso({ tono: 'bien', texto: await alAprobar(p.n, p.total_cent) }) } catch (e) { setAviso({ tono: 'mal', texto: `No se ha aprobado nada: ${e instanceof Error ? e.message : String(e)}` }) }
    setTrabajando(false); setConfirmar(false)
  }
  const aprobable = !!vista.para && p.problemas.length === 0 && p.n > 0
  const puede = vista.soy_aprobador && aprobable
  const porque = !vista.hay_aprobadores ? 'Nadie tiene todavía el permiso «Aprobar cuotas»: un administrador lo da abajo.'
    : !vista.soy_aprobador ? `Solo aprueban cuotas: ${vista.aprobadores.join(', ')}.`
    : !vista.para ? `No se ha podido calcular lo que se aprueba: ${vista.paraError ?? 'sin respuesta'}.`
    : p.n === 0 ? `No hay nada que cobrar en ${mesTexto}.`
    : !aprobable ? `${p.problemas.length} cliente${p.problemas.length === 1 ? '' : 's'} no cuadra${p.problemas.length === 1 ? '' : 'n'} con GoCardless: se arreglan antes de aprobar.` : null
  return (
    <section className="g4-bloque" aria-label="Aprobar el cobro" data-prueba="cuotas-aprobar">
      <h2 className="g4-subtitulo">Aprobar el cobro de {mesTexto}</h2>
      <p className="g5-apoyo">Se aprueba lo que dirá cada nota de cargo: el importe y los conceptos de cada cliente, calculados igual que la nota y, hasta la pausa, iguales al céntimo a GoCardless.</p>
      {a ? (
        <p className="g5-frase" data-tono={vista.frenan ? 'mal' : 'bien'} role="status">
          {`Aprobado: ${a.n} clientes, ${a.n_cuotas} cuotas · ${euros(a.total_cent)}, por ${a.por ?? '—'} el ${cuando(a.aprobada_at)}.`}
          {vista.frenan ? ` ${vista.frenan} cliente${vista.frenan === 1 ? '' : 's'} ya no coincide${vista.frenan === 1 ? '' : 'n'} con lo aprobado: su nota no se numera, no se avisa ni se carga hasta volver a aprobar.` : ''}
          {' '}Solo lo cambian: {vista.aprobadores.join(', ') || '—'}.
        </p>
      ) : <p className="g5-apoyo">Sin aprobar. {vista.hay_aprobadores ? 'Hasta que se apruebe, las notas de cargo de este mes no se numeran, no se avisan ni se cargan.' : 'El candado no rige hasta que alguien tenga el permiso.'}</p>}
      {aviso && <p className="g5-frase" data-tono={aviso.tono} role="status">{aviso.texto}</p>}
      {p.problemas.length > 0 && (
        <ul className="g5-apoyo" aria-label="Lo que impide aprobar">
          {p.problemas.slice(0, 8).map((x, i) => <li key={i}>{x.cliente ?? '—'}{x.concepto ? ` (${x.concepto})` : ''}: {x.motivo}</li>)}
          {p.problemas.length > 8 && <li>…y {p.problemas.length - 8} más.</li>}
        </ul>
      )}
      {p.fuera.length > 0 && (
        <ul className="g5-apoyo" aria-label="Lo que queda fuera">
          {p.fuera.slice(0, 8).map((x, i) => <li key={i}>Queda fuera: {x.cliente ?? '—'}: {x.motivo}. No se cobra hasta arreglarla y volver a aprobar.</li>)}
          {p.fuera.length > 8 && <li>…y {p.fuera.length - 8} más.</li>}
        </ul>
      )}
      {vista.para?.pausada && <p className="g5-apoyo">Sumied ya pausó las suscripciones de esta empresa en GoCardless: desde la pausa manda lo aprobado y no se compara con GoCardless.</p>}
      {vista.cambios.length > 0 && (
        <details className="g5-apoyo" data-prueba="cuotas-cambios">
          <summary>{vista.cambios.length} cambio{vista.cambios.length === 1 ? '' : 's'} después de aprobar</summary>
          <ul>{vista.cambios.slice(0, 30).map((c, i) => <li key={i}>{cuando(c.cuando)} · {c.quien ?? 'Sumied'} · {c.cliente ?? 'todos los clientes'} · {TABLA[c.tabla] ?? c.tabla}{c.motivo ? ` · ${c.motivo}` : ''}</li>)}</ul>
        </details>
      )}
      <div className="g4-cabecera-acciones">
        <button type="button" className="g4-boton" data-tipo="primario" disabled={!puede || trabajando} onClick={() => setConfirmar(true)} title={porque ?? undefined}>
          {a ? `Volver a aprobar el cobro de ${mesTexto}` : `Aprobar el cobro de ${mesTexto}`}
        </button>
        {porque && <span className="g5-apoyo">{porque}</span>}
      </div>
      {confirmar && (
        <div className="g5-frase" data-tono="aviso" role="alertdialog" aria-label="Confirmar la aprobación del cobro">
          <p>Vas a aprobar el cobro de {mesTexto}: {p.n} clientes, {p.n_cuotas} cuotas · {euros(p.total_cent)} en total. Desde ese momento solo {vista.aprobadores.join(', ')} podrán cambiar sus importes y conceptos, y cada cambio quedará apuntado.</p>
          <div className="g4-cabecera-acciones">
            <button type="button" className="g4-boton" data-tipo="primario" disabled={trabajando} onClick={lanzar}>{trabajando ? 'Aprobando…' : `Sí, aprobar ${p.n} clientes · ${euros(p.total_cent)}`}</button>
            <button type="button" className="g4-boton" disabled={trabajando} onClick={() => setConfirmar(false)}>No, todavía no</button>
          </div>
        </div>
      )}
    </section>
  )
}

const TABLA: Record<string, string> = {
  conta_linea: 'cuota', conta_tarifa: 'tarifa', conta_precio: 'precio', conta_precio_tramo: 'tramo de precio', conta_servicio: 'servicio', conta_servicio_nivel: 'nivel',
  conta_paquete: 'paquete', conta_paquete_linea: 'paquete', conta_cliente_paquete: 'paquete del cliente', conta_gestoria_ajustes: 'IVA de la empresa', customer_fiscal: 'retención del cliente',
}

export function PersonasQueAprueban({ datos, alPoner, alQuitar }: { datos: Aprobadores; alPoner: (usuario: string) => Promise<string>; alQuitar: (usuario: string) => Promise<string> }) {
  const [aviso, setAviso] = useState<{ tono: 'bien' | 'mal'; texto: string } | null>(null)
  const [elegida, setElegida] = useState('')
  const [trabajando, setTrabajando] = useState(false)
  const hacer = async (f: () => Promise<string>) => {
    setTrabajando(true)
    try { setAviso({ tono: 'bien', texto: await f() }); setElegida('') } catch (e) { setAviso({ tono: 'mal', texto: e instanceof Error ? e.message : String(e) }) }
    setTrabajando(false)
  }
  return (
    <section className="g4-bloque" aria-label="Personas que aprueban cuotas" data-prueba="cuotas-aprobadores">
      <h2 className="g4-subtitulo">Personas que aprueban cuotas</h2>
      <p className="g5-apoyo">Solo ellas aprueban las cuotas del mes y cambian una cuota ya aprobada. Sin ninguna, el candado no rige.</p>
      {aviso && <p className="g5-frase" data-tono={aviso.tono} role="status">{aviso.texto}</p>}
      <ul>
        {datos.aprobadores.map((p) => (
          <li key={p.user_id}>{p.nombre} <span className="g5-apoyo">desde {cuando(p.desde)}{p.por ? ` · la puso ${p.por}` : ''}</span>
            {datos.soy_admin && <> <button type="button" className="g4-boton" disabled={trabajando} onClick={() => hacer(() => alQuitar(p.user_id))}>Quitar</button></>}
          </li>
        ))}
        {!datos.aprobadores.length && <li className="g5-apoyo">Nadie todavía.</li>}
      </ul>
      {datos.soy_admin ? (
        <div className="g4-cabecera-acciones">
          <select className="g4-campo" aria-label="Persona que podrá aprobar" value={elegida} onChange={(e) => setElegida(e.target.value)}>
            <option value="">Elige una persona…</option>
            {datos.candidatos.map((c) => <option key={c.user_id} value={c.user_id}>{c.nombre}</option>)}
          </select>
          <button type="button" className="g4-boton" disabled={!elegida || trabajando} onClick={() => hacer(() => alPoner(elegida))}>Dar el permiso «Aprobar cuotas»</button>
        </div>
      ) : <p className="g5-apoyo">Solo un administrador de la cuenta cambia quién aprueba.</p>}
    </section>
  )
}
