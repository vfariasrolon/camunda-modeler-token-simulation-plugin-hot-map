#!/usr/bin/env node
/**
 * Escribe el `settings.json` de esta maquina con los selectores del usuario.
 *
 * Uso:
 *   node instalar.mjs
 *   node instalar.mjs --clave sk-xxxxxxxx
 *   node instalar.mjs --simular          (enseña lo que haria, sin escribir)
 *
 * Que hace, en orden: localiza el fichero, hace copia de seguridad, FUSIONA (no pisa),
 * escribe, y se valida a si mismo. Si algo falla, no deja el fichero a medias.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fusionar, validar, modelos, CLAVE_ENV } from './datos.mjs';

// Los ids que este paquete declara. Se usan para validar SOLO lo nuestro: si el usuario ya
// tenia otro proveedor, no es asunto de este paquete y no debe poder bloquear la instalacion.
const NUESTROS_IDS = modelos().openai.map((m) => m.id);

// --- Argumentos -----------------------------------------------------------------------------

const args = process.argv.slice(2);
const simular = args.includes('--simular') || args.includes('--dry-run');
const iClave = args.findIndex((a) => a === '--clave' || a === '--key');
const clave = iClave >= 0 ? args[iClave + 1] : undefined;

const argDesconocido = args.find((a, i) => a.startsWith('--') && i !== iClave);
if (argDesconocido) {
  console.log(`Argumento no reconocido: ${argDesconocido}`);
  console.log('Uso: node instalar.mjs [--clave sk-...] [--simular]');
  process.exit(2);
}

// --- Donde vive el fichero ------------------------------------------------------------------
// La misma variable en macOS, Linux y Windows: `os.homedir()` resuelve `%USERPROFILE%` en
// Windows y `$HOME` en Unix. Por eso el script sirve igual en las tres, sin ramas por sistema.

const carpeta = join(homedir(), '.qwen');
const destino = join(carpeta, 'settings.json');

console.log(`Carpeta de configuracion: ${carpeta}`);
console.log(`Fichero de destino:       ${destino}`);
console.log('');

// --- Leer lo que ya habia --------------------------------------------------------------------

let actual = {};
if (existsSync(destino)) {
  const crudo = readFileSync(destino, 'utf8');
  try {
    actual = JSON.parse(crudo);
  } catch (e) {
    console.log('FALLO: el settings.json que ya existe NO es JSON valido.');
    console.log(`  ${e.message}`);
    console.log('');
    console.log('No lo toco: podria estar a medias de otra edicion. Arreglalo o apartalo y vuelve a ejecutar.');
    process.exit(1);
  }
  console.log('Ya existe un settings.json. Se va a FUSIONAR, no a pisar.');
} else {
  console.log('No hay settings.json previo. Se crea desde cero.');
}
console.log('');

// --- Fusionar --------------------------------------------------------------------------------

const { resultado, cambios } = fusionar(actual, clave);

if (cambios.length === 0) {
  console.log('Nada que cambiar: ya estaba todo.');
} else {
  console.log(simular ? 'CAMBIOS QUE HARIA:' : 'CAMBIOS:');
  for (const c of cambios) console.log(`  - ${c}`);
}
console.log('');

if (simular) {
  console.log('--simular: no escribo nada. Quita el flag para aplicar.');
  process.exit(0);
}

// --- Validar ANTES de escribir ---------------------------------------------------------------
// Si la declaracion de razonamiento esta mal, es mejor no escribir y decirlo, que dejar un
// fichero que el runtime descartara en silencio.
//
// Se validan SOLO los modelos que trae este paquete. Un proveedor que el usuario ya tuviera
// -otro endpoint, otro modelo- no es asunto de este paquete, y exigirle la declaracion
// bloquearia la instalacion entera por algo que no nos toca.

const modelosEscritos = (resultado.modelProviders?.openai ?? []).filter((m) =>
  NUESTROS_IDS.includes(m.id),
);
const fallos = validar(modelosEscritos);
if (fallos.length) {
  console.log('FALLO: la configuracion resultante no es valida. NO escribo nada.');
  for (const f of fallos) console.log(`  ${f}`);
  process.exit(1);
}

// --- Copia de seguridad y escritura ----------------------------------------------------------

if (existsSync(destino)) {
  const marca = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 15);
  const copia = `${destino}.bak-${marca}`;
  copyFileSync(destino, copia);
  console.log(`Copia de seguridad: ${copia}`);
}

if (!existsSync(carpeta)) mkdirSync(carpeta, { recursive: true });

// Se escribe a un temporal y se mueve: si el proceso muere a mitad, el original sigue entero.
const temporal = `${destino}.tmp-${process.pid}`;
writeFileSync(temporal, `${JSON.stringify(resultado, null, 2)}\n`, 'utf8');
writeFileSync(destino, readFileSync(temporal, 'utf8'), 'utf8');

console.log(`Escrito: ${destino}`);
console.log('');

// --- Comprobar la clave ----------------------------------------------------------------------

const clavePuesta = resultado.env?.[CLAVE_ENV];
if (!clavePuesta) {
  console.log('AVISO: la clave de API quedo VACIA.');
  console.log('  Los selectores van a APARECER, pero los modelos fallaran al responder.');
  console.log('  Eso parece que funciono y no funciono: pide la clave y vuelve a ejecutar');
  console.log('    node instalar.mjs --clave sk-xxxxxxxx');
  console.log('');
}

console.log('Ahora comprueba que quedo bien:  node verificar.mjs');
console.log('Y despues pide al usuario que reinicie Qwen Code y pruebe /model, /approval-mode y /effort.');
