#!/usr/bin/env node
/**
 * Comprueba que el `settings.json` de esta maquina deja los selectores poblados.
 *
 * Uso:
 *   node verificar.mjs
 *   node verificar.mjs /ruta/a/otro/settings.json
 *
 * Reproduce las reglas del runtime para `capabilities.reasoning`. Eso importa porque el
 * runtime DESCARTA en silencio una declaracion mal formada, y el sintoma es identico a no
 * haberla escrito: un menu vacio. Sin esta comprobacion no se sabe si funciono hasta despues
 * de reiniciar.
 */
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { validar, modelos, ESCALONES } from './datos.mjs';

const destino = process.argv[2] ?? join(homedir(), '.qwen', 'settings.json');

if (!existsSync(destino)) {
  console.log(`FALLO: no existe ${destino}`);
  console.log('  Ejecuta primero:  node instalar.mjs');
  process.exit(1);
}

let datos;
try {
  datos = JSON.parse(readFileSync(destino, 'utf8'));
} catch (e) {
  console.log(`FALLO: ${destino} no es JSON valido: ${e.message}`);
  process.exit(1);
}

const fallos = [];

// 1. Los modelos. Sin esto, `/model` sale vacio.
//
// Un `null` en el array no se ignora: si el fichero trae un hueco, `modelProviders` esta mal
// escrito y hay que decirlo, no reventar con un TypeError sin mensaje.
const crudos = Object.values(datos.modelProviders ?? {}).flat();
const huecos = crudos.filter((m) => m === null || typeof m !== 'object').length;
if (huecos > 0) {
  fallos.push(`modelProviders trae ${huecos} entrada(s) vacia(s) (null) -> el fichero esta mal formado`);
}
const todos = crudos.filter((m) => m !== null && typeof m === 'object');
if (todos.length === 0) {
  fallos.push('modelProviders esta vacio -> /model sale vacio');
}

// 2. La declaracion de razonamiento. Sin esto, `/effort` sale vacio.
//
// Se comprueban SOLO los modelos que trae este paquete. Si esta maquina ya tenia otro
// proveedor -otro endpoint, otro modelo-, no es asunto de este paquete: avisar de el seria
// ruido y, peor, un falso FALLO que haria creer que la instalacion no sirvio.
const NUESTROS_IDS = modelos().openai.map((m) => m.id);
const nuestros = todos.filter((m) => NUESTROS_IDS.includes(m.id));
for (const id of NUESTROS_IDS) {
  if (!nuestros.some((m) => m.id === id)) fallos.push(`${id}: no esta declarado -> no aparece en /model`);
}
fallos.push(...validar(nuestros));
if (todos.length > nuestros.length) {
  console.log(`(esta maquina tiene ${todos.length - nuestros.length} modelo(s) de otros proveedores; no se tocan)`);
  console.log('');
}

// 3. El modo de aprobacion.
if (!datos.tools?.approvalMode) {
  fallos.push('falta tools.approvalMode -> cada sesion nueva arranca en el modo de fabrica');
}

// 4. El escalon del modelo activo. Un valor que no es escalon hace MENTIR a /effort: muestra
//    el escalon mas cercano que si existe.
const effort = datos.model?.reasoningEffort;
if (effort !== undefined && !ESCALONES.includes(effort)) {
  fallos.push(
    `model.reasoningEffort = ${JSON.stringify(effort)} no es un escalon valido ` +
      `(${ESCALONES.join('/')}) -> /effort lo mostrara como el mas cercano`,
  );
}

// 5. La clave. Sin ella, los selectores aparecen pero los modelos fallan al responder: el
//    sintoma enganoso de "parece que funciono".
const claves = Object.keys(datos.env ?? {}).filter((k) => /API_KEY$/.test(k));
if (claves.length === 0) {
  fallos.push('no hay ninguna clave de API en env -> los modelos fallaran al responder');
} else {
  for (const k of claves) if (!datos.env[k]) fallos.push(`env.${k} esta VACIA -> los modelos fallaran al responder`);
}

if (fallos.length) {
  console.log('FALLO');
  for (const f of fallos) console.log(`  ${f}`);
  console.log('');
  console.log('Cada linea dice que campo esta mal. Corrigelo y vuelve a ejecutar.');
  process.exit(1);
}

console.log('OK: los selectores quedaran poblados');
for (const m of nuestros) {
  const r = m.capabilities.reasoning;
  console.log(`  ${m.id}: ${r.profile} [${r.efforts.join(', ')}] default=${r.defaultEffort}`);
}
console.log(`  modelo activo: ${datos.model?.name} effort=${effort}`);
console.log(`  approvalMode: ${datos.tools.approvalMode}`);
console.log(`  toolSearch: ${JSON.stringify(datos.tools.toolSearch ?? 'no declarado')}`);
console.log('');
console.log('Pide al usuario que reinicie Qwen Code y pruebe /model, /approval-mode y /effort.');
