// src/modules/conta/despacho/AltaBloque.tsx
//
// ALT7d · Despacho › Semáforo de autónomos › «Alta en bloque» (ALT7_especificacion.md §7). Solo administradores.
//   · Botón «Dar de alta los N que pueden pasar» → ventana de confirmación (tabla con la modalidad, la frase exacta, «Sí» / «Cancelar»).
//   · Panel con TODOS los lotes (regla 7), el último arriba, y por ítem su estado, paso, causa, documentos, PDF y cuadre.
//   · «Anular lo que falta», «Seguir» (lote parado) y «Pasar a salida real» (ítem en prueba). Cada botón confirma con contenido (regla 8).
// Esta pantalla NO crea nada sola: crear el lote es siempre el «Sí, dar de alta ya» de una persona.
import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { clasesBoton } from '@/modules/conta/diseno/valores'
import { Dialogo } from '@/modules/conta/proveedor/piezas'
import { diaYHora } from '@/lib/fechas'
import * as api from '@/modules/conta/despacho/api'
import { NOMBRE_TRAMO, type FilaCalculada } from '@/modules/conta/despacho/semaforo'
import {
  candidatosDelLote, causaEnPalabras, documentosTraidos, fraseDeConfirmacion, hayLoteAbierto, itemsDe, modalidadPorDefecto, NOMBRE_ESTADO_ITEM, NOMBRE_ESTADO_LOTE,
  pasoActual, porMirar, recuentos, textoDelBoton, textoDelCuadre, textoDelFreno, textoDePdf, type Item, type Lote, type Modalidad,
} from '@/modules/conta/despacho/altaBloque'

type Aviso = { tono: 'bien' | 'mal'; texto: string } | null
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
const cuando = diaYHora

export function AltaBloque({ cuenta, activos }: { cuenta: string; activos: readonly FilaCalculada[] }) {
  const qc = useQueryClient()
  const [aviso, setAviso] = useState<Aviso>(null)
  const [confirmar, setConfirmar] = useState(false)
  const lotes = useQuery({ queryKey: ['alta-lotes', cuenta], queryFn: () => api.leerLotes(cuenta) })
  const items = useQuery({ queryKey: ['alta-items', cuenta], queryFn: () => api.leerItemsDeLotes(cuenta) })
  const recargar = () => Promise.all(['alta-lotes', 'alta-items', 'alta-pdf'].map((k) => qc.invalidateQueries({ queryKey: [k, cuenta] })))
  const fallo = (e: unknown) => setAviso({ tono: 'mal', texto: msg(e) })

  const candidatos = useMemo(() => candidatosDelLote(activos), [activos])
  const abierto = hayLoteAbierto(lotes.data ?? [])
  const nombresPorCodigo = useMemo(() => new Map(activos.map((x) => [x.fila.codigo, x.fila.nombre ?? '(sin nombre)'])), [activos])

  const crear = useMutation({
    mutationFn: (a: { items: { codigo: string; regimen: string }[]; texto: string }) => api.crearLote(cuenta, a.items, a.texto),
    onSuccess: async (r) => { await recargar(); setConfirmar(false); setAviso({ tono: 'bien', texto: r.texto }) }, onError: (e) => { setConfirmar(false); fallo(e) },
  })
  const anular = useMutation({
    mutationFn: (l: string) => api.anularLote(l),
    onSuccess: async () => { await recargar(); setAviso({ tono: 'bien', texto: 'Lote anulado: lo que faltaba por dar de alta no se dará. Lo que ya estaba hecho se queda como está.' }) }, onError: fallo,
  })
  const seguir = useMutation({
    mutationFn: (l: string) => api.seguirLote(l),
    onSuccess: async () => { await recargar(); setAviso({ tono: 'bien', texto: 'Lote reanudado con tu OK: sigue enseguida (de 07:30 a 02:45).' }) }, onError: fallo,
  })
  const encender = useMutation({
    mutationFn: (i: Item) => api.encenderItem(i.id).then(() => i),
    onSuccess: async (i) => { await recargar(); setAviso({ tono: 'bien', texto: `El ${i.codigo} pasa a salida real: ya sale a ERP10 lo que contabilices.` }) }, onError: fallo,
  })

  return (
    <section className="s-sem-caja" aria-label="Alta en bloque" data-testid="alta-bloque">
      <h2>Alta en bloque</h2>
      <p className="s-sem-apoyo">
        Los autónomos que ERP10 deja leer y aún no están en Sumied se dan de alta solos (de 07:30 a 02:45), en prueba y sin que salga nada a ERP10; los que cuadran al céntimo esperan a que un administrador pulse «Pasar a salida real».
      </p>
      <div className="s-sem-barra" style={{ margin: 'var(--s-2) 0' }}>
        <button type="button" className={clasesBoton({ variante: 'principal' })} disabled={!candidatos.length || abierto || crear.isPending} onClick={() => { setAviso(null); setConfirmar(true) }}
          title={abierto ? 'Ya hay un lote abierto: espera a que acabe o anúlalo.' : candidatos.length ? undefined : 'No hay ningún autónomo leído fuera de Sumied.'}>
          {candidatos.length ? textoDelBoton(candidatos.length) : 'No hay autónomos que dar de alta'}
        </button>
        {abierto && <span className="s-sem-apoyo">Ya hay un lote abierto.</span>}
      </div>
      {aviso && <p className="s-sem-aviso" data-tono={aviso.tono} role={aviso.tono === 'bien' ? 'status' : 'alert'}>{aviso.texto}</p>}
      {(lotes.isError || items.isError) && <p className="s-sem-aviso" data-tono="mal" role="alert">{msg(lotes.error ?? items.error)}</p>}

      {lotes.isLoading ? <p className="s-sem-apoyo">Cargando…</p> : (lotes.data ?? []).length === 0
        ? <p className="s-sem-apoyo">Todavía no se ha preparado ningún lote.</p>
        : (lotes.data ?? []).map((l, k) => (
          <LoteVista key={l.id} lote={l} cuenta={cuenta} items={itemsDe(items.data ?? [], l.id)} nombres={nombresPorCodigo} abiertoAlPrincipio={k === 0}
            ocupado={anular.isPending || seguir.isPending || encender.isPending}
            alAnular={() => anular.mutate(l.id)} alSeguir={() => seguir.mutate(l.id)} alEncender={(i) => encender.mutate(i)} />
        ))}

      {confirmar && (
        <DialogoConfirmar candidatos={candidatos} ocupado={crear.isPending} alCerrar={() => setConfirmar(false)}
          alConfirmar={(its) => crear.mutate({ items: its, texto: fraseDeConfirmacion(its.length) })} />
      )}
    </section>
  )
}

function DialogoConfirmar({ candidatos, ocupado, alCerrar, alConfirmar }: {
  candidatos: FilaCalculada[]; ocupado: boolean; alCerrar: () => void; alConfirmar: (items: { codigo: string; regimen: Modalidad }[]) => void
}) {
  const [reg, setReg] = useState<Record<string, Modalidad | ''>>(() => Object.fromEntries(candidatos.map((c) => [c.fila.codigo, modalidadPorDefecto(c.fila.lectura?.actividad?.tramo, c.fila.tipo_contabilidad)])))
  const sinElegir = candidatos.filter((c) => !reg[c.fila.codigo])
  return (
    <Dialogo titulo={`Dar de alta ${candidatos.length} autónomo${candidatos.length === 1 ? '' : 's'}`} alCerrar={alCerrar} cerrable>
      <div className="s-sem-ancho">
        <div className="s-sem-tabla-envoltura">
          <table className="s-sem-tabla">
            <thead><tr><th>Código</th><th>Nombre</th><th>Tramo</th><th>Modalidad</th><th>Para mirar después</th></tr></thead>
            <tbody>
              {candidatos.map((c) => (
                <tr key={c.fila.codigo}>
                  <td>{c.fila.codigo}</td>
                  <td>{c.fila.nombre ?? '(sin nombre)'}</td>
                  <td>{NOMBRE_TRAMO[c.fila.lectura?.actividad?.tramo ?? -1] ?? '—'}</td>
                  <td>
                    {c.fila.tipo_contabilidad === 2 ? 'Módulos' : <select className="s-sem-campo" aria-label={`Modalidad de ${c.fila.codigo}`} value={reg[c.fila.codigo] ?? ''}
                      onChange={(e) => setReg({ ...reg, [c.fila.codigo]: e.target.value as Modalidad | '' })}>
                      <option value="">Elige…</option>
                      <option value="simplificada">Simplificada</option>
                      <option value="normal">Normal</option>
                    </select>}
                  </td>
                  <td>{porMirar(c) || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="cx-ayuda" data-testid="alta-frase">{fraseDeConfirmacion(candidatos.length)}</p>
        {sinElegir.length > 0 && <p className="s-sem-apoyo" role="note">Falta elegir la modalidad de: {sinElegir.map((c) => c.fila.codigo).join(', ')}.</p>}
        <div className="cx-pie">
          <button type="button" className="cx-boton-sec" onClick={alCerrar}>Cancelar</button>
          <button type="button" className="cx-boton" disabled={ocupado || sinElegir.length > 0}
            onClick={() => alConfirmar(candidatos.map((c) => ({ codigo: c.fila.codigo, regimen: reg[c.fila.codigo] as Modalidad })))}>
            {ocupado ? 'Preparando…' : 'Sí, dar de alta ya'}
          </button>
        </div>
      </div>
    </Dialogo>
  )
}

function LoteVista({ lote, cuenta, items, nombres, abiertoAlPrincipio, ocupado, alAnular, alSeguir, alEncender }: {
  lote: Lote; cuenta: string; items: Item[]; nombres: Map<string, string>; abiertoAlPrincipio: boolean; ocupado: boolean
  alAnular: () => void; alSeguir: () => void; alEncender: (i: Item) => void
}) {
  const [abierto, setAbierto] = useState(abiertoAlPrincipio)
  const empresas = items.map((i) => i.company_id).filter((c): c is string => !!c)
  const pdf = useQuery({ queryKey: ['alta-pdf', cuenta, lote.id, empresas.join(',')], queryFn: () => api.leerPdfPorEmpresa(cuenta, empresas), enabled: abierto && empresas.length > 0 })
  const vivo = lote.estado === 'esperando' || lote.estado === 'en_marcha' || lote.estado === 'frenado'
  const faltan = items.some((i) => i.estado === 'pendiente' || i.estado === 'en_curso')
  return (
    <div className="s-sem-lote" data-testid={`alta-lote-${lote.estado}`}>
      <div className="s-sem-barra">
        <button type="button" className={clasesBoton({ variante: 'enlace' })} aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>
          Lote del {cuando(lote.ok_en)} · {NOMBRE_ESTADO_LOTE[lote.estado]} · {lote.n_items} autónomo{lote.n_items === 1 ? '' : 's'}
        </button>
        <span className="s-sem-apoyo">OK de {lote.ok_por_nombre}, {cuando(lote.ok_en)}</span>
      </div>
      <p className="s-sem-apoyo">{recuentos(items)}</p>
      {lote.estado === 'frenado' && <p className="s-sem-aviso" data-tono="mal" role="status">{textoDelFreno(lote)}</p>}
      {vivo && (
        <div className="s-sem-acciones">
          {lote.estado === 'frenado' && <button type="button" className={clasesBoton({ variante: 'principal' })} disabled={ocupado} onClick={alSeguir}>Seguir</button>}
          {faltan && <button type="button" className={clasesBoton({})} disabled={ocupado} onClick={alAnular}>Anular lo que falta</button>}
        </div>
      )}
      {abierto && (
        <div className="s-sem-tabla-envoltura">
          <table className="s-sem-tabla">
            <thead><tr><th>Código</th><th>Nombre</th><th>Estado</th><th>Paso</th><th>Causa</th><th>Documentos traídos</th><th>PDF</th><th>Cuadre de la primera noche</th><th aria-label="Acciones" /></tr></thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.id} data-testid={`alta-item-${i.codigo}`}>
                  <td>{i.codigo}</td>
                  <td>{nombres.get(i.codigo) ?? '—'}</td>
                  <td>{NOMBRE_ESTADO_ITEM[i.estado]}</td>
                  <td>{pasoActual(i)}</td>
                  <td>{causaEnPalabras(i.causa, i.causa_texto) || '—'}</td>
                  <td>{documentosTraidos(i.pasos)}</td>
                  <td>{i.company_id ? (pdf.isLoading ? 'Contando…' : textoDePdf(pdf.data?.[i.company_id])) : '—'}</td>
                  <td>{textoDelCuadre(i)}</td>
                  <td>{i.estado === 'en_prueba' && (
                    <button type="button" className={clasesBoton({})} disabled={ocupado} onClick={() => alEncender(i)}>Pasar a salida real</button>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
