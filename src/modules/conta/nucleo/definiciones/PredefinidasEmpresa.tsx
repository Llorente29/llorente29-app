// src/modules/conta/nucleo/definiciones/PredefinidasEmpresa.tsx
//
// E5d · Parámetros › Facturas predefinidas, calcando la maqueta E5 (estado 1) y ERP10 (captura de Julio del 07/12):
// arriba la lista (Serie, Nombre, Tipo, Por defecto, Subcuenta, Serie cobro/pago) con nueva y borrar; debajo la ficha de
// la elegida (Predefinida, Datos de la factura, Fechas, Datos del asiento, Datos del cobro/pago directo); a la derecha
// «Así queda el asiento», que cambia al tocar cualquier campo.
//
// Regla 1 de Julio (07/12): solo se cambia lo que Sumied hace de verdad. Lo que ya usan las facturas (SE_USA: en las
// recibidas, la serie, la subcuenta de gasto y el % deducible) se cambia; lo demás se ve con su valor, apagado («Aún no
// está en Sumied»). Lo que hace hoy cada campo vacío se dice dentro («— la del proveedor»).
//
// Solo pinta: el estado y lo que hace vienen de usePredefinidas (la ventana guarda con su F2).

import type { ReactNode } from 'react'
import { FilePlus2, Search, X } from 'lucide-react'
import { AUN_NO } from '@/modules/conta/lib/parametrosEmpresa'
import { Desplegable } from '@/modules/conta/piel/piezas'
import { OPERACIONES } from '@/modules/conta/nucleo/recibida/cabecera'
import {
  CONCEPTO_FACTURA, SE_USA, SERIES_QUE_APUNTA, TIPOS_PREDEFINIDA, asientoDeEjemplo, conceptoDirecto,
  type BorradorPredefinida, type CampoPredefinida, type LineaEjemplo, type QueFecha,
} from '@/modules/conta/lib/predefinidas'
import { NOMBRE_SERIE } from '@/modules/conta/lib/libro'
import type { EstadoPredefinidas } from './usePredefinidas'
import './predefinidas.css'

const importe = (x: number | null) => (x === null ? '' : x.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const nombreSerie = (n: number | string) => NOMBRE_SERIE[Number(n) as keyof typeof NOMBRE_SERIE] ?? ''

function Caja({ titulo, nota, children, className }: { titulo: string; nota?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`e5p-caja${className ? ` ${className}` : ''}`} aria-label={titulo}>
      <h3>{titulo}{nota && <small>{nota}</small>}</h3>
      <div className="e5p-dentro">{children}</div>
    </section>
  )
}

/** Un campo de la ficha: su rótulo y, si las facturas aún no lo usan, apagado con su porqué. */
function Campo({ rotulo, pista, apagado, children, className }: { rotulo: ReactNode; pista?: ReactNode; apagado?: boolean; children: ReactNode; className?: string }) {
  return (
    <div className={`pl-campo e5d-campo${className ? ` ${className}` : ''}`} data-aun-no={apagado ? 'si' : undefined} title={apagado ? `${AUN_NO}: lo guarda, pero las facturas aún no lo usan.` : undefined}>
      <span className="pl-rotulo e5d-rotulo">{rotulo}{pista}</span>
      {children}
    </div>
  )
}

export function VistaPredefinidas({ e }: { e: EstadoPredefinidas }) {
  const { lista, borrador: b, plan } = e
  if (e.error && !lista) return <p className="e5p-error" role="alert">{e.error}</p>
  if (!lista) return <p className="e5p-leyendo" aria-busy="true">Leyendo las facturas predefinidas…</p>
  const usa = (c: CampoPredefinida) => !!b && SE_USA[b.tipo].has(c)
  const quieto = e.guardando
  const poner = <K extends keyof BorradorPredefinida>(k: K, v: BorradorPredefinida[K]) => e.cambiar((x) => ({ ...x, [k]: v }))
  const nombre = (c: string) => plan?.nombres.get(c) ?? null
  const recibida = b?.tipo === 'recibidas'
  const quien = recibida ? 'proveedor' : 'cliente'
  const directo = b ? conceptoDirecto(b.tipo) : 'Pago'
  const ejemplo = b ? asientoDeEjemplo(b, { tipos: plan?.tipos ?? [], nombre, iva: (pct, rol) => plan?.iva.get(`${pct}:${rol}`) ?? null }) : null
  const lineaElegida = e.elegida?.id ?? (e.elegida ? `siempre:${e.elegida.tipo}` : null)
  const sugeridas = (prefijos: string[]) => [...(plan?.nombres.entries() ?? [])].filter(([c]) => prefijos.some((p) => c.startsWith(p))).slice(0, 400)

  return (
    <div className="e5d" data-pestana="predefinidas">
      <div className="e5d-izq">
        <section className="e5p-rej e5d-rej" aria-label="Facturas predefinidas">
          <div className="e5d-rej-barra">
            <button type="button" title="Nueva predefinida" aria-label="Nueva predefinida" data-boton="nueva" disabled={quieto} onClick={() => e.nueva()}><FilePlus2 size={15} aria-hidden="true" /></button>
            <button type="button" title={e.elegida?.porDefecto ? 'La por defecto no se borra: marca otra antes.' : 'Borrar la predefinida'} aria-label="Borrar la predefinida" data-boton="borrar"
              disabled={quieto || (!e.elegida && !(b && b.id === null))} onClick={e.pedirBorrar}><X size={15} aria-hidden="true" /></button>
            {e.porBorrar ? (
              <span className="e5d-confirma" role="alertdialog" aria-label="Borrar la predefinida">
                ¿Borrar «{e.porBorrar.nombre}»?
                <button type="button" className="e5d-si" data-boton="borrar-si" onClick={() => { void e.borrar() }}>Borrar</button>
                <button type="button" onClick={e.noBorrar}>No</button>
              </span>
            ) : <span className="e5p-nota">Puedes tener varias por tipo; la marcada «Por defecto» es la que sale al meter una factura.</span>}
          </div>
          <table>
            <colgroup><col style={{ width: 60 }} /><col /><col style={{ width: 110 }} /><col style={{ width: 96 }} /><col style={{ width: 120 }} /><col style={{ width: 130 }} /></colgroup>
            <thead><tr><th>Serie</th><th>Nombre</th><th>Tipo</th><th className="e5d-c">Por defecto</th><th>Subcuenta</th><th>Serie cobro/pago</th></tr></thead>
            <tbody>
              {lista.map((p) => {
                const k = p.id ?? `siempre:${p.tipo}`
                const sel = k === lineaElegida
                return (
                  <tr key={k} data-elegida={sel ? 'si' : undefined} aria-selected={sel} tabIndex={0} data-predefinida={p.nombre}
                    onClick={() => e.elegir(p)} onKeyDown={(ev) => { if (ev.key === 'Enter') e.elegir(p) }}>
                    <td className="e5d-cod">{p.serie}</td><td>{p.nombre}</td><td>{p.tipo === 'recibidas' ? 'Recibidas' : 'Expedidas'}</td>
                    <td className="e5d-c">{p.porDefecto ? '✓' : ''}</td>
                    <td className="e5d-m">{p.subcuenta ?? <span className="e5d-gris">la del {p.tipo === 'recibidas' ? 'proveedor' : 'cliente'}</span>}</td>
                    <td className="e5d-m">{p.directoSerie ?? ''}</td>
                  </tr>
                )
              })}
              {b && b.id === null && !e.elegida && (
                <tr data-elegida="si" aria-selected className="e5d-nueva"><td className="e5d-cod">{b.serie}</td><td>{b.nombre || <i>Nueva predefinida</i>}</td>
                  <td>{recibida ? 'Recibidas' : 'Expedidas'}</td><td className="e5d-c">{b.porDefecto ? '✓' : ''}</td><td className="e5d-m">{b.subcuenta}</td><td className="e5d-m">{b.directoSerie}</td></tr>
              )}
            </tbody>
          </table>
        </section>

        {b && (
          <>
            <Caja titulo="Predefinida" nota={b.id === null && !e.elegida ? 'nueva: se crea al guardar (F2)' : 'la seleccionada arriba'}>
              <div className="e5d-fila e5d-fila-pred">
                <Campo rotulo="Serie">
                  <Desplegable className="e5d-caja" aria-label="Serie" value={b.serie} disabled={quieto || !usa('serie')} data-campo="serie"
                    onChange={(ev) => poner('serie', ev.target.value)}>
                    {SERIES_QUE_APUNTA.map((n) => <option key={n} value={String(n)}>{n} · {nombreSerie(n)}</option>)}
                  </Desplegable>
                </Campo>
                <Campo rotulo="Nombre">
                  <span className="pl-caja e5d-caja"><input aria-label="Nombre de la predefinida" value={b.nombre} maxLength={60} disabled={quieto} data-campo="nombre"
                    placeholder="Facturas de alquiler" onChange={(ev) => poner('nombre', ev.target.value)} /></span>
                </Campo>
                <Campo rotulo="Tipo de facturas" apagado={b.id !== null}>
                  <Desplegable className="e5d-caja" aria-label="Tipo de facturas" value={b.tipo} disabled={quieto || b.id !== null}
                    title={b.id !== null ? 'El tipo no se cambia: crea otra predefinida.' : undefined}
                    onChange={(ev) => { const t = ev.target.value as BorradorPredefinida['tipo']; e.cambiar((x) => ({ ...x, tipo: t, serie: t === 'recibidas' ? '2' : '1' })) }}>
                    {TIPOS_PREDEFINIDA.map((t) => <option key={t.valor} value={t.valor}>{t.texto}</option>)}
                  </Desplegable>
                </Campo>
                <label className="e5p-ck e5d-ck"><input type="checkbox" checked={b.porDefecto} disabled={quieto} data-campo="por-defecto" onChange={(ev) => poner('porDefecto', ev.target.checked)} />Por defecto</label>
                <label className="e5p-ck e5d-ck" data-aun-no={!usa('directo') ? 'si' : undefined} title={!usa('directo') ? `${AUN_NO}.` : undefined}>
                  <input type="checkbox" checked={b.directo} disabled={quieto || !usa('directo')} onChange={(ev) => poner('directo', ev.target.checked)} />{directo} directo</label>
                <label className="e5p-ck e5d-ck" data-aun-no={!usa('suplidos') ? 'si' : undefined} title={!usa('suplidos') ? `${AUN_NO}.` : undefined}>
                  <input type="checkbox" checked={b.suplidos} disabled={quieto || !usa('suplidos')} onChange={(ev) => poner('suplidos', ev.target.checked)} />Suplidos</label>
                <Campo apagado={!usa('ivaDeducible')} rotulo={<label className="e5d-ck-rot"><input type="checkbox" checked={b.ivaDeducible} disabled={quieto || !usa('ivaDeducible')} data-campo="iva-deducible"
                  onChange={(ev) => { const v = ev.target.checked; e.cambiar((x) => ({ ...x, ivaDeducible: v, ivaDeduciblePct: v ? (x.ivaDeduciblePct || '100') : '' })) }} />% IVA deducible</label>}>
                  <span className="pl-caja e5d-caja e5p-pct-caja"><input aria-label="% IVA deducible" inputMode="decimal" value={b.ivaDeducible ? b.ivaDeduciblePct : ''} maxLength={6}
                    disabled={quieto || !b.ivaDeducible || !usa('ivaDeducible')} placeholder="100" className="pl-num" data-campo="iva-deducible-pct"
                    onChange={(ev) => poner('ivaDeduciblePct', ev.target.value)} /><span className="e5p-pct-signo" aria-hidden="true">%</span></span>
                </Campo>
              </div>
            </Caja>

            <div className="e5d-dos">
              <Caja titulo="Datos de la factura">
                <div className="e5p-col">
                  <Campo rotulo="Tipo de operación" apagado={!usa('operacion')}>
                    <Desplegable className="e5d-caja" aria-label="Tipo de operación" value={b.operacion} disabled={quieto || !usa('operacion')}
                      onChange={(ev) => poner('operacion', ev.target.value as BorradorPredefinida['operacion'])}>
                      <option value="">— la de la ficha del {quien}</option>
                      {OPERACIONES.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
                    </Desplegable>
                  </Campo>
                  <Campo rotulo="Tipo de IVA" apagado={!usa('tipoIva')}>
                    <Desplegable className="e5d-caja" aria-label="Tipo de IVA" value={b.tipoIva} disabled={quieto || !usa('tipoIva')}
                      onChange={(ev) => poner('tipoIva', ev.target.value)}>
                      <option value="">— el de cada línea de la factura</option>
                      {(plan?.tipos ?? []).map((t) => <option key={t.codigo} value={t.codigo}>{t.codigo} · {t.nombre} · {String(t.pct).replace('.', ',')} %</option>)}
                      {b.tipoIva && !(plan?.tipos ?? []).some((t) => t.codigo === b.tipoIva) && <option value={b.tipoIva}>{b.tipoIva}</option>}
                    </Desplegable>
                  </Campo>
                </div>
              </Caja>
              <Caja titulo="Fechas">
                <Fechas b={b} apagado={!usa('fechas') || quieto} cambiar={e.cambiar} />
              </Caja>
            </div>

            <Caja titulo="Datos del asiento">
              <div className="e5d-fila e5d-fila-asiento">
                <Campo rotulo={`Subcuenta de ${recibida ? 'gasto' : 'ingreso'}`} apagado={!usa('subcuenta')}>
                  <span className="pl-caja e5d-caja e5d-sub"><input aria-label={`Subcuenta de ${recibida ? 'gasto' : 'ingreso'}`} className="pl-codigo" value={b.subcuenta} maxLength={12}
                    disabled={quieto || !usa('subcuenta')} list="e5d-subcuentas" placeholder="—" data-campo="subcuenta"
                    onChange={(ev) => poner('subcuenta', ev.target.value.replace(/\s/g, ''))} />
                    <Search size={13} className="e5p-lupa" aria-hidden="true" />
                    <input aria-label="Nombre de la subcuenta" readOnly tabIndex={-1} className="e5d-sub-nombre"
                      value={b.subcuenta ? (nombre(b.subcuenta) ?? 'No está en el plan').toUpperCase() : `La de la ficha de cada ${quien}`} /></span>
                  <datalist id="e5d-subcuentas">{sugeridas(recibida ? ['6', '2'] : ['7']).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</datalist>
                </Campo>
                <Campo rotulo={`Concepto del ${quien}`} apagado={!usa('conceptos')}>
                  <Desplegable className="e5d-caja" aria-label={`Concepto del ${quien}`} disabled value="factura"><option value="factura">{CONCEPTO_FACTURA}</option></Desplegable>
                </Campo>
                <Campo rotulo={`Concepto del ${recibida ? 'gasto' : 'ingreso'}`} apagado={!usa('conceptos')}>
                  <Desplegable className="e5d-caja" aria-label={`Concepto del ${recibida ? 'gasto' : 'ingreso'}`} disabled value="factura"><option value="factura">{CONCEPTO_FACTURA}</option></Desplegable>
                </Campo>
              </div>
            </Caja>

            <Caja titulo={`Datos del ${directo.toLowerCase()} directo`} nota={`solo si está marcado «${directo} directo» arriba`} className={b.directo ? undefined : 'e5d-tenue'}>
              <div className="e5d-fila e5d-fila-tres">
                <Campo rotulo="Serie del asiento" apagado={!usa('directo')}>
                  <Desplegable className="e5d-caja" aria-label={`Serie del ${directo.toLowerCase()} directo`} value={b.directoSerie} disabled={quieto || !usa('directo')}
                    onChange={(ev) => poner('directoSerie', ev.target.value)}>
                    <option value="">—</option>
                    {SERIES_QUE_APUNTA.map((n) => <option key={n} value={String(n)}>{n} · {nombreSerie(n)}</option>)}
                  </Desplegable>
                </Campo>
                <Campo rotulo={`Subcuenta de ${directo.toLowerCase()}`} apagado={!usa('directo')}>
                  <span className="pl-caja e5d-caja"><input aria-label={`Subcuenta de ${directo.toLowerCase()}`} className="pl-codigo" value={b.directoSubcuenta} maxLength={12} list="e5d-tesoreria"
                    disabled={quieto || !usa('directo')} placeholder={recibida ? '— el banco del local' : '— el banco o la caja'} onChange={(ev) => poner('directoSubcuenta', ev.target.value.replace(/\s/g, ''))} />
                    <Search size={13} className="e5p-lupa" aria-hidden="true" /></span>
                  <datalist id="e5d-tesoreria">{sugeridas(['57']).map(([c, n]) => <option key={c} value={c}>{n}</option>)}</datalist>
                </Campo>
                <Campo rotulo="Concepto del asiento" apagado={!usa('conceptos')}>
                  <Desplegable className="e5d-caja" aria-label={`Concepto del ${directo.toLowerCase()}`} disabled value="x"><option value="x">{directo}</option></Desplegable>
                </Campo>
              </div>
            </Caja>
          </>
        )}
      </div>

      <aside className="e5d-asiento" aria-label="Así queda el asiento" data-vivo={ejemplo ? 'si' : undefined}>
        <h3>Así queda el asiento<small>{ejemplo?.titulo ?? 'Elige una predefinida'}</small></h3>
        {ejemplo && (
          <>
            <TablaAsiento serie={ejemplo.serie} lineas={ejemplo.lineas} concepto={ejemplo.concepto} debe={ejemplo.debe} haber={ejemplo.haber} />
            {ejemplo.directo && (
              <>
                <h4>Y el {directo.toLowerCase()}, en el momento</h4>
                <TablaAsiento serie={ejemplo.directo.serie} lineas={ejemplo.directo.lineas} concepto={ejemplo.directo.concepto}
                  debe={ejemplo.directo.lineas.reduce((t, l) => t + (l.debe ?? 0), 0)} haber={ejemplo.directo.lineas.reduce((t, l) => t + (l.haber ?? 0), 0)} />
              </>
            )}
            <ul className="e5d-notas">{ejemplo.notas.map((n) => <li key={n}>{n}</li>)}</ul>
          </>
        )}
      </aside>
    </div>
  )
}

function TablaAsiento({ serie, lineas, concepto, debe, haber }: { serie: number | null; lineas: LineaEjemplo[]; concepto: string; debe: number; haber: number }) {
  return (
    <table className="e5d-tabla" data-serie={serie ?? undefined}>
      <caption>Serie {serie ?? '—'}{serie ? ` · ${nombreSerie(serie)}` : ''}</caption>
      <tbody>
        {lineas.map((l, i) => (
          <tr key={`${l.cuenta}${i}`} data-cuenta={l.cuenta}>
            <td className="e5d-cta">{l.cuenta}<small>{l.nombre}{l.de ? <i className="e5d-de"> · {l.de}</i> : null}</small></td>
            <td className="e5d-m">{importe(l.debe)}</td><td className="e5d-m">{importe(l.haber)}</td>
          </tr>
        ))}
      </tbody>
      <tfoot><tr><td>Concepto: {concepto}</td><td className="e5d-m">{importe(debe)}</td><td className="e5d-m">{importe(haber)}</td></tr></tfoot>
    </table>
  )
}

const COLUMNAS: readonly { k: QueFecha; t: string }[] = [{ k: 'introduccion', t: 'Introducción' }, { k: 'factura', t: 'Factura' }, { k: 'operacion', t: 'Operación' }]

/** Las fechas de ERP10: qué fechas se piden (Utilizar) y cuál es la contable y la fiscal. La de la factura siempre se pide. */
function Fechas({ b, apagado, cambiar }: { b: BorradorPredefinida; apagado: boolean; cambiar: EstadoPredefinidas['cambiar'] }) {
  const usada = (k: QueFecha) => k === 'factura' || (k === 'introduccion' ? b.utilizarIntroduccion : b.utilizarOperacion)
  const utilizar = (k: QueFecha, v: boolean) => cambiar((x) => {
    const y = { ...x, ...(k === 'introduccion' ? { utilizarIntroduccion: v } : { utilizarOperacion: v }) }
    // Sin pedirla, no puede ser la contable ni la fiscal: vuelven a la de la factura.
    if (!v) { if (y.fechaContable === k) y.fechaContable = 'factura'; if (y.fechaFiscal === k) y.fechaFiscal = 'factura' }
    return y
  })
  return (
    <div className="e5p-fechas e5d-fechas" role="table" aria-label="Fechas" data-aun-no={apagado ? 'si' : undefined} title={apagado ? `${AUN_NO}: Sumied apunta con la fecha de la factura.` : undefined}>
      <span /><span className="e5p-h">Introducción</span><span className="e5p-h">Factura</span><span className="e5p-h">Operación</span>
      <span className="e5p-fechas-fila" role="row"><span>Utilizar</span>
        {COLUMNAS.map((c) => <input key={c.k} type="checkbox" aria-label={`Utilizar · ${c.t}`} checked={usada(c.k)} disabled={apagado || c.k === 'factura'}
          title={c.k === 'factura' ? 'La fecha de la factura siempre se pide' : undefined} onChange={(ev) => utilizar(c.k, ev.target.checked)} />)}
      </span>
      {(['fechaContable', 'fechaFiscal'] as const).map((campo) => (
        <span key={campo} className="e5p-fechas-fila" role="row"><span>{campo === 'fechaContable' ? 'Contable' : 'Fiscal'}</span>
          {COLUMNAS.map((c) => <input key={c.k} type="checkbox" aria-label={`${campo === 'fechaContable' ? 'Contable' : 'Fiscal'} · ${c.t}`} checked={b[campo] === c.k}
            disabled={apagado || !usada(c.k)} onChange={() => cambiar((x) => ({ ...x, [campo]: c.k }))} />)}
        </span>
      ))}
    </div>
  )
}
