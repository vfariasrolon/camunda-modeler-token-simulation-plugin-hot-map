// Valida que un settings.json de Qwen Code declare bien `capabilities.reasoning`,
// que es lo unico que hace aparecer el selector de pensamiento (`/effort`).
//
// Por que existe: el error tipico es escribir los modelos, ver `/model` poblado y dar
// por hecho que `/effort` tambien sale. No sale. Y si la declaracion esta mal formada,
// el runtime la descarta en silencio y el sintoma es el mismo: un menu vacio. Esto lo
// detecta ANTES de reiniciar.
//
// Uso:  node verificacion/valida-reasoning.mjs [ruta/al/settings.json]
// Sin argumento usa ~/.qwen/settings.json

import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

// Los perfiles que el runtime acepta. Uno que no este aqui se descarta entero.
const PERFILES = [
  'openai-effort',
  'openai-reasoning',
  'deepseek-openai',
  'dashscope-effort',
  'dashscope-thinking',
  'qwen-chat-template',
  'anthropic-manual',
  'anthropic-adaptive',
  'deepseek-anthropic',
  'gemini',
];

// La escalera completa. `efforts` es un subconjunto de esta lista.
const ESCALONES = ['low', 'medium', 'high', 'xhigh', 'max'];

export function validar(modelos) {
  const fallos = [];
  for (const modelo of modelos) {
    const r = modelo.capabilities && modelo.capabilities.reasoning;
    if (!r) {
      fallos.push(`${modelo.id}: sin capabilities.reasoning -> /effort no ofrece escalones`);
      continue;
    }
    if (!PERFILES.includes(r.profile)) {
      fallos.push(`${modelo.id}: profile invalido "${r.profile}"`);
    }
    if (!Array.isArray(r.efforts) || r.efforts.length === 0) {
      fallos.push(`${modelo.id}: efforts ausente o vacio`);
    } else {
      for (const escalon of r.efforts) {
        if (!ESCALONES.includes(escalon)) {
          fallos.push(`${modelo.id}: escalon invalido "${escalon}"`);
        }
      }
      if (new Set(r.efforts).size !== r.efforts.length) {
        fallos.push(`${modelo.id}: efforts trae repetidos`);
      }
    }
    // Un default fuera del subconjunto invalida la declaracion entera, no solo el default.
    if (r.defaultEffort === undefined) {
      fallos.push(`${modelo.id}: falta defaultEffort`);
    } else if (!ESCALONES.includes(r.defaultEffort)) {
      fallos.push(`${modelo.id}: defaultEffort invalido "${r.defaultEffort}"`);
    } else if (Array.isArray(r.efforts) && !r.efforts.includes(r.defaultEffort)) {
      fallos.push(`${modelo.id}: defaultEffort "${r.defaultEffort}" fuera del subconjunto`);
    }
  }
  return fallos;
}

const ruta = process.argv[2] ?? join(homedir(), '.qwen', 'settings.json');
let datos;

try {
  datos = JSON.parse(readFileSync(ruta, 'utf8'));
} catch (e) {
  console.log(`FALLO: no pude leer ${ruta} como JSON: ${e.message}`);
  process.exit(1);
}

const modelos = Object.values(datos.modelProviders ?? {}).flat();
if (modelos.length === 0) {
  console.log('FALLO: modelProviders esta vacio -> /model sale vacio');
  process.exit(1);
}

const fallos = validar(modelos);
if (fallos.length) {
  console.log('FALLO');
  for (const f of fallos) console.log(`  ${f}`);
  process.exit(1);
}

console.log(`OK: los ${modelos.length} modelos declaran escalones validos`);
for (const m of modelos) {
  const r = m.capabilities.reasoning;
  console.log(`  ${m.id}: ${r.profile} [${r.efforts.join(', ')}] default=${r.defaultEffort}`);
}
if (datos.model?.reasoningEffort !== undefined) {
  console.log(`  modelo activo: ${datos.model.name} effort=${datos.model.reasoningEffort}`);
}
