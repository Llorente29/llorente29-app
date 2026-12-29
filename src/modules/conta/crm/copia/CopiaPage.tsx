// src/modules/conta/crm/copia/CopiaPage.tsx
//
// CRM05 · «Estado de la copia» de Bitrix24, en /conta/crm/copia-bitrix (encargo 4, paso 1; sin menú, como informes).
// Para el administrador del CRM (al principio, solo Julio): si va al día, cuánto hay de cada tipo en Bitrix24 y en
// Sumied, los usuarios de Bitrix sin usuario en Sumied y lo pendiente de revisar. Encender, apagar y «Ponerse al día
// ahora» dicen lo que han hecho (regla 8). Encender solo LEE Bitrix24: no escribe nada allí.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { rutaConta } from '@/config/navegacion'
import { diaYHora } from '@/lib/fechas'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import * as api from '@/modules/conta/crm/copia/api'
import { avisosDe, borradoYComentarios, semaforo } from '@/modules/conta/crm/copia/modelo'
import { Database, Hourglass, Kanban, Users } from 'lucide-react'
import ClaveTareas from '@/modules/conta/crm/copia/ClaveTareas'
import MisDirectos from '@/modules/conta/crm/copia/MisDirectos'
import QuienLleva from '@/modules/conta/crm/copia/QuienLleva'
import { Cabecera, MarcoCrm, Total } from '@/modules/conta/crm/piel/Piel'

const TINTA = 'var(--s-tinta)'
const GRIS = 'var(--s-apoyo)'
const ACCION = 'var(--s-accion)'
const COLOR = { verde: 'var(--crm-bien)', ambar: 'var(--crm-aviso-tinta)', rojo: 'var(--crm-mal-tinta)', gris: GRIS }
const caja: CSSProperties = { border: '1px solid var(--s-borde-decorativo)', borderRadius: 10, background: 'var(--s-superficie)', padding: 16 }
const th: CSSProperties = { textAlign: 'left', fontWeight: 500, color: GRIS, fontSize: 12, padding: '6px 8px', borderBottom: '1px solid var(--s-borde-decorativo)' }
const td: CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--crm-suave-2)', fontSize: 13, color: TINTA }
const tdN: CSSProperties = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }
const boton = (principal: boolean): CSSProperties => ({
  border: principal ? 0 : '1px solid var(--s-borde-decorativo)', background: principal ? ACCION : 'var(--s-superficie)', color: principal ? '#fff' : TINTA,
  borderRadius: 6, padding: '7px 12px', fontSize: 13, cursor: 'pointer',
})
const n = (x: number) => x.toLocaleString('es-ES')

export default function CopiaPage() {
  const { accountId: cuenta } = useCuentaConta()
  const qc = useQueryClient()
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const q = useQuery({ queryKey: ['crm-copia-bitrix', cuenta], queryFn: () => api.leerEstado(cuenta!), enabled: !!cuenta, refetchInterval: 30_000 })
  const hecho = { onSuccess: (r: { frase: string }) => { setAviso({ ok: true, texto: r.frase }); qc.invalidateQueries({ queryKey: ['crm-copia-bitrix', cuenta] }) },
    onError: (e: Error) => setAviso({ ok: false, texto: e.message }) }
  const encender = useMutation({ mutationFn: (on: boolean) => api.encender(cuenta!, on), ...hecho })
  const ahora = useMutation({ mutationFn: () => api.ponerseAlDia(cuenta!), ...hecho })

  if (q.isLoading) return <MarcoCrm actual="copiaBitrix"><Cabecera titulo="Copia de Bitrix24" sub="Cargando…" /></MarcoCrm>
  if (q.isError) return <MarcoCrm actual="copiaBitrix"><Cabecera titulo="Copia de Bitrix24" /><p role="alert" className="crm-cuerpo" style={{ color: COLOR.rojo }}>{(q.error as Error).message}</p></MarcoCrm>
  const e = q.data!
  const s = semaforo(e)
  const repaso = borradoYComentarios(e)
  const encendida = !!e.copia?.encendida

  return (
    <MarcoCrm actual="copiaBitrix">
    <Cabecera titulo="Copia de Bitrix24"
      sub={<>Todo lo de {e.portal ?? 'Bitrix24'}, copiado en Nexo y al día cada 5 minutos. Solo se lee Bitrix24; lo copiado no se cambia aquí: cada ficha tiene «Abrir en Bitrix».</>} />
    <div className="crm-cuerpo" style={{ color: TINTA }}>
      <div className="crm-totales">
        <Total icono={Database} color="azul" etiqueta="Fichas en Sumied" cifra={e.tipos.reduce((a, t) => a + t.en_sumied, 0)} sub={`${n(e.tipos.length)} ${e.tipos.length === 1 ? 'tipo' : 'tipos'}`} />
        <Total icono={Hourglass} color={e.tipos.some((t) => t.por_copiar) ? 'ambar' : 'verde'} etiqueta="Por pasar" cifra={e.tipos.reduce((a, t) => a + t.por_copiar, 0)}
          sub={e.tipos.some((t) => t.por_copiar) ? 'Llegan en las próximas pasadas' : 'Todo al día'} />
        <Total icono={Kanban} color="violeta" etiqueta="Embudos" cifra={e.embudos} />
        <Total icono={Users} color="rosa" etiqueta="Usuarios de Bitrix" cifra={e.usuarios} sub={`${n(e.sin_usuario.length)} sin usuario en Sumied`} />
      </div>

      <section style={{ ...caja, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <span aria-hidden style={{ width: 10, height: 10, borderRadius: 5, background: COLOR[s.color] }} />
        <strong style={{ fontSize: 14, color: COLOR[s.color], flex: 1 }} data-testid="copia-semaforo">{s.frase}</strong>
        {e.conectada && (
          <>
            {encendida && <button type="button" style={boton(false)} disabled={ahora.isPending} onClick={() => ahora.mutate()}>Ponerse al día ahora</button>}
            <button type="button" style={boton(!encendida)} disabled={encender.isPending} onClick={() => encender.mutate(!encendida)}>
              {encendida ? 'Apagar la copia' : 'Encender la copia'}
            </button>
          </>
        )}
      </section>
      {avisosDe(e).length > 0 && (
        <section style={{ ...caja, borderColor: 'var(--crm-t-ambar-aro)', background: 'var(--crm-aviso)' }} data-testid="copia-sin-permiso">
          <h2 style={{ fontSize: 14, margin: '0 0 6px', color: COLOR.ambar }}>Lo que Bitrix24 no deja leer con la clave de la conexión</h2>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{avisosDe(e).map((a, i) => <li key={i}>{a}</li>)}</ul>
          <p style={{ fontSize: 12, color: GRIS, margin: '6px 0 0' }}>Lo demás se copia igual. Al dar el permiso en Bitrix24, la siguiente pasada lo trae.</p>
        </section>
      )}
      {aviso && <p role={aviso.ok ? 'status' : 'alert'} style={{ margin: 0, fontSize: 13, color: aviso.ok ? COLOR.verde : COLOR.rojo }}>{aviso.texto}</p>}
      {e.copia?.encendida_at && (
        <p style={{ margin: 0, fontSize: 12, color: GRIS }}>
          {encendida ? 'Encendida' : 'Apagada'} por {e.copia.encendida_por_name ?? 'alguien'} el {diaYHora(e.copia.encendida_at)}
          {e.copia.carga_inicial_at ? ` · carga inicial completa el ${diaYHora(e.copia.carga_inicial_at)}` : ''}
        </p>
      )}

      {e.conectada && <ClaveTareas cuenta={cuenta!} />}
      {e.conectada && <MisDirectos cuenta={cuenta!} />}
      {e.conectada && <QuienLleva cuenta={cuenta!} />}

      <section style={caja}>
        <h2 style={{ fontSize: 15, margin: '0 0 8px' }}>Qué hay copiado</h2>
        {e.tipos.length === 0 ? <p style={{ fontSize: 13, color: GRIS, margin: 0 }}>Todavía nada: la primera pasada lo trae todo.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Tipo</th><th style={{ ...th, textAlign: 'right' }}>En Bitrix</th><th style={{ ...th, textAlign: 'right' }}>En Sumied</th>
              <th style={{ ...th, textAlign: 'right' }}>Por pasar</th><th style={{ ...th, textAlign: 'right' }}>Borradas en Bitrix</th></tr></thead>
            <tbody>
              {e.tipos.map((t) => (
                <tr key={t.tipo}>
                  <td style={td}>{t.nombre ?? t.tipo}</td><td style={tdN}>{n(t.en_bitrix)}</td><td style={tdN}>{n(t.en_sumied)}</td>
                  <td style={{ ...tdN, color: t.por_copiar ? COLOR.ambar : TINTA }}>{n(t.por_copiar)}</td><td style={tdN}>{n(t.borradas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p style={{ fontSize: 12, color: GRIS, margin: '8px 0 0' }}>{n(e.embudos)} embudos de Bitrix · {n(e.usuarios)} usuarios de Bitrix leídos</p>
        {repaso.frases.length > 0 && (
          <div style={{ fontSize: 12, color: GRIS, marginTop: 6 }} data-testid="copia-repaso">
            {repaso.frases.map((f, i) => <p key={i} style={{ margin: '2px 0' }}>{f}</p>)}
            {repaso.avisos.map((f, i) => <p key={`a${i}`} role="alert" style={{ margin: '2px 0', color: COLOR.ambar }}>{f}</p>)}
          </div>
        )}
      </section>

      <section style={caja}>
        <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Usuarios de Bitrix sin usuario en Sumied ({n(e.sin_usuario.length)})</h2>
        <p style={{ fontSize: 12, color: GRIS, margin: '0 0 8px' }}>Se emparejan por correo. No se crea ninguna cuenta: sus fichas se ven con su nombre de Bitrix.
          {' '}Sin usuario, sus tareas salen sin responsable: <Link to={rutaConta('crm/responsables-bitrix')} style={{ color: ACCION }} data-prueba="copia-a-reparto">Responsables de Bitrix24</Link>.</p>
        {e.sin_usuario.length === 0 ? <p style={{ fontSize: 13, margin: 0 }}>Todos emparejados.</p> : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Nombre</th><th style={th}>Correo en Bitrix</th><th style={{ ...th, textAlign: 'right' }}>Fichas</th></tr></thead>
            <tbody>{e.sin_usuario.map((u, i) => (
              <tr key={i}><td style={td}>{u.nombre ?? '—'}</td><td style={td}>{u.correo ?? 'sin correo'}</td><td style={tdN}>{n(u.fichas)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>

      <section style={caja}>
        <h2 style={{ fontSize: 15, margin: '0 0 4px' }}>Pendiente de revisar ({n(e.revisar.length)})</h2>
        <p style={{ fontSize: 12, color: GRIS, margin: '0 0 8px' }}>Fichas de Bitrix que casan por correo o NIF con varias de Sumied: no se unen solas.</p>
        {e.revisar.length === 0 ? <p style={{ fontSize: 13, margin: 0 }}>Nada.</p> : (
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {e.revisar.map((r) => (
              <li key={`${r.tipo}:${r.id}`}>{r.titulo || `${r.tipo} ${r.id}`} — {r.porque}
                {r.url && <> · <a href={r.url} target="_blank" rel="noreferrer" style={{ color: ACCION }}>Abrir en Bitrix</a></>}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
    </MarcoCrm>
  )
}
