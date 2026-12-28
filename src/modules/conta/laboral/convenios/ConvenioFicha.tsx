// src/modules/conta/laboral/convenios/ConvenioFicha.tsx
//
// ASP7 · La ficha de una tabla: categorías y sueldos, pagas y lo demás que dice; en un borrador, además, quién cambia y activar.
// La de la biblioteca se copia; la vigente no se toca, se hace la siguiente.

import { useMemo, useState, type ReactNode } from 'react'
import { useLeer, useLeerConservando } from '@/modules/conta/libros/contexto'
import { eurosExactos, fechaLarga, hoyEnMadrid } from '@/modules/conta/lib/formato'
import { Boton, Campo, Chip, Dialogo, Fecha, Selector, Tarjeta, Texto } from '@/modules/conta/diseno'
import { FiltroBuscar, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { useIsMobile } from '@/shell/useIsMobile'
import { activar, comparar, copiar, emparejar, guardarImportes, guardarReglas, leerCodigos, leerEquivalencias, leerImportes, leerPagasYReglas, quitar, type Contestado } from './conveniosService'
import {
  FALTA, NOMBRE_REGLA, ORIGEN, buscarCategorias, claseDe, estadoDe, fraseComparacion, mesDia, nombreConcepto, numeroDe, porCategoria, sinSitio,
  textoImporte, textoRegla, vigencia, pactadoCorto, posterior, quedaOtra, type Categoria, type Comparacion, type FilaComparada, type Importe, type Version,
} from './convenios'
import Emparejar from './Emparejar'
import { filasDeParejas } from './equivalencias'

type Pestana = 'categorias' | 'pagas' | 'demas' | 'cambia' | 'cegid'
const POR_PAGINA = 50
const OTRO = '__otro__'
const dinero = (n: number | null) => (n === null ? '—' : eurosExactos(n))

export default function ConvenioFicha({ accountId, version: v, todas, aviso, volver, abrir }: {
  accountId: string
  version: Version
  todas: readonly Version[]
  aviso: string | null
  volver: () => void
  /** Ir a otra tabla (o a la lista, con null), diciendo lo que se ha hecho. */
  abrir: (id: string | null, hecho?: string) => void
}) {
  const hoy = hoyEnMadrid()
  const clase = claseDe(v, todas, hoy)
  const borrador = clase === 'borrador'
  const movil = useIsMobile()
  const [pestana, setPestana] = useState<Pestana>('categorias')
  const [buscar, setBuscar] = useState('')
  const [cuantas, setCuantas] = useState(POR_PAGINA)
  const [abierta, setAbierta] = useState<string | null>(null)
  const [dialogo, setDialogo] = useState<'copiar' | 'activar' | 'quitar' | null>(null)
  const [mal, setMal] = useState<string[]>([])
  const [ocupado, setOcupado] = useState(false)
  const [dicho, setDicho] = useState<string | null>(aviso)

  const importes = useLeer(() => leerImportes(v.id), `conv:${v.id}:importes`)
  const resto = useLeer(() => leerPagasYReglas(v.id), `conv:${v.id}:resto`)
  const comparacion = useLeerConservando<Comparacion>(borrador ? () => comparar(v.id) : null, `conv:${v.id}:comparar`, v.id)
  const tabla = useMemo(() => porCategoria(importes.datos ?? []), [importes.datos])
  const halladas = useMemo(() => buscarCategorias(tabla.categorias, buscar), [tabla, buscar])

  const c = comparacion.datos

  // La tabla de Cegid de este mismo código: si esta llama de otra manera a sus categorías, se emparejan.
  const deCegid = v.account_id && v.origen !== 'cegid' ? todas.find((x) => x.account_id === v.account_id && x.convenio_codigo === v.convenio_codigo && x.origen === 'cegid') ?? null : null
  const cegid = useLeer(deCegid ? () => leerImportes(deCegid.id) : null, `conv:${deCegid?.id}:cegid`)
  const pares = useLeerConservando(deCegid ? () => leerEquivalencias(accountId, v.convenio_codigo) : null, `conv:${v.convenio_codigo}:parejas`, v.id)
  const parejas = useMemo(() => {
    if (!cegid.datos || !pares.datos || !importes.datos) return null
    const personas = new Map<string, number>()
    for (const f of c?.filas ?? []) if (f.categoria) personas.set(f.categoria, (personas.get(f.categoria) ?? 0) + 1)
    return filasDeParejas(porCategoria(cegid.datos).categorias, tabla.categorias, pares.datos, personas)
  }, [cegid.datos, pares.datos, importes.datos, tabla, c])
  const hayParejas = !!parejas && parejas.length > 0
  const atascados = c ? sinSitio(c) : []
  const dudas = c?.dudas ?? []
  // Lo que la comparación de la base no mira: que la tabla ya haya acabado, o que otra posterior siga mandando.
  const caducada = borrador && v.hasta !== null && v.hasta < hoy
  const despues = borrador ? posterior(v, todas) : null
  const alcance = [
    v.hasta && !caducada ? `Vale hasta el ${fechaLarga(v.hasta)}.` : '',
    despues ? `Ojo: la tabla activada que empieza el ${fechaLarga(despues.desde)} seguirá mandando desde ese día; esta solo valdrá para antes.` : '',
  ].filter(Boolean).join(' ')
  const sinAntiguedad = borrador && !!resto.datos && !resto.datos.reglas.some((r) => r.clave === 'antiguedad')

  /** Lo que contesta la base: si falta algo, se dice; si está, se sigue. */
  async function hacer(cosa: () => Promise<Contestado | unknown>, tras: (r: Contestado) => void) {
    setOcupado(true); setMal([]); setDicho(null)
    try {
      const r = (await cosa()) as Contestado | null
      if (r && r.ok === false) setMal([...(r.faltan ?? []).map((f) => f.mensaje), ...(r.confirmar ? r.dudas ?? [] : [])])
      else tras(r ?? { ok: true })
    } catch (e) {
      setMal([e instanceof Error ? e.message : String(e)])
    } finally { setOcupado(false) }
  }

  const estado = estadoDe(v, todas, hoy)
  const principal = borrador
    ? <Boton variante="principal" data-prueba="conv-activar" disabled={!c || atascados.length > 0 || caducada || ocupado} onClick={() => { setMal([]); setDialogo('activar') }}>Activar</Boton>
    : <Boton variante="principal" data-prueba="conv-copiar" onClick={() => { setMal([]); setDialogo('copiar') }}>{clase === 'biblioteca' ? 'Copiar al despacho' : 'Hacer la tabla nueva'}</Boton>
  const sePuedeQuitar = borrador || (v.estado === 'vigente' && v.origen !== 'cegid')
  const queda = quedaOtra(v, todas)
  const secundarios = (
    <>
      <Boton data-prueba="conv-volver" onClick={volver}>Todos los convenios</Boton>
      {sePuedeQuitar && <Boton data-prueba="conv-quitar" onClick={() => { setMal([]); setDialogo('quitar') }}>{borrador ? 'Borrar borrador' : 'Quitar y volver a la anterior'}</Boton>}
    </>
  )

  const categoria = abierta === '*' ? null : tabla.categorias.find((x) => x.categoria === abierta) ?? null
  const columnas: ColumnaLista<Categoria>[] = [
    { id: 'categoria', titulo: 'Categoría', prioridad: 1, minimo: 260, celda: (x) => (
      <span className="lab-conv-dos" data-prueba="conv-categoria"><strong>{x.nombre}</strong><small>{[x.categoria, x.grupo].filter(Boolean).join(' · ')}</small></span>
    ) },
    { id: 'base', titulo: 'Sueldo base', prioridad: 1, minimo: 150, cifra: true, celda: (x) => textoImporte(x.base) },
    { id: 'fijo', titulo: 'Además, cada mes', prioridad: 2, minimo: 220, celda: (x) => (
      <span className="lab-conv-dos">{x.fijo.length === 0 ? <span className="lab-conv-gris">Nada</span> : x.fijo.map((i) => <span key={i.concepto_codigo}>{nombreConcepto(i)}: {textoImporte(i)}</span>)}</span>
    ) },
    { id: 'cot', titulo: 'Grupo de cotización', prioridad: 3, minimo: 110, cifra: true, celda: (x) => x.cotizacion ?? '—' },
  ]

  const pestanas = [
    { id: 'categorias', etiqueta: 'Categorías y sueldos', n: tabla.categorias.length },
    { id: 'pagas', etiqueta: 'Pagas extra', n: resto.datos?.pagas.length ?? 0 },
    { id: 'demas', etiqueta: 'Lo demás que dice', n: resto.datos?.reglas.length ?? 0 },
    ...(borrador ? [{ id: 'cambia', etiqueta: 'Quién cambia', n: c?.personas ?? 0 }] : []),
    ...(hayParejas ? [{ id: 'cegid', etiqueta: 'Categorías de Cegid', n: parejas.filter((f) => !f.pareja).length }] : []),
  ]
  const error = importes.error ?? resto.error

  return (
    <div className="s-pagina lab-conv" data-prueba="laboral-convenio">
      <EncabezadoPagina titulo={v.nombre} estado={{ texto: estado.texto, tono: estado.tono }} principal={principal} secundarios={secundarios} migasExtra={[{ etiqueta: v.nombre }]}
        frase={`Código ${v.convenio_codigo}. ${vigencia(v)}. ${ORIGEN[v.origen]}.`} />
      <BotonPulgar>{principal}</BotonPulgar>
      {dicho && <p className="s-aviso-lista" data-tono="seguro" role="status" data-prueba="conv-aviso">{dicho}</p>}
      {!dialogo && !abierta && mal.length > 0 && <div className="s-aviso-lista" data-tono="falta" role="alert">{mal.map((m) => <p key={m}>{m}</p>)}</div>}
      {(v.boletin || v.nota || v.desde_supuesto) && (
        <p className="lab-conv-gris">
          {v.enlace ? <a href={v.enlace} target="_blank" rel="noopener noreferrer">{v.boletin ?? 'Ver el boletín'}</a> : v.boletin}
          {v.nota ? ` ${v.nota}` : ''}
          {v.desde_supuesto ? ' Cegid no dice desde cuándo vale: no se calcula ninguna nómina con ella.' : ''}
        </p>
      )}
      {borrador && c && (
        <Tarjeta tono={atascados.length > 0 ? 'falta' : 'normal'}>
          <p data-prueba="conv-cuenta">{fraseComparacion(c)}</p>
          {atascados.length > 0 && (
            <p role="alert" data-prueba="conv-atascado">
              No se puede activar: {atascados.length === 1 ? '1 persona se quedaría' : `${atascados.length} personas se quedarían`} sin sueldo de tabla, porque su categoría se llama de otra
              manera en esta, o esta no se sabe calcular.{hayParejas ? ' Di qué categoría es cada una en «Categorías de Cegid».' : ''}
            </p>
          )}
          {c.atrasos_desde && <p className="lab-conv-gris">Empieza en un mes ya pasado ({fechaLarga(c.atrasos_desde)}). Sumied todavía no calcula los atrasos.</p>}
        </Tarjeta>
      )}
      {caducada && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="conv-caducada">Esta tabla acabó el {fechaLarga(v.hasta!)}: activarla dejaría a la gente sin tabla. Borra el borrador y copia de nuevo desde la biblioteca con otra fecha.</p>}
      {borrador && alcance && <p className="s-aviso-lista" data-tono="duda" role="status">{alcance}</p>}
      {sinAntiguedad && (
        <Tarjeta titulo="Falta decir si hay antigüedad" apoyo="Sin eso no se puede activar. Sumied todavía no guarda aquí tramos de antigüedad: solo se puede decir que no la hay."
          accion={<Boton data-prueba="conv-sin-antiguedad" disabled={ocupado} onClick={() => hacer(
            () => guardarReglas(v.id, [...resto.datos!.reglas, { clave: 'antiguedad', valor: { tipo: 'no' }, articulo: null, pagina: null, texto: 'No hay antigüedad (dicho en el despacho).', duda: null }]),
            () => { setDicho('Guardado: este convenio no tiene antigüedad.'); resto.recargar(); comparacion.recargar() })}>No hay antigüedad</Boton>} />
      )}
      {borrador && comparacion.error && <p className="s-aviso-lista" data-tono="falta" role="alert">{comparacion.error}</p>}

      <PestanasEstado etiqueta="Qué ver" actual={pestana} alCambiar={(id) => setPestana(id as Pestana)} sinNumeros={!importes.datos || !resto.datos} pestanas={pestanas} />
      {error && <Tarjeta tono="falta"><p role="alert">{error}</p></Tarjeta>}

      {pestana === 'categorias' && !error && (!importes.datos ? <p role="status">Cargando…</p> : (
        <>
          <FiltrosLista><FiltroBuscar valor={buscar} alCambiar={(q) => { setBuscar(q); setCuantas(POR_PAGINA) }} placeholder="Buscar un puesto" etiqueta="Buscar un puesto" /></FiltrosLista>
          <TablaLista etiqueta="Categorías" columnas={columnas} filas={halladas.slice(0, cuantas)} clave={(x) => x.categoria} nombre={(x) => `Abrir ${x.nombre}`}
            alAbrir={(x) => { setMal([]); setAbierta(x.categoria) }} movil={movil}
            vacio={<p className="lab-conv-gris">Ningún puesto con ese nombre. El boletín puede llamarlo de otra manera.</p>}
            pie={halladas.length > cuantas ? <Boton onClick={() => setCuantas((n) => n + POR_PAGINA)}>Ver {Math.min(POR_PAGINA, halladas.length - cuantas)} más (se ven {cuantas} de {halladas.length})</Boton> : undefined}
            tarjeta={(x) => (
              <span className="lab-conv-dos" data-prueba="conv-categoria">
                <strong>{x.nombre}</strong><small>{[x.categoria, x.grupo].filter(Boolean).join(' · ')}</small><span>{textoImporte(x.base)}</span>
                {x.fijo.map((i) => <small key={i.concepto_codigo}>{nombreConcepto(i)}: {textoImporte(i)}</small>)}
              </span>
            )} />
          {tabla.comunes.length > 0 && (
            <Tarjeta titulo="Para todas las categorías" accion={borrador ? <Boton onClick={() => { setMal([]); setAbierta('*') }}>Cambiar</Boton> : undefined}>
              <ul className="lab-conv-lista">
                {tabla.comunes.map((i) => <li key={i.concepto_codigo}>{nombreConcepto(i)}: <strong>{textoImporte(i)}</strong>{!i.cada_mes && <span className="lab-conv-gris">, solo si pasa</span>}{i.pagina && <span className="lab-conv-gris"> · {i.pagina}</span>}</li>)}
              </ul>
            </Tarjeta>
          )}
        </>
      ))}

      {pestana === 'pagas' && resto.datos && (
        <Tarjeta>
          {resto.datos.pagas.length === 0 && <p className="lab-conv-gris">No tiene pagas extra guardadas.</p>}
          <dl className="lab-conv-datos">
            {resto.datos.pagas.map((p) => (
              <div key={p.orden}>
                <dt>{p.nombre.charAt(0) + p.nombre.slice(1).toLowerCase()}{p.pagina ? ` · ${p.pagina}` : ''}</dt>
                <dd>Se paga: {mesDia(p.dia_pago)}. Se gana: {p.devengo_desde && p.devengo_hasta ? `del ${mesDia(p.devengo_desde)} al ${mesDia(p.devengo_hasta)}` : 'no lo dice'}. {p.dias} días.{p.duda && <span className="lab-conv-duda">{p.duda}</span>}</dd>
              </div>
            ))}
          </dl>
        </Tarjeta>
      )}

      {pestana === 'demas' && resto.datos && (
        <Tarjeta>
          {resto.datos.reglas.length === 0 && <p className="lab-conv-gris">No tiene nada más guardado.</p>}
          <dl className="lab-conv-datos">
            {resto.datos.reglas.map((r) => (
              <div key={r.clave}>
                <dt>{NOMBRE_REGLA[r.clave] ?? r.clave}{[r.articulo, r.pagina].filter(Boolean).map((x) => ` · ${x}`)}</dt>
                <dd>{textoRegla(r)}{r.duda && <span className="lab-conv-duda">{r.duda}</span>}</dd>
              </div>
            ))}
          </dl>
        </Tarjeta>
      )}

      {pestana === 'cambia' && borrador && c && <QuienCambia c={c} movil={movil} />}
      {(cegid.error ?? pares.error) && <Tarjeta tono="falta"><p role="alert">{cegid.error ?? pares.error}</p></Tarjeta>}
      {pestana === 'cegid' && parejas && (
        <Emparejar filas={parejas} destino={tabla.categorias} enVigor={todas.some((x) => x.account_id === v.account_id && x.convenio_codigo === v.convenio_codigo && x.estado === 'vigente' && x.origen !== 'cegid')} ocupado={ocupado} mal={mal} movil={movil} limpiar={() => setMal([])}
          guardar={(cambios, hecho) => hacer(() => emparejar(v.convenio_codigo, cambios), () => {
            hecho()
            const puestas = cambios.filter((x) => x.nueva).length
            setDicho(puestas === 0 ? 'Pareja quitada.' : puestas === 1 ? 'Guardada 1 pareja.' : `Guardadas ${puestas} parejas.`)
            pares.recargar(); comparacion.recargar()
          })} />
      )}

      <Tablas todas={todas} v={v} hoy={hoy} abrir={abrir} />

      {abierta && importes.datos && (
        <PanelImportes key={abierta} titulo={abierta === '*' ? 'Para todas las categorías' : categoria?.nombre ?? abierta} clave={abierta} importes={importes.datos}
          editable={borrador} ocupado={ocupado} mal={mal} alCerrar={() => setAbierta(null)}
          guardar={(nuevos) => hacer(() => guardarImportes(v.id, nuevos), () => {
            setAbierta(null); setDicho('Guardado en el borrador. No cambia ninguna nómina hasta que se active.'); importes.recargar(); comparacion.recargar()
          })} />
      )}

      {dialogo === 'copiar' && (
        <Copiar accountId={accountId} v={v} ocupado={ocupado} mal={mal} alCerrar={() => setDialogo(null)}
          copiar={(codigo, desde, subida) => hacer(() => copiar(v.id, codigo, desde, subida), (r) => {
            setDialogo(null); abrir(r.id ?? null, 'Borrador hecho. No cambia ninguna nómina hasta que se active.')
          })} />
      )}

      {dialogo === 'activar' && c && (
        <Activar v={v} c={c} alcance={alcance} dudas={dudas} ocupado={ocupado} mal={mal} alCerrar={() => setDialogo(null)}
          activar={() => hacer(() => activar(v.id, true), () => {
            setDialogo(null)
            abrir(v.id, `Activada desde el ${fechaLarga(v.desde)}. ${alcance} ${fraseComparacion(c)}`)
          })} />
      )}

      {dialogo === 'quitar' && (
        <Dialogo titulo={borrador ? 'Borrar este borrador' : 'Quitar esta tabla'} alCerrar={() => setDialogo(null)}
          explicacion={borrador ? 'Se borra lo que haya en él. No cambia ninguna nómina.' : queda ? 'Deja de valer y vuelve la que había. Las nóminas que se calculen desde ahora usan aquella.' : 'Deja de valer.'}
          acciones={(
            <>
              <Boton onClick={() => setDialogo(null)}>Cancelar</Boton>
              <Boton variante="principal" data-prueba="conv-quitar-si" disabled={ocupado}
                onClick={() => hacer(() => quitar(v.id), (r) => {
                  setDialogo(null)
                  abrir(null, borrador ? `Borrado el borrador de ${v.nombre}.` : `Quitada la tabla de ${v.nombre}${(r as { vuelve?: string | null }).vuelve || queda ? ': vuelve a valer la anterior.' : ': no queda ninguna otra.'}`)
                })}>
                {borrador ? 'Borrar' : 'Quitar'}
              </Boton>
            </>
          )}>
          {!borrador && !queda && <p className="s-aviso-lista" data-tono="falta" role="alert">No hay ninguna otra tabla anterior: quien cobra por tabla se queda sin sueldo de tabla.</p>}
          <Mal mal={mal} />
        </Dialogo>
      )}
    </div>
  )
}

const Mal = ({ mal }: { mal: readonly string[] }) => (mal.length === 0 ? null
  : <div className="s-aviso-lista" data-tono="falta" role="alert">{mal.map((m) => <p key={m}>{m}</p>)}</div>)

/** Las otras tablas del mismo código: la de antes, el borrador que se está preparando. */
function Tablas({ todas, v, hoy, abrir }: { todas: readonly Version[]; v: Version; hoy: string; abrir: (id: string) => void }) {
  const otras = todas.filter((x) => x.id !== v.id && x.convenio_codigo === v.convenio_codigo && x.account_id === v.account_id)
  if (otras.length === 0) return null
  return (
    <Tarjeta titulo="Otras tablas de este convenio">
      <ul className="lab-conv-lista">
        {otras.map((x) => <li key={x.id}><Boton variante="enlace" onClick={() => abrir(x.id)}>{vigencia(x)}</Boton> <Chip tono={estadoDe(x, todas, hoy).tono}>{estadoDe(x, todas, hoy).texto}</Chip></li>)}
      </ul>
    </Tarjeta>
  )
}

/** Su categoría y, si en la tabla nueva se llama de otra manera, cuál es. */
const categoriaDe = (f: FilaComparada) => (f.categoria_nueva
  ? `${f.categoria} de Cegid, aquí ${f.categoria_nueva}`
  : f.categoria_nombre ?? f.categoria ?? 'Sin categoría')

function QuienCambia({ c, movil }: { c: Comparacion; movil: boolean }) {
  const [abierta, setAbierta] = useState<FilaComparada | null>(null)
  const que = (f: FilaComparada): ReactNode => {
    if (f.falta) return FALTA[f.falta] ?? f.falta
    if (f.sube === null || f.sube === 0) return f.absorbe ? `Igual: lo absorbe lo que cobra de más (${dinero(f.absorbe)})` : 'Igual'
    if (pactadoCorto(f)) return `Le faltan ${dinero(f.sube)}: hay que subirle el sueldo pactado`
    return f.sube > 0 ? 'Sube' : 'Baja'
  }
  const columnas: ColumnaLista<FilaComparada>[] = [
    { id: 'persona', titulo: 'Trabajador', prioridad: 1, minimo: 190, celda: (f) => <span className="lab-conv-dos" data-prueba="conv-persona"><strong>{f.nombre}</strong><small>{categoriaDe(f)}</small></span> },
    { id: 'antes', titulo: 'Tabla de ahora, al año', prioridad: 3, minimo: 140, cifra: true, celda: (f) => dinero(f.antes) },
    { id: 'luego', titulo: 'Tabla nueva, al año', prioridad: 2, minimo: 140, cifra: true, celda: (f) => dinero(f.luego) },
    { id: 'sube', titulo: 'Le cambia', prioridad: 1, minimo: 110, cifra: true, celda: (f) => <strong>{dinero(f.sube)}</strong> },
    { id: 'que', titulo: 'Qué pasa', prioridad: 2, minimo: 200, celda: que },
  ]
  return (
    <>
      <TablaLista etiqueta="Quién cambia" columnas={columnas} filas={c.filas} clave={(f) => f.employee_id} nombre={(f) => f.nombre} alAbrir={setAbierta} movil={movil}
        vacio={<p className="lab-conv-gris">Nadie tiene puesto este convenio.</p>}
        tarjeta={(f) => <span className="lab-conv-dos" data-prueba="conv-persona"><strong>{f.nombre}</strong><small>{categoriaDe(f)}</small><span>{dinero(f.sube)} · {que(f)}</span></span>} />
      <p className="lab-conv-gris">Al año, a su jornada, con las pagas y sin antigüedad. Quien tiene un sueldo pactado sigue cobrando ese: si no llega a la tabla, hay que subírselo en su ficha.</p>
      {abierta && (
        <Dialogo lateral titulo={abierta.nombre} alCerrar={() => setAbierta(null)}>
          <dl className="lab-conv-datos">
            <div><dt>Categoría</dt><dd>{categoriaDe(abierta)}</dd></div>
            <div><dt>Tabla de ahora, al año</dt><dd>{dinero(abierta.antes)}</dd></div>
            <div><dt>Tabla nueva, al año</dt><dd>{dinero(abierta.luego)}</dd></div>
            <div><dt>Sueldo pactado, al año</dt><dd>{dinero(abierta.cobra)}</dd></div>
            <div><dt>Qué pasa</dt><dd>{que(abierta)}</dd></div>
          </dl>
        </Dialogo>
      )}
    </>
  )
}

function PanelImportes({ titulo, clave, importes, editable, ocupado, mal, alCerrar, guardar }: {
  titulo: string; clave: string; importes: readonly Importe[]; editable: boolean; ocupado: boolean; mal: readonly string[]
  alCerrar: () => void; guardar: (nuevos: Importe[]) => void
}) {
  const suyos = importes.filter((i) => i.categoria === clave)
  const [valores, setValores] = useState<Record<string, string>>(() =>
    Object.fromEntries(suyos.map((i) => [i.concepto_codigo, i.importe === null ? '' : i.importe.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false })])))
  const [grupo, setGrupo] = useState(String(suyos.find((i) => i.grupo_cotizacion !== null)?.grupo_cotizacion ?? ''))
  const [error, setError] = useState<string | null>(null)

  const enviar = () => {
    const malos = suyos.filter((i) => { const n = numeroDe(valores[i.concepto_codigo]); return n === null || n < 0 })
    if (malos.length > 0) { setError(`Hay un importe que no es un número: ${malos.map(nombreConcepto).join(', ')}.`); return }
    setError(null)
    guardar(importes.map((i) => i.categoria !== clave ? i : {
      ...i,
      importe: valores[i.concepto_codigo].trim() === '' ? null : numeroDe(valores[i.concepto_codigo]),
      grupo_cotizacion: clave === '*' ? i.grupo_cotizacion : grupo ? Number(grupo) : null,
    }))
  }

  return (
    <Dialogo lateral titulo={titulo} alCerrar={alCerrar}
      explicacion={editable ? 'A jornada completa. Se guarda en el borrador.' : 'A jornada completa.'}
      acciones={editable ? <><Boton onClick={alCerrar}>Cancelar</Boton><Boton variante="principal" data-prueba="conv-guardar" disabled={ocupado} onClick={enviar}>Guardar</Boton></> : undefined}>
      {suyos.length === 0 && <p className="lab-conv-gris">Solo tiene lo que vale para todas las categorías.</p>}
      {suyos.map((i) => (editable ? (
        <Campo key={i.concepto_codigo} etiqueta={`${nombreConcepto(i)} (${textoImporte({ ...i, importe: 0 }).replace('0,00 € ', '')})`} aviso={i.duda}>
          {(p) => <Texto {...p} inputMode="decimal" valor={valores[i.concepto_codigo]} alCambiar={(t) => setValores((x) => ({ ...x, [i.concepto_codigo]: t }))} />}
        </Campo>
      ) : (
        <dl className="lab-conv-datos" key={i.concepto_codigo}>
          <div><dt>{nombreConcepto(i)}{i.pagina ? ` · ${i.pagina}` : ''}</dt><dd>{textoImporte(i)}{i.duda && <span className="lab-conv-duda">{i.duda}</span>}</dd></div>
        </dl>
      )))}
      {editable && clave !== '*' && suyos.length > 0 && (
        <Campo etiqueta="Grupo de cotización" ayuda="El boletín no suele decirlo.">
          {(p) => <Selector {...p} valor={grupo} alCambiar={setGrupo} opciones={[{ valor: '', texto: 'Sin poner' }, ...Array.from({ length: 11 }, (_, i) => ({ valor: String(i + 1), texto: String(i + 1) }))]} />}
        </Campo>
      )}
      <Mal mal={error ? [error] : mal} />
    </Dialogo>
  )
}

function Copiar({ accountId, v, ocupado, mal, alCerrar, copiar }: {
  accountId: string; v: Version; ocupado: boolean; mal: readonly string[]; alCerrar: () => void
  copiar: (codigo: string | null, desde: string, subida: number) => void
}) {
  const biblioteca = v.account_id === null
  const codigos = useLeer(biblioteca ? () => leerCodigos(accountId) : null, `${accountId}:conv:codigos`)
  const [codigo, setCodigo] = useState('')
  const [otro, setOtro] = useState('')
  const [desde, setDesde] = useState(!biblioteca ? `${Number(v.desde.slice(0, 4)) + 1}-01-01` : v.hasta && v.hasta < hoyEnMadrid() ? `${Number(v.hasta.slice(0, 4)) + 1}-01-01` : v.desde)
  const [subida, setSubida] = useState('')
  const [error, setError] = useState<string | null>(null)

  const enviar = () => {
    const cod = !biblioteca ? null : (codigo === OTRO || (codigos.datos?.length ?? 0) === 0 ? otro : codigo).trim()
    const pct = numeroDe(subida)
    if (cod === '') { setError('Di con qué código queda en el despacho.'); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(desde)) { setError('Falta desde qué día vale.'); return }
    if (pct === null) { setError('La subida es un porcentaje, por ejemplo 2,5.'); return }
    setError(null)
    copiar(cod, desde, pct)
  }

  return (
    <Dialogo titulo={biblioteca ? 'Copiar al despacho' : 'Hacer la tabla nueva'} alCerrar={alCerrar}
      explicacion="Sale un borrador. No cambia ninguna nómina hasta que se mira y se activa."
      acciones={<><Boton onClick={alCerrar}>Cancelar</Boton><Boton variante="principal" data-prueba="conv-copiar-si" disabled={ocupado || (biblioteca && !codigos.datos)} onClick={enviar}>Hacer el borrador</Boton></>}>
      {biblioteca && (codigos.datos?.length ?? 0) > 0 && (
        <Campo etiqueta="Con qué código queda" ayuda="Elige el que ya tiene puesto tu gente para que le llegue esta tabla.">
          {(p) => <Selector {...p} valor={codigo} alCambiar={setCodigo}
            opciones={[{ valor: '', texto: 'Elige' }, ...codigos.datos!.map((c) => ({ valor: c.codigo, texto: `${c.codigo} · ${c.nombre}` })), { valor: OTRO, texto: 'Otro código' }]} />}
        </Campo>
      )}
      {biblioteca && (codigo === OTRO || codigos.datos?.length === 0) && (
        <Campo etiqueta="Código nuevo">{(p) => <Texto {...p} valor={otro} alCambiar={setOtro} />}</Campo>
      )}
      <Campo etiqueta="Vale desde">{(p) => <Fecha {...p} valor={desde} alCambiar={setDesde} />}</Campo>
      <Campo etiqueta="Suben todos los importes, en %" ayuda="Vacío: los mismos importes.">{(p) => <Texto {...p} inputMode="decimal" valor={subida} alCambiar={setSubida} />}</Campo>
      {codigos.error && <p role="alert">{codigos.error}</p>}
      <Mal mal={error ? [error] : mal} />
    </Dialogo>
  )
}

function Activar({ v, c, alcance, dudas, ocupado, mal, alCerrar, activar }: {
  v: Version; c: Comparacion; alcance: string; dudas: readonly string[]; ocupado: boolean; mal: readonly string[]; alCerrar: () => void; activar: () => void
}) {
  const [vistas, setVistas] = useState<ReadonlySet<string>>(new Set())
  return (
    <Dialogo titulo="Activar esta tabla" alCerrar={alCerrar}
      explicacion={`Vale para todas las empresas del despacho desde el ${fechaLarga(v.desde)}. ${alcance} ${fraseComparacion(c)}`}
      acciones={(
        <>
          <Boton onClick={alCerrar}>Cancelar</Boton>
          <Boton variante="principal" data-prueba="conv-activar-si" disabled={ocupado || vistas.size < dudas.length} onClick={activar}>Activar</Boton>
        </>
      )}>
      {dudas.length > 0 && (
        <fieldset className="lab-conv-dudas">
          <legend>Antes hay que mirar {dudas.length === 1 ? 'esta duda' : `estas ${dudas.length} dudas`}</legend>
          {dudas.map((d) => (
            <label key={d}>
              <input type="checkbox" className="s-lista-casilla" checked={vistas.has(d)} onChange={(e) => setVistas((s) => { const n = new Set(s); if (e.target.checked) n.add(d); else n.delete(d); return n })} />
              <span>{d}</span>
            </label>
          ))}
        </fieldset>
      )}
      <Mal mal={mal} />
    </Dialogo>
  )
}
