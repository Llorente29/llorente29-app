// src/modules/conta/crm/reparto/RepartoPage.tsx
//
// CRMREP · «Responsables de Bitrix24», en /conta/crm/responsables-bitrix (ajustes del CRM; se llega desde «Copia de
// Bitrix24»). Para quien cambia los ajustes del CRM: por qué las tareas salen sin responsable, con los datos de la cuenta
// (regla 5), y tres botones que dicen lo que han hecho con cifras (regla 8): Recalcular, Aceptar todas las propuestas y
// Unir las tareas dobles. Solo LEE la copia de Bitrix24: nada se escribe en Bitrix24.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { diaYHora } from '@/lib/fechas'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import * as api from '@/modules/conta/crm/reparto/api'
import { avisoDelDiagnostico, filasDeEntidades, nombreDeTipo } from '@/modules/conta/crm/reparto/modelo'
import { ClipboardList, Copy, UserX, Users } from 'lucide-react'
import { Cabecera, MarcoCrm, Total } from '@/modules/conta/crm/piel/Piel'
<<<<<<< HEAD
import PersonasBitrix from '@/modules/conta/crm/reparto/PersonasBitrix'
=======
>>>>>>> origin/main

const TINTA = 'var(--s-tinta)'
const GRIS = 'var(--s-apoyo)'
const ACCION = 'var(--s-accion)'
const ROJO = 'var(--crm-mal-tinta)'
const VERDE = 'var(--crm-bien)'
const caja: CSSProperties = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 16 }
const th: CSSProperties = { textAlign: 'left', fontWeight: 500, color: GRIS, fontSize: 12, padding: '6px 8px', borderBottom: '1px solid var(--s-borde-decorativo)' }
const td: CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--crm-suave-2)', fontSize: 13, color: TINTA }
const tdN: CSSProperties = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }
const boton = (principal: boolean): CSSProperties => ({
  border: principal ? 0 : '1px solid var(--s-borde-decorativo)', background: principal ? ACCION : 'var(--s-superficie)', color: principal ? '#fff' : TINTA,
  borderRadius: 6, padding: '7px 12px', fontSize: 13, cursor: 'pointer',
})
const n = (x: number) => x.toLocaleString('es-ES')
const TITULO = 'Responsables de Bitrix24'

export default function RepartoPage() {
  const { accountId: cuenta } = useCuentaConta()
  const qc = useQueryClient()
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const q = useQuery({ queryKey: ['crm-reparto', cuenta], queryFn: () => api.leerDiagnostico(cuenta!), enabled: !!cuenta })
  const hecho = {
    onSuccess: (r: { frase: string }) => {
      setAviso({ ok: true, texto: r.frase })
      void qc.invalidateQueries({ queryKey: ['crm-reparto', cuenta] })
      void qc.invalidateQueries({ queryKey: ['crm'] })
    },
    onError: (e: Error) => setAviso({ ok: false, texto: e.message }),
  }
  const recalcular = useMutation({ mutationFn: () => api.recalcular(cuenta!), ...hecho })
  const aceptar = useMutation({ mutationFn: () => api.aceptarTodas(cuenta!), ...hecho })
  const unir = useMutation({ mutationFn: () => api.unirHilos(cuenta!), ...hecho })
  const ocupado = recalcular.isPending || aceptar.isPending || unir.isPending

  if (q.isLoading) return <MarcoCrm actual="responsablesBitrix"><Cabecera titulo={TITULO} sub="Cargando…" /></MarcoCrm>
  if (q.isError) return <MarcoCrm actual="responsablesBitrix"><Cabecera titulo={TITULO} /><p role="alert" className="crm-cuerpo" style={{ color: ROJO }}>{(q.error as Error).message}</p></MarcoCrm>
  const d = q.data!
  const t = d.tareas_sin_responsable

  return (
    <MarcoCrm actual="responsablesBitrix">
      <Cabecera titulo={TITULO}
        sub={<>Quién lleva cada ficha en Bitrix24 y si esa persona tiene usuario en Sumied. Una tarea solo puede ir a un usuario de Sumied. Solo se lee la copia de Bitrix24: aquí no se cambia nada allí.</>} />
      <div className="crm-cuerpo" style={{ maxWidth: 1100, color: TINTA }} data-prueba="reparto">
        <div className="crm-totales">
          <Total icono={Users} color="azul" etiqueta="Responsables en Bitrix24" cifra={d.responsables?.total ?? 0}
            sub={`${n(d.responsables?.casan ?? 0)} con usuario en Sumied`} />
          <Total icono={UserX} color={d.sin_casar.length ? 'ambar' : 'verde'} etiqueta="Sin usuario en Sumied" cifra={d.sin_casar.length}
            sub={`${n(d.usuarios_sumied)} usuarios en Sumied`} />
          <Total icono={ClipboardList} color={t.total ? 'rosa' : 'verde'} etiqueta="Tareas abiertas sin responsable" cifra={t.total}
            sub={`${n(t.automaticas)} automáticas · ${n(t.contestar)} «Contestar a…» · ${n(t.otras)} otras`} />
          <Total icono={Copy} color={d.tareas_dobles ? 'ambar' : 'verde'} etiqueta="Tareas dobles del mismo hilo" cifra={d.tareas_dobles} />
        </div>

        <section style={caja}>
          <strong style={{ fontSize: 14 }} data-prueba="reparto-causa">{avisoDelDiagnostico(d)}</strong>
          <p style={{ fontSize: 12, color: GRIS, margin: '6px 0 0' }}>
            Copia de Bitrix24 {d.copia?.encendida ? 'encendida' : 'apagada'}
            {d.copia?.ultima_pasada_at ? ` · última pasada el ${diaYHora(d.copia.ultima_pasada_at)}` : ''}
            {d.copia?.ultimo_error ? ` · último error: ${d.copia.ultimo_error}` : ''} · <Link to={rutaConta('crm/copia-bitrix')} style={{ color: ACCION }}>Ver la copia</Link>
          </p>
        </section>

        <section style={{ ...caja, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button type="button" style={boton(false)} disabled={ocupado} onClick={() => recalcular.mutate()} data-prueba="reparto-recalcular">
            Recalcular
          </button>
          <button type="button" style={boton(true)} disabled={ocupado || d.propuestas.con_usuario === 0} onClick={() => aceptar.mutate()} data-prueba="reparto-aceptar">
            Aceptar todas las propuestas ({n(d.propuestas.con_usuario)})
          </button>
          <button type="button" style={boton(false)} disabled={ocupado || d.tareas_dobles === 0} onClick={() => unir.mutate()} data-prueba="reparto-unir">
            Unir las tareas dobles ({n(d.tareas_dobles)})
          </button>
          <span style={{ fontSize: 12, color: GRIS, flexBasis: '100%' }}>
            Recalcular empareja otra vez los usuarios de Bitrix24 (la unión hecha en Equipo y, si no, el correo) y rehace las propuestas.
            Aceptar solo toma las {n(d.propuestas.con_usuario)} propuestas con usuario en Sumied (nunca cambia a quien ya lleva un cliente) y asigna sus tareas abiertas sin responsable.
            {d.propuestas.sin_usuario > 0 && ` Hay ${n(d.propuestas.sin_usuario)} propuestas más esperando a que su persona tenga usuario.`}
          </span>
        </section>
        {aviso && <p role={aviso.ok ? 'status' : 'alert'} data-prueba="reparto-aviso" style={{ margin: 0, fontSize: 13, color: aviso.ok ? VERDE : ROJO }}>{aviso.texto}</p>}

        <section style={caja}>
          <h2 style={{ fontSize: 15, margin: '0 0 8px' }}>Por tipo de ficha</h2>
          {d.entidades.length === 0 ? <p style={{ fontSize: 13, color: GRIS, margin: 0 }}>No hay nada copiado de Bitrix24.</p> : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>Tipo</th><th style={{ ...th, textAlign: 'right' }}>Fichas</th><th style={{ ...th, textAlign: 'right' }}>Con responsable</th>
                <th style={{ ...th, textAlign: 'right' }}>Responsables con usuario</th><th style={{ ...th, textAlign: 'right' }}>Fichas sin usuario</th></tr></thead>
              <tbody>{filasDeEntidades(d).map((f) => (
                <tr key={f.tipo}>
                  <td style={td}>{f.nombre}</td><td style={tdN}>{n(f.fichas)}</td><td style={tdN}>{n(f.conResponsable)}</td>
                  <td style={tdN}>{f.casanTexto}</td><td style={{ ...tdN, color: f.sinCasar ? ROJO : TINTA }}>{n(f.sinCasar)}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>

        <section style={caja}>
          <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Responsables de Bitrix24 sin usuario en Sumied ({n(d.sin_casar.length)})</h2>
          <p style={{ fontSize: 12, color: GRIS, margin: '0 0 8px' }}>
<<<<<<< HEAD
            Mientras no tengan usuario, sus fichas, sus propuestas y sus tareas se quedan sin nadie. Se crean e invitan, o se unen a un usuario que ya existe, más abajo; también en <Link to={rutaConta('crm/equipo')} style={{ color: ACCION }}>Equipo</Link> y después «Recalcular».
=======
            Mientras no tengan usuario, sus fichas, sus propuestas y sus tareas se quedan sin nadie. Se unen en <Link to={rutaConta('crm/equipo')} style={{ color: ACCION }}>Equipo</Link> y después se pulsa «Recalcular».
>>>>>>> origin/main
          </p>
          {d.sin_casar.length === 0 ? <p style={{ fontSize: 13, margin: 0 }}>Ninguno.</p> : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }} data-prueba="reparto-sin-casar">
              <thead><tr><th style={th}>Nombre en Bitrix24</th><th style={th}>Correo en Bitrix24</th><th style={th}>En Bitrix24</th>
                <th style={{ ...th, textAlign: 'right' }}>Fichas</th><th style={th}>De qué</th></tr></thead>
              <tbody>{d.sin_casar.map((u) => (
                <tr key={u.bitrix_id}>
                  <td style={td}>{u.nombre ?? `Usuario ${u.bitrix_id}`}</td><td style={td}>{u.correo ?? 'sin correo'}</td>
                  <td style={td}>{u.activo === false ? 'inactivo' : 'activo'}{u.persona ? ' · está en Equipo sin usuario' : ''}</td>
                  <td style={tdN}>{n(u.fichas)}</td>
                  <td style={td}>{Object.entries(u.por_tipo ?? {}).map(([k, v]) => `${n(v)} ${nombreDeTipo(d, k).toLowerCase()}`).join(' · ')}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
<<<<<<< HEAD

        <PersonasBitrix cuenta={cuenta!} alCambiar={setAviso} />
=======
>>>>>>> origin/main
      </div>
    </MarcoCrm>
  )
}
