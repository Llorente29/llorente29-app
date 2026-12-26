// src/modules/conta/crm/clientes/campos/CamposPage.tsx
//
// CRM26 · «Personalizar ficha»: los campos propios del cliente de esta cuenta (módulo 3, PR 5). Elegir el sector
// (añade sus campos, nunca quita), crear un campo (texto, número, fecha, lista…), renombrarlo, ordenarlo y ocultarlo
// (sus valores no se pierden). Es del administrador o encargado de la cuenta. En /conta/crm/clientes/campos.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowLeft, ArrowUp, Eye, EyeOff, Lock, Pencil, Plus, Upload } from 'lucide-react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { rutaConta } from '@/config/navegacion'
import { aplicarSector, guardarCampo, leerCampos, ocultarCampo, ordenarCampos } from '@/modules/conta/crm/clientes/campos/api'
import { moverCampo, nombreTipo, SECCIONES_DATOS, TIPOS, type Campo, type TipoCampo } from '@/modules/conta/crm/clientes/campos/modelo'
import { Cabecera, Chip, MarcoCrm } from '@/modules/conta/crm/piel/Piel'
import '@/modules/conta/crm/equipo/equipo.css'
import '@/modules/conta/crm/clientes/clientes.css'
import '@/modules/conta/crm/clientes/ficha/ficha.css'
import './campos.css'
import RequeridosDocumentos from '@/modules/conta/crm/clientes/campos/RequeridosDocumentos'

interface Borrador { id: string | null; nombre: string; tipo: TipoCampo; opciones: string; sensible: boolean; seccion: string }
const NUEVO: Borrador = { id: null, nombre: '', tipo: 'texto', opciones: '', sensible: false, seccion: '' }

export default function CamposClientePage() {
  const { accountId: cuenta } = useCuentaConta()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'campos'], enabled: !!cuenta, staleTime: 60_000, queryFn: () => leerCampos(cuenta!) })
  const [b, setB] = useState<Borrador | null>(null)
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const cfg = q.data
  const recargar = () => qc.invalidateQueries({ queryKey: ['crm', cuenta, 'campos'] })

  const hacer = async (fn: () => Promise<string>) => {
    setOcupado(true); setAviso(null)
    try { const t = await fn(); await recargar(); setAviso({ ok: true, texto: t }) }
    catch (e) { setAviso({ ok: false, texto: `No se ha podido: ${(e as Error).message}` }) }
    finally { setOcupado(false) }
  }
  const sector = (clave: string) => hacer(async () => {
    const n = await aplicarSector(cuenta!, clave)
    const s = cfg?.sectores.find((x) => x.clave === clave)?.nombre ?? clave
    return n === 0 ? `Sector «${s}» elegido. Ya tenías todos sus campos: no se ha añadido ninguno.` : `Sector «${s}» elegido: ${n} ${n === 1 ? 'campo añadido' : 'campos añadidos'} a la ficha de todos los clientes.`
  })
  const guardar = () => b && hacer(async () => {
    await guardarCampo(cuenta!, { id: b.id, nombre: b.nombre.trim(), tipo: b.tipo, opciones: b.opciones.split('\n').map((x) => x.trim()).filter(Boolean), sensible: b.sensible, seccion: b.seccion })
    const donde = SECCIONES_DATOS.find((x) => x.id === b.seccion)?.titulo ?? 'Otros datos'
    const t = b.id ? `Campo «${b.nombre.trim()}» guardado en «${donde}».` : `Campo «${b.nombre.trim()}» creado en «${donde}»: ya sale en la ficha de todos los clientes.`
    setB(null)
    return t
  })
  const ocultar = (c: Campo) => hacer(async () => {
    await ocultarCampo(cuenta!, c.id, !c.oculto)
    return c.oculto ? `«${c.nombre}» vuelve a salir en la ficha, con sus valores.` : `«${c.nombre}» ya no sale en la ficha. Sus valores se guardan: vuelve a enseñarlo cuando quieras.`
  })
  const mover = (c: Campo, paso: -1 | 1) => hacer(async () => {
    await ordenarCampos(cuenta!, moverCampo(cfg!.campos, c.id, paso))
    return `«${c.nombre}» movido ${paso < 0 ? 'arriba' : 'abajo'}.`
  })
  const editar = (c: Campo) => { setAviso(null); setB({ id: c.id, nombre: c.nombre, tipo: c.tipo, opciones: c.opciones.map((o) => o.nombre).join('\n'), sensible: c.sensible, seccion: c.seccion ?? '' }) }
  const lista = b && (b.tipo === 'lista' || b.tipo === 'lista_multiple')

  return (
    <MarcoCrm actual="clientes">
      <Cabecera titulo="Campos del contacto"
        sub="Los datos propios que guardas de cada cliente, además de nombre y NIF. Salen en la sección «Datos» de su ficha, cada uno en su sección y se pueden importar de un Excel."
        derecha={(
          <>
            <Link className="eq-boton" to={rutaConta('crm/clientes/importar')}><Upload size={14} aria-hidden /> Importar contactos</Link>
            <Link className="eq-boton crm-solo-menu-antes" to={rutaConta('crm/clientes')}><ArrowLeft size={14} aria-hidden /> Clientes</Link>
          </>
        )} />
      <div className="crm-cuerpo cl cp">
        {q.isError && <p className="eq-error" role="alert">{(q.error as Error).message}</p>}
        {aviso && <p className={aviso.ok ? 'cp-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
        {cfg && !cfg.administra && <p className="eq-error" role="alert">Los campos de la ficha los cambia el administrador o encargado de la cuenta. Aquí solo puedes verlos.</p>}

        {cfg && (
          <section className="crm-tarjeta cp-bloque" aria-label="Sector">
            <h2 className="cp-titulo">Tu sector</h2>
            <p className="fc-tenue">Cada sector trae los campos que suele necesitar. Elegirlo AÑADE los que te falten; nunca quita ni cambia los tuyos.</p>
            <div className="cp-sectores">
              {cfg.sectores.map((s) => (
                <button key={s.clave} type="button" className={`cp-sector${cfg.sector === s.clave ? ' cp-sector-si' : ''}`} disabled={ocupado || !cfg.administra}
                  onClick={() => void sector(s.clave)} aria-pressed={cfg.sector === s.clave}>
                  <b>{s.nombre}</b>{cfg.sector === s.clave && <Chip tono="verde">El tuyo</Chip>}
                  <span className="fc-tenue">{s.nombres.join(' · ')}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        {cfg && (
          <section className="crm-tarjeta cp-bloque" aria-label="Campos">
            <div className="cp-cab">
              <h2 className="cp-titulo">Campos ({cfg.campos.filter((c) => !c.oculto).length} a la vista{cfg.campos.some((c) => c.oculto) ? `, ${cfg.campos.filter((c) => c.oculto).length} ocultos` : ''})</h2>
              {cfg.administra && !b && <button type="button" className="eq-boton eq-boton-accion" onClick={() => { setAviso(null); setB({ ...NUEVO }) }}><Plus size={14} aria-hidden /> Añadir campo</button>}
            </div>
            {b && (
              <form className="rl-form cp-form" onSubmit={(e) => { e.preventDefault(); void guardar() }} aria-label={b.id ? 'Cambiar campo' : 'Campo nuevo'}>
                <div className="rl-fila">
                  <label className="rl-campo">Nombre
                    <input className="fc-esc-campo" value={b.nombre} maxLength={60} onChange={(e) => setB({ ...b, nombre: e.target.value })} placeholder="Ej.: Régimen de IVA" autoFocus />
                  </label>
                  <label className="rl-campo">Tipo
                    <select className="fc-esc-campo" value={b.tipo} disabled={!!b.id} onChange={(e) => setB({ ...b, tipo: e.target.value as TipoCampo })}>
                      {TIPOS.map((t) => <option key={t.tipo} value={t.tipo}>{t.nombre}</option>)}
                    </select>
                  </label>
                </div>
                <label className="rl-campo">Sección de «Datos»
                  <select className="fc-esc-campo" value={b.seccion} required onChange={(e) => setB({ ...b, seccion: e.target.value })}>
                    <option value="">Elige la sección…</option>
                    {SECCIONES_DATOS.map((x) => <option key={x.id} value={x.id}>{x.titulo}</option>)}
                  </select>
                </label>
                {b.id && <p className="fc-tenue">El tipo no se cambia: los valores guardados dependen de él.</p>}
                {lista && (
                  <label className="rl-campo">Opciones, una por línea
                    <textarea className="fc-esc-campo cp-area" rows={4} value={b.opciones} onChange={(e) => setB({ ...b, opciones: e.target.value })} />
                  </label>
                )}
                <label className="cp-marca"><input type="checkbox" checked={b.sensible} onChange={(e) => setB({ ...b, sensible: e.target.checked })} />
                  Dato delicado (IBAN, pasaporte…): solo lo ven y lo cambian el administrador y los encargados, y su historial no apunta el valor.</label>
                <div className="bd-botones">
                  <button type="submit" className="eq-boton eq-boton-accion" disabled={ocupado || !b.nombre.trim() || !b.seccion}>{b.id ? 'Guardar' : 'Crear campo'}</button>
                  <button type="button" className="eq-boton" onClick={() => setB(null)}>Cancelar</button>
                </div>
              </form>
            )}
            {cfg.campos.length === 0 && <p className="fc-tenue">Aún no hay campos. Elige tu sector arriba o añade el primero.</p>}
            <ol className="cp-campos">
              {cfg.campos.map((c, i) => (
                <li key={c.id} className={c.oculto ? 'cp-oculto' : ''}>
                  <span className="cp-nombre">{c.nombre}{c.sensible && <Lock size={12} aria-label="dato delicado" />}</span>
                  <Chip tono="gris">{nombreTipo(c.tipo)}</Chip>
                  {c.opciones.length > 0 && <span className="fc-tenue cp-ops">{c.opciones.map((o) => o.nombre).join(' · ')}</span>}
                  {c.oculto && <Chip tono="ambar">Oculto</Chip>}
                  {cfg.administra && (
                    <span className="cp-acciones">
                      <button type="button" className="cp-lapiz" disabled={ocupado || i === 0} onClick={() => void mover(c, -1)} aria-label={`Subir ${c.nombre}`}><ArrowUp size={14} aria-hidden /></button>
                      <button type="button" className="cp-lapiz" disabled={ocupado || i === cfg.campos.length - 1} onClick={() => void mover(c, 1)} aria-label={`Bajar ${c.nombre}`}><ArrowDown size={14} aria-hidden /></button>
                      <button type="button" className="cp-lapiz" disabled={ocupado} onClick={() => editar(c)} aria-label={`Cambiar ${c.nombre}`}><Pencil size={14} aria-hidden /></button>
                      <button type="button" className="cp-lapiz" disabled={ocupado} onClick={() => void ocultar(c)} aria-label={c.oculto ? `Enseñar ${c.nombre}` : `Ocultar ${c.nombre}`}>
                        {c.oculto ? <Eye size={14} aria-hidden /> : <EyeOff size={14} aria-hidden />}
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {cfg && cuenta && <RequeridosDocumentos cuenta={cuenta} administra={cfg.administra} />}
      </div>
    </MarcoCrm>
  )
}
