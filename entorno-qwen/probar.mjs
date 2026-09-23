#!/usr/bin/env node
/**
 * Prueba el paquete contra HOMEs de mentira, sin tocar el de verdad.
 *
 *   node probar.mjs
 *
 * Por que existe: el instalador FUSIONA, y una fusion mal hecha es silenciosa -el usuario se
 * entera cuando ya perdio su configuracion-. Esto reproduce los escenarios incomodos -maquina
 * virgen, maquina ya configurada, JSON corrupto, sin clave- y comprueba que en cada uno hace
 * lo que promete: escribir sin pisar, o negarse sin tocar nada.
 *
 * Incluye pruebas NEGATIVAS: se inyecta el fallo y se comprueba que el paquete lo DETECTA. Un
 * test que pasa con y sin el bug no prueba nada.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = '/tmp/pruebas-entorno-qwen';

let comprobaciones = 0;
let fallos = 0;

function comprobar(descripcion, condicion) {
  comprobaciones++;
  if (condicion) {
    console.log(`  OK    ${descripcion}`);
  } else {
    fallos++;
    console.log(`  FALLO ${descripcion}`);
  }
}

// Corre un script del paquete con un HOME falso. Devuelve salida y codigo, sin lanzar.
function correr(script, casa, extra = []) {
  try {
    const salida = execFileSync('node', [join(AQUI, script), ...extra], {
      encoding: 'utf8',
      env: { ...process.env, HOME: casa },
    });
    return { salida, codigo: 0 };
  } catch (e) {
    return { salida: `${e.stdout ?? ''}${e.stderr ?? ''}`, codigo: e.status ?? 1 };
  }
}

function casaLimpia(nombre) {
  const casa = join(RAIZ, nombre);
  rmSync(casa, { recursive: true, force: true });
  mkdirSync(join(casa, '.qwen'), { recursive: true });
  return casa;
}

function leer(casa) {
  return JSON.parse(readFileSync(join(casa, '.qwen', 'settings.json'), 'utf8'));
}

function escribir(casa, contenido) {
  writeFileSync(join(casa, '.qwen', 'settings.json'), contenido, 'utf8');
}

rmSync(RAIZ, { recursive: true, force: true });

// --- 1. Maquina virgen -----------------------------------------------------------------------

console.log('1. Maquina virgen (no hay settings.json)');
{
  const casa = casaLimpia('virgen');
  const { codigo } = correr('instalar.mjs', casa, ['--clave', 'sk-prueba']);
  comprobar('instalar termina bien', codigo === 0);

  const { salida, codigo: c2 } = correr('verificar.mjs', casa);
  comprobar('verificar termina bien', c2 === 0);
  comprobar('dice OK', salida.includes('OK'));

  const d = leer(casa);
  comprobar('los dos modelos quedaron declarados', d.modelProviders.openai.length === 2);
  comprobar('v4-pro con escalones', d.modelProviders.openai[0].capabilities?.reasoning?.efforts?.length === 5);
  comprobar('toolSearch desactivado', d.tools.toolSearch.enabled === false);
  comprobar('approvalMode puesto', d.tools.approvalMode === 'auto');
  comprobar('effort es un escalon', d.model.reasoningEffort === 'high');
}

// --- 2. Maquina ya configurada: lo importante es que NO pise --------------------------------

console.log('');
console.log('2. Maquina ya configurada (la fusion no puede pisar nada)');
{
  const casa = casaLimpia('ocupada');
  const previo = {
    env: { DEEPSEEK_API_KEY: 'sk-la-de-antes' },
    modelProviders: {
      openai: [{ id: 'deepseek-flash', name: 'nombre propio', baseUrl: 'https://api.deepseek.com', envKey: 'DEEPSEEK_API_KEY' }],
      anthropic: [{ id: 'claude-x', name: 'otro proveedor' }],
    },
    tools: { approvalMode: 'plan' },
    permissions: { allow: ['Read'], deny: ['Bash(sudo *)'] },
    ui: { statusLine: { type: 'preset' } },
    model: { name: 'deepseek-flash', reasoningEffort: 'none' },
    $version: 4,
  };
  escribir(casa, JSON.stringify(previo, null, 2));

  const { codigo } = correr('instalar.mjs', casa);
  comprobar('instalar termina bien', codigo === 0);

  const d = leer(casa);
  comprobar('la clave que ya tenia NO se pisa', d.env.DEEPSEEK_API_KEY === 'sk-la-de-antes');
  comprobar('el proveedor ajeno sigue', d.modelProviders.anthropic[0].id === 'claude-x');
  comprobar('el approvalMode elegido se respeta', d.tools.approvalMode === 'plan');
  comprobar('permissions intactos', JSON.stringify(d.permissions) === JSON.stringify(previo.permissions));
  comprobar('ui intacta', d.ui.statusLine.type === 'preset');
  comprobar('el nombre propio del modelo se conserva', d.modelProviders.openai.find((m) => m.id === 'deepseek-flash').name === 'nombre propio');
  comprobar('al modelo que ya estaba se le ANADE reasoning', d.modelProviders.openai.find((m) => m.id === 'deepseek-flash').capabilities?.reasoning?.profile === 'deepseek-openai');
  comprobar('v4-pro se anade', !!d.modelProviders.openai.find((m) => m.id === 'deepseek-v4-pro'));
  comprobar('el effort no-escalon se CORRIGE', d.model.reasoningEffort === 'high');

  const copias = readdirSync(join(casa, '.qwen')).filter((f) => f.includes('.bak-'));
  comprobar('deja copia de seguridad', copias.length === 1);

  const { salida } = correr('verificar.mjs', casa);
  comprobar('verificar NO se queja del proveedor ajeno', !salida.includes('claude-x'));
  comprobar('verificar dice OK', salida.includes('OK'));
}

// --- 3. Idempotencia: correrlo dos veces no debe cambiar nada -------------------------------

console.log('');
console.log('3. Idempotencia (correrlo otra vez no cambia nada)');
{
  const casa = join(RAIZ, 'ocupada');
  const antes = readFileSync(join(casa, '.qwen', 'settings.json'), 'utf8');
  const { salida } = correr('instalar.mjs', casa);
  comprobar('avisa que no hay nada que cambiar', salida.includes('Nada que cambiar'));
  const despues = readFileSync(join(casa, '.qwen', 'settings.json'), 'utf8');
  comprobar('el fichero queda identico', antes === despues);
}

// --- 4. JSON corrupto: debe negarse y NO tocar el fichero -----------------------------------

console.log('');
console.log('4. JSON corrupto (se niega sin tocar el fichero)');
{
  const casa = casaLimpia('corrupto');
  escribir(casa, '{ "env": { roto');
  const { salida, codigo } = correr('instalar.mjs', casa);
  comprobar('sale con error', codigo === 1);
  comprobar('explica que el JSON no vale', salida.includes('NO es JSON valido'));
  comprobar('el fichero sigue igual', readFileSync(join(casa, '.qwen', 'settings.json'), 'utf8') === '{ "env": { roto');
  comprobar('no dejo copia a medias', readdirSync(join(casa, '.qwen')).length === 1);
}

// --- 5. Sin clave: escribe pero AVISA, y verificar lo marca como fallo ----------------------

console.log('');
console.log('5. Sin clave (avisa, y verificar lo detecta)');
{
  const casa = casaLimpia('sin-clave');
  const { salida, codigo } = correr('instalar.mjs', casa);
  comprobar('instalar no revienta', codigo === 0);
  comprobar('avisa de que la clave quedo vacia', salida.includes('quedo VACIA'));
  comprobar('explica el sintoma enganoso', salida.includes('fallaran al responder'));

  const { salida: s2, codigo: c2 } = correr('verificar.mjs', casa);
  comprobar('verificar FALLA', c2 === 1);
  comprobar('dice por que', s2.includes('VACIA'));
}

// --- 6. Pruebas NEGATIVAS: se inyecta el fallo y debe DETECTARSE -----------------------------

console.log('');
console.log('6. Pruebas negativas (el fallo inyectado tiene que detectarse)');
{
  // Se monta una casa propia en vez de reutilizar la de la prueba 2: las mutaciones de la
  // prueba 6 se hacen sobre esta base, y compartirla hacia que las pruebas se pisaran entre
  // si -el `defaultEffort` que la 6 mutaba ya venia mutado por una corrida anterior-.
  const base = casaLimpia('base-negativas');
  correr('instalar.mjs', base, ['--clave', 'sk-prueba']);

  const neg = (nombre, mutar) => {
    const casa = join(RAIZ, nombre);
    // Se copia el CONTENIDO de `.qwen`, no la carpeta: copiarla dejaria
    // `neg-*/.qwen/.qwen/settings.json` y la prueba miraria un fichero que no existe.
    mkdirSync(join(casa, '.qwen'), { recursive: true });
    cpSync(join(base, '.qwen', 'settings.json'), join(casa, '.qwen', 'settings.json'));
    const d = leer(casa);
    mutar(d);
    escribir(casa, JSON.stringify(d, null, 2));
    return correr('verificar.mjs', casa);
  };

  const r1 = neg('neg-efforts', (d) => {
    d.modelProviders.openai[0].capabilities.reasoning.efforts = ['low', 'high'];
  });
  comprobar('detecta defaultEffort fuera del subconjunto', r1.codigo === 1 && r1.salida.includes('fuera del subconjunto'));

  const r2 = neg('neg-profile', (d) => {
    d.modelProviders.openai[0].capabilities.reasoning.profile = 'inventado';
  });
  comprobar('detecta un profile que no existe', r2.codigo === 1 && r2.salida.includes('profile invalido'));

  const r3 = neg('neg-sin-reasoning', (d) => {
    delete d.modelProviders.openai[1].capabilities.reasoning;
  });
  comprobar('detecta un modelo sin declarar razonamiento', r3.codigo === 1 && r3.salida.includes('no ofrece escalones'));

  const r4 = neg('neg-effort-none', (d) => {
    d.model.reasoningEffort = 'none';
  });
  comprobar('detecta un effort que no es escalon', r4.codigo === 1 && r4.salida.includes('no es un escalon valido'));

  const r5 = neg('neg-sin-modelos', (d) => {
    delete d.modelProviders.openai[1];
  });
  comprobar('detecta que falta un modelo', r5.codigo === 1 && r5.salida.includes('no esta declarado'));

  const r6 = neg('neg-sin-tools', (d) => {
    delete d.tools.approvalMode;
  });
  comprobar('detecta que falta approvalMode', r6.codigo === 1 && r6.salida.includes('approvalMode'));

  // Un hueco `null` en el array: antes reventaba con un TypeError sin mensaje en vez de
  // decir que el fichero esta mal formado.
  const r7 = neg('neg-hueco', (d) => {
    d.modelProviders.openai.push(null);
  });
  comprobar('detecta un hueco null sin reventar', r7.codigo === 1 && r7.salida.includes('vacia(s)'));

  // Un subconjunto de escalones elegido a proposito NO se pisa: es configuracion del usuario.
  const r8 = neg('neg-subconjunto-propio', (d) => {
    d.modelProviders.openai[0].capabilities.reasoning.efforts = ['low', 'medium', 'high'];
    d.modelProviders.openai[0].capabilities.reasoning.defaultEffort = 'medium';
  });
  comprobar('acepta un subconjunto propio y valido', r8.codigo === 0);
}

// --- 7. El paquete no debe traer ninguna clave real -------------------------------------------
console.log('');
console.log('7. El paquete no filtra ninguna clave');
{
  const sospechosos = [];
  for (const f of readdirSync(AQUI)) {
    if (!/\.(mjs|md)$/.test(f)) continue;
    const texto = readFileSync(join(AQUI, f), 'utf8');
    // Una clave de verdad es `sk-` seguido de muchos caracteres. Las de ejemplo son cortas.
    for (const m of texto.matchAll(/sk-[A-Za-z0-9]{20,}/g)) sospechosos.push(`${f}: ${m[0].slice(0, 8)}...`);
  }
  comprobar('ningun fichero del paquete trae una clave real', sospechosos.length === 0);
  if (sospechosos.length) for (const s of sospechosos) console.log(`        ${s}`);
}

// --- Resumen ----------------------------------------------------------------------------------

console.log('');
console.log(`${comprobaciones} comprobaciones · ${fallos === 0 ? 'TODO PASA' : `${fallos} FALLOS`}`);
rmSync(RAIZ, { recursive: true, force: true });
process.exit(fallos === 0 ? 0 : 1);
