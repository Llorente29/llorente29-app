// src/modules/conta/nucleo/definiciones/AsignacionCuentas.tsx
//
// E5e2 · Definiciones › Parámetros › «Asignación de cuentas»: calco de la pestaña de ERP10 (captura de Julio del 07/12)
// en la piel de Sumied (maqueta E5, estado 2), con las mismas cajas y el mismo orden: Retención en facturas (recibidas y
// expedidas), Declaraciones periódicas (el modelo a la izquierda, en gris), Asientos automáticos en una fila, Otras
// (suplidos) y la rejilla «Subcuentas de IVA» con nueva y borrar y su ficha debajo.
//
// Cada casilla: la subcuenta con su lupa (la lista del plan, filtrada por lo que le toca), su nombre y de dónde sale
// («esta empresa», «la de siempre», «de su tipo de retención», «de la ficha de su 4751»). Lo que Sumied aún no usa, en su
// sitio y apagado («Aún no está en Sumied»). La pantalla no decide ninguna cuenta: lo dice la base (useAsignacion).

import { useId, useRef, type ReactNode } from 'react'
import { FilePlus2, Search, X } from 'lucide-react'
import { AUN_NO } from '@/modules/conta/lib/parametrosEmpresa'
import { casilla, etiquetaLarga, seCambiaAqui, textoOrigen, tipoDeLinea, type Casilla } from '@/modules/conta/lib/asignacionCuentas'
import type { EstadoAsignacion } from './useAsignacion'

/** Qué subcuentas ofrece la lupa de cada casilla (el principio de su código). */
function prefijoDe(clave: string): string {
  if (clave.startsWith('ret_rec_') || clave.endsWith('_cierre')) return '4751'
  if (clave.startsWith('ret_exp_')) return '473'
  if (clave === '303_acreedor') return '4750'
  if (clave === '303_deudor' || clave === '303_prorrata') return '4700'
  if (clave === 'suplidos') return '555'
  if (clave === 'auto_pyg') return '129'
  if (clave === 'auto_var_positiva') return '71'
  if (clave === 'auto_var_negativa') return '61'
  return ''
}

function Caja({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="e5p-caja" aria-label={titulo}>
      <h3>{titulo}</h3>
      <div className="e5p-dentro">{children}</div>
    </section>
  )
}

/** La caja de la subcuenta con su lupa (abre la lista del plan) y, si cabe, su nombre al lado. */
function CampoCuenta({ c, e, conNombre, rotulo }: { c: Casilla | null; e: EstadoAsignacion; conNombre?: boolean; rotulo: string }) {
  const lista = useId()
  const ref = useRef<HTMLInputElement>(null)
  if (!c) return <span />
  const activa = seCambiaAqui(c) && !!e.borrador && c.clave in e.borrador.cuentas
  const valor = activa ? e.borrador!.cuentas[c.clave] : c.subcuenta ?? ''
  const cambiada = activa && valor.trim() !== (c.subcuenta ?? '')
  const nombre = valor.trim() === '' ? null
    : e.plan.get(valor.trim()) ?? (valor.trim() === c.subcuenta ? c.subcuentaNombre : null)
    ?? (c.clave === 'suplidos' ? 'La primera libre desde aquí' : 'No está en el plan')
  const origen = cambiada ? 'sin guardar' : textoOrigen(c)
  const por = !c.enSumied ? `${etiquetaLarga(c)}: ${c.nota || AUN_NO}` : c.sinTipo ? `${etiquetaLarga(c)}: esta empresa no tiene ese tipo de retención.` : `${etiquetaLarga(c)} · ${origen ?? ''}. ${c.nota}`
  const prefijo = prefijoDe(c.clave)
  const sugeridas = activa ? [...e.plan.entries()].filter(([k]) => prefijo !== '' && k.startsWith(prefijo)).slice(0, 200) : []
  return (
    <span className="e5e-campo" data-cambiada={cambiada ? 'si' : undefined} data-aun-no={!c.enSumied ? 'si' : undefined} data-casilla={c.clave} title={por}>
      <span className="pl-caja e5e-caja" data-solo-lectura={activa ? undefined : 'si'}>
        <input ref={ref} aria-label={rotulo} className="pl-codigo" inputMode="numeric" maxLength={12} value={valor} placeholder="—"
          disabled={!activa || e.guardando} list={activa ? lista : undefined}
          onChange={(ev) => { const v = ev.target.value.replace(/\s/g, ''); e.cambiar((b) => ({ ...b, cuentas: { ...b.cuentas, [c.clave]: v } })) }} />
        <button type="button" className="e5e-lupa" tabIndex={-1} disabled={!activa || e.guardando} aria-label={`Buscar la subcuenta de ${rotulo}`}
          onClick={() => ref.current?.focus()}><Search size={13} aria-hidden="true" /></button>
      </span>
      {activa && <datalist id={lista}>{sugeridas.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</datalist>}
      {conNombre && <input aria-label={`Nombre de la ${rotulo.charAt(0).toLowerCase()}${rotulo.slice(1)}`} readOnly tabIndex={-1} className="e5e-nombre" value={nombre ?? (c.enSumied ? '' : AUN_NO)} />}
    </span>
  )
}

/** El rótulo de una casilla de las filas (automáticos, otras) con su etiqueta de origen al lado, como la maqueta. */
function Rotulo({ c, texto, e }: { c: Casilla | null; texto: string; e: EstadoAsignacion }) {
  if (!c) return <span className="pl-rotulo">{texto}</span>
  const cambiada = !!e.borrador && (c.clave === 'auto_serie'
    ? e.borrador.serie !== (c.serie === null ? '' : String(c.serie))
    : c.clave in e.borrador.cuentas && e.borrador.cuentas[c.clave].trim() !== (c.subcuenta ?? ''))
  const origen = cambiada ? 'sin guardar' : textoOrigen(c)
  return (
    <span className={`pl-rotulo${c.enSumied ? '' : ' e5p-rotulo-gris'}`}>
      {texto}
      {/* Lo apagado no lleva etiqueta (no cabe en la fila de ERP10): rótulo gris, su porqué al pasar por encima y la nota de la caja. */}
      {c.enSumied && origen && <span className="e5p-de" data-origen={cambiada ? 'cambiada' : c.origen}>{origen}</span>}
    </span>
  )
}

export function VistaAsignacion({ e }: { e: EstadoAsignacion }) {
  const a = e.datos
  if (!a) return e.error ? null : <p className="e5p-leyendo" aria-busy="true">Leyendo la asignación de cuentas…</p>
  const k = (clave: string) => casilla(a, clave)
  const ret: [string, string, string | null][] = [
    ['Profesionales / Agricultores', 'ret_rec_profesionales', 'ret_exp_profesionales'],
    ['Alquiler de local (115)', 'ret_rec_alquiler_local', 'ret_exp_alquiler_local'],
    ['Alquiler de negocio (123)', 'ret_rec_alquiler_negocio', 'ret_exp_alquiler_negocio'],
    ['Módulos', 'ret_rec_modulos', null],
  ]
  // Declaraciones: dos columnas, como ERP10 (303 acreedor | 303 deudor; 123 | prorrata; 111 | 115).
  const decl: [string, string][] = [['303_acreedor', '303_deudor'], ['123_cierre', '303_prorrata'], ['111_cierre', '115_cierre']]
  const serie = k('auto_serie')
  const serieActiva = !!serie && serie.enSumied && !!e.borrador
  const serieNombre = (cod: string) => a.series.find((s) => String(s.codigo) === cod)?.nombre
  const automaticos: [string, string][] = [['auto_pyg', 'Pérdidas y ganancias'], ['auto_cobros_pagos', 'Cobros/pagos por defecto'], ['auto_var_positiva', 'Var. positiva existencias'], ['auto_var_negativa', 'Var. negativa existencias']]
  const l = e.linea
  const elegidaPct = l && !l.nueva ? l.pct : null
  const ivaLista = (pre: string) => [...e.plan.entries()].filter(([c]) => c.startsWith(pre)).slice(0, 200)
  return (
    <div className="e5e" data-pestana="asignacion">
      <div className="e5p-dos">
        <Caja titulo="Retención en facturas">
          <div className="e5p-ret">
            <span /><span className="e5p-h">Facturas recibidas</span><span className="e5p-h">Facturas expedidas</span>
            {ret.map(([t, rec, exp]) => (
              <span key={t} className="e5p-ret-fila">
                <span>{t}</span>
                <CampoCuenta c={k(rec)} e={e} rotulo={`${t} · recibidas`} />
                {exp ? <CampoCuenta c={k(exp)} e={e} rotulo={`${t} · expedidas`} /> : <span />}
              </span>
            ))}
          </div>
          <p className="e5e-pie">Recibidas: se guardan en su tipo de retención (lo mismo que Definiciones › Retenciones).</p>
        </Caja>
        <Caja titulo="Declaraciones periódicas">
          <div className="e5p-decl">
            {decl.flat().map((clave) => {
              const c = k(clave)
              return (
                <span key={clave} className="e5p-decl-fila">
                  <span className="e5p-mod">{c?.columna}</span>
                  <span className={c?.enSumied ? undefined : 'e5p-rotulo-gris'}>{c?.etiqueta}</span>
                  <CampoCuenta c={c} e={e} rotulo={c ? etiquetaLarga(c) : clave} />
                </span>
              )
            })}
          </div>
          <p className="e5e-pie">111, 115 y 123: se guardan en la ficha de su 4751 (una sola dice cada modelo).</p>
        </Caja>
      </div>

      <Caja titulo="Asientos automáticos">
        <div className="e5p-fila e5e-auto">
          <label className="pl-campo" data-casilla="auto_serie" title={serie?.nota}>
            <Rotulo c={serie} texto="Serie" e={e} />
            <span className="pl-caja e5e-caja e5e-serie" data-solo-lectura={serieActiva ? undefined : 'si'}>
              <Search size={13} className="e5e-lupa-izq" aria-hidden="true" />
              <select aria-label="Serie de los asientos automáticos" value={e.borrador?.serie ?? ''} disabled={!serieActiva || e.guardando}
                onChange={(ev) => { const v = ev.target.value; e.cambiar((b) => ({ ...b, serie: v })) }}>
                {a.series.length === 0 && <option value={serie?.serie !== null && serie?.serie !== undefined ? String(serie.serie) : ''}>{serie?.serie ?? '—'} · {serie?.serieNombre ?? 'General'}</option>}
                {a.series.map((s) => <option key={s.codigo} value={String(s.codigo)}>{s.codigo} · {s.nombre}</option>)}
              </select>
            </span>
            {e.borrador && serieNombre(e.borrador.serie) === undefined && a.series.length > 0 && <span className="e5p-nota" data-tono="mal">Esa serie no es de esta empresa.</span>}
          </label>
          {automaticos.map(([clave, t]) => (
            <label key={clave} className="pl-campo">
              <Rotulo c={k(clave)} texto={t} e={e} />
              <CampoCuenta c={k(clave)} e={e} rotulo={t} />
            </label>
          ))}
        </div>
        <p className="e5e-pie">En gris, lo que Sumied aún no usa: se ve como en ERP10 y se encenderá cuando llegue.</p>
      </Caja>

      <Caja titulo="Otras">
        <label className="pl-campo e5e-suplidos">
          <Rotulo c={k('suplidos')} texto="Subcuenta de suplidos (3 dígitos para una subcuenta por cada cliente)" e={e} />
          <CampoCuenta c={k('suplidos')} e={e} conNombre rotulo="Subcuenta de suplidos" />
        </label>
        <p className="e5e-pie">Cada suplido nuevo abre su 555 en la primera libre desde aquí. Las 555 que ya tienes no cambian.</p>
      </Caja>

      <section className="e5p-rej e5e-rej" aria-label="Subcuentas de IVA">
        <h3 className="e5p-rej-titulo">Subcuentas de IVA</h3>
        <div className="e5p-rej-barra">
          <button type="button" data-boton="iva-nueva" title="Nueva línea" aria-label="Nueva línea de IVA" disabled={e.guardando} onClick={e.nuevaLinea}><FilePlus2 size={15} aria-hidden="true" /></button>
          <button type="button" data-boton="iva-borrar" title="Borrar la línea" aria-label="Borrar la línea de IVA" disabled={e.guardando || !elegidaPct} onClick={e.pedirBorrar}><X size={15} aria-hidden="true" /></button>
          {e.porBorrar !== null && (
            <span className="e5e-confirma" role="alertdialog" aria-label="Borrar la línea">
              ¿Borrar la línea del {e.porBorrar} %? Ese % se queda sin 472/477 asignada hasta que pongas otra.
              <button type="button" className="e5p-btn" data-tono="mal" onClick={() => void e.borrar()}>Sí, borrar</button>
              <button type="button" className="e5p-btn" onClick={e.noBorrar}>No</button>
            </span>
          )}
        </div>
        <table>
          <thead><tr><th>Tipo</th><th className="e5p-num">%</th><th>IVA soportado</th><th>IVA repercutido</th></tr></thead>
          <tbody>
            {a.iva.length === 0 && <tr><td colSpan={4} className="e5p-vacia">Ninguna todavía: «Nueva» pone la 472 y la 477 de un %.</td></tr>}
            {a.iva.map((f) => (
              <tr key={`${f.pct}-${f.trato}`} data-on={elegidaPct === String(f.pct) && f.editable ? 'si' : undefined} data-pct={f.pct}
                aria-selected={elegidaPct === String(f.pct) && f.editable} onClick={() => f.editable && e.elegirLinea(f)} title={f.editable ? undefined : 'Este trato no se cambia aquí.'}>
                <td>{tipoDeLinea(f)}</td><td className="e5p-num e5e-m">{f.pct}</td>
                <td className="e5e-m">{f.soportado ?? '—'}</td><td className="e5e-m">{f.repercutido ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="e5e-ficha" role="group" aria-label="La línea de IVA" data-on={l ? 'si' : undefined}>
          <label className="pl-campo"><span className="pl-rotulo">Tipo</span>
            <span className="pl-caja" data-solo-lectura="si"><input readOnly tabIndex={-1} value={l ? 'Todas las facturas' : ''} aria-label="Tipo" /></span></label>
          <label className="pl-campo"><span className="pl-rotulo">%</span>
            <span className="pl-caja" data-solo-lectura={l?.nueva ? undefined : 'si'}>
              <select aria-label="% de IVA" value={l?.pct ?? ''} disabled={!l?.nueva || e.guardando}
                onChange={(ev) => { const v = ev.target.value; e.cambiarLinea((x) => ({ ...x, pct: v })) }}>
                <option value="">—</option>
                {(l?.nueva ? a.tiposIva : l ? [Number(l.pct)] : []).map((p) => <option key={p} value={String(p)}>{p}</option>)}
              </select>
            </span></label>
          {(['soportado', 'repercutido'] as const).map((rol) => (
            <label key={rol} className="pl-campo"><span className="pl-rotulo">IVA {rol}</span>
              <span className="pl-caja e5e-caja" data-solo-lectura={l ? undefined : 'si'}>
                <input aria-label={`IVA ${rol}`} className="pl-codigo" inputMode="numeric" maxLength={12} value={l?.[rol] ?? ''} disabled={!l || e.guardando}
                  list={`e5e-iva-${rol}`} placeholder={rol === 'soportado' ? '472…' : '477…'}
                  onChange={(ev) => { const v = ev.target.value.replace(/\s/g, ''); e.cambiarLinea((x) => ({ ...x, [rol]: v })) }} />
                <Search size={13} className="e5e-lupa-izq" aria-hidden="true" />
              </span>
              <datalist id={`e5e-iva-${rol}`}>{ivaLista(rol === 'soportado' ? '472' : '477').map(([c, n]) => <option key={c} value={c}>{n}</option>)}</datalist>
            </label>
          ))}
          <span className="e5p-nota">{l ? (l.nueva ? 'Línea nueva: elige el % y sus dos subcuentas; F2 guarda.' : `El ${l.pct} %: cambia sus subcuentas; F2 guarda.`) : 'Elige una línea para cambiarla, o «Nueva».'}</span>
        </div>
      </section>
    </div>
  )
}
