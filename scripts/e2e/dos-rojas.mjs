#!/usr/bin/env node
// scripts/e2e/dos-rojas.mjs
//
// W12 · Regla T6 (29/10): un solo push a staging por paso; si la e2e de una rama
// sale en rojo dos veces seguidas, la sesión para y avisa: no hay un tercer
// intento. Del 17 al 29/10, 9 de las 103 ramas con push encadenaron 3 o más
// e2e en rojo (hasta 5: i01c-trimestre y v03-e2), cada una con su build, su
// carril y sus minutos de staging.
//
// La mira el primer job de e2e-staging-conta (plan), SOLO en un PUSH: si las
// dos últimas e2e acabadas de la rama (push o a mano, sin contar las
// canceladas) salieron en rojo, esta para enseguida y dice qué hacer.
//
// W13 (10/12) · Lo que la desbloquea es una e2e lanzada a mano (Run workflow),
// con o sin «Como un push»: a mano nunca se frena, y si sale en verde cuenta
// como la última y la racha se rompe. Antes también frenaba la de «como_push»
// a mano (run 48604997239), y Julio tuvo que desbloquear la b31 lanzando la
// carpeta de la zona en «pruebas» (run 48607288201).
//
// Y una «roja» es una e2e que CORRIÓ pruebas y salió en rojo. Un run que paró en
// plan sin correr ni una (la entera negada sin «e2e-entera», run 48602340684, o
// el propio guardián, run 48604997239) acaba en «failure» pero no es una e2e
// roja: no cuenta. Se mira con los jobs del run (API REST): corrió pruebas si
// algún «trozo» llegó a acabar en verde o en rojo, no «skipped» ni cancelado.

import { execFileSync } from 'node:child_process'

/** ¿Corrió pruebas? Algún trozo acabó en verde o en rojo (no skipped, no cancelado). */
export function corrioPruebas(jobs) {
  return (jobs ?? []).some((j) => /^trozo\b/.test(j.name ?? '') && (j.conclusion === 'success' || j.conclusion === 'failure'))
}

/**
 * ¿Para? Con las e2e de la rama, de la más nueva a la más vieja, sin la de ahora.
 * `jobsDe(id)` da los jobs de un run; solo se pide para los que acabaron en rojo.
 */
export function decidir(runs, actual, jobsDe = () => [{ name: 'trozo 1/1', conclusion: 'failure' }]) {
  const cuentan = []
  for (const r of runs) {
    if (r.id === actual || r.status !== 'completed') continue
    if (r.conclusion === 'success') cuentan.push(r)
    else if (r.conclusion === 'failure' && corrioPruebas(jobsDe(r.id))) cuentan.push(r)
    if (cuentan.length === 2) break
  }
  const [a, b] = cuentan
  if (a?.conclusion === 'failure' && b?.conclusion === 'failure') return { para: true, rojas: [a, b] }
  return { para: false, rojas: [] }
}

/** Qué ha pasado, dónde y qué hacer. */
export function mensaje(rama, rojas, servidor, repo) {
  const enlaces = rojas.map((r) => `${servidor}/${repo}/actions/runs/${r.id}`).join(' y ')
  return `Las dos últimas e2e de la rama «${rama}» salieron en rojo: esta no corre (regla T6: no hay un tercer intento). `
    + `Dónde: ${enlaces}. `
    + `Qué hacer: para y avisa a Julio con los dos enlaces y lo que has visto en ellos. `
    + `Para desbloquear la rama: lánzala a mano (Run workflow) con la rama y "Como un push" marcado; si sale en verde, los push vuelven a correr.`
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const repo = process.env.GITHUB_REPOSITORY, rama = process.env.GITHUB_REF_NAME, actual = Number(process.env.GITHUB_RUN_ID)
  const salida = execFileSync('gh', ['api', `repos/${repo}/actions/workflows/e2e-staging-conta.yml/runs?branch=${encodeURIComponent(rama)}&per_page=20`,
    '-q', '.workflow_runs | map({id, status, conclusion, event}) | map(select(.event == "push" or .event == "workflow_dispatch"))'], { encoding: 'utf8' })
  const jobsDe = (id) => JSON.parse(execFileSync('gh', ['api', `repos/${repo}/actions/runs/${id}/jobs?per_page=100`,
    '-q', '.jobs | map({name, conclusion})'], { encoding: 'utf8' }))
  const r = decidir(JSON.parse(salida), actual, jobsDe)
  if (r.para) { console.log(`::error::${mensaje(rama, r.rojas, process.env.GITHUB_SERVER_URL, repo)}`); process.exit(1) }
  console.log(`La rama «${rama}» no lleva dos e2e seguidas en rojo (de las que corrieron pruebas): sigue.`)
}
