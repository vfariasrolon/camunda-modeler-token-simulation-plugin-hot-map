#!/usr/bin/env node
/**
 * Empaqueta la carpeta en un `.zip` listo para mandar a otra PC.
 *
 *   node empaquetar.mjs
 *
 * Deja `entorno-qwen.zip` en la raiz del repo, con esta carpeta DENTRO -al descomprimir sale
 * `entorno-qwen/` con el LEEME-PRIMERO.md dentro-, y lo comprueba al terminar: descomprime en
 * un temporal y verifica que los ficheros estan y que el paquete arranca.
 *
 * El `.zip` NO lleva ninguna clave: solo scripts y la guia. La clave la pide el instalador en
 * la maquina de destino.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const AQUI = dirname(fileURLToPath(import.meta.url));
const NOMBRE = basename(AQUI);
const RAIZ = dirname(AQUI);
const ZIP = join(RAIZ, `${NOMBRE}.zip`);

// Los ficheros que tienen que viajar. `probar.mjs` y `empaquetar.mjs` no: solo sirven para
// mantener el paquete, no para instalarlo en otra maquina.
const LLEVAN = ['LEEME-PRIMERO.md', 'ENTORNO-QWEN-DEEPSEEK.md', 'datos.mjs', 'instalar.mjs', 'verificar.mjs'];

if (!existsSync(join(AQUI, 'ENTORNO-QWEN-DEEPSEEK.md'))) {
  console.log('FALLO: falta ENTORNO-QWEN-DEEPSEEK.md en la carpeta.');
  process.exit(1);
}

for (const f of LLEVAN) {
  if (!existsSync(join(AQUI, f))) {
    console.log(`FALLO: falta ${f}`);
    process.exit(1);
  }
}

// 1. Que el paquete pase sus propias pruebas ANTES de empaquetarlo.
console.log('1. Pruebas del paquete');
try {
  const salida = execFileSync('node', [join(AQUI, 'probar.mjs')], { encoding: 'utf8' });
  const resumen = salida.trim().split('\n').pop();
  console.log(`   ${resumen}`);
  if (!resumen.includes('TODO PASA')) {
    console.log('FALLO: las pruebas no pasan. No empaqueto un zip roto.');
    process.exit(1);
  }
} catch (e) {
  console.log(`${e.stdout ?? ''}${e.stderr ?? ''}`);
  console.log('FALLO: las pruebas no pasan. No empaqueto un zip roto.');
  process.exit(1);
}

// 2. Comprobar que no se cuela ninguna clave.
console.log('');
console.log('2. Que no se cuele ninguna clave');
{
  const sospechosos = [];
  for (const f of LLEVAN) {
    const texto = execFileSync('cat', [join(AQUI, f)], { encoding: 'utf8' });
    for (const m of texto.matchAll(/sk-[A-Za-z0-9]{20,}/g)) sospechosos.push(`${f}: ${m[0].slice(0, 8)}...`);
  }
  if (sospechosos.length) {
    console.log('FALLO: hay una clave en un fichero que va a viajar:');
    for (const s of sospechosos) console.log(`   ${s}`);
    process.exit(1);
  }
  console.log('   ninguna');
}

// 3. Empaquetar. Se llama a `zip` desde la raiz del repo para que el arbol del zip empiece
//    por `entorno-qwen/`.
console.log('');
console.log('3. Empaquetando');
rmSync(ZIP, { force: true });
try {
  execFileSync('zip', ['-r', '-q', ZIP, NOMBRE, '-x', `*/probar.mjs`, `*/empaquetar.mjs`, `*/.DS_Store`], {
    cwd: RAIZ,
    stdio: 'inherit',
  });
} catch {
  console.log('FALLO: no pude ejecutar `zip`. Esta instalado?');
  process.exit(1);
}

// 4. Comprobar el zip DESCOMPRIMIDO, que es como lo va a ver la otra PC. Un zip que existe no
//    es un zip que sirve.
console.log('');
console.log('4. Comprobando el zip descomprimido');
const temporal = mkdtempSync(join(tmpdir(), 'verifica-zip-'));
try {
  execFileSync('unzip', ['-q', ZIP, '-d', temporal], { stdio: 'inherit' });
  const dentro = join(temporal, NOMBRE);
  const faltan = LLEVAN.filter((f) => !existsSync(join(dentro, f)));
  if (faltan.length) {
    console.log(`FALLO: falta dentro del zip: ${faltan.join(', ')}`);
    process.exit(1);
  }
  console.log('   estan todos los ficheros que deben viajar');
  // Y que el instalador del zip ARRANQUE de verdad, en una casa de mentira.
  const casa = mkdtempSync(join(tmpdir(), 'casa-zip-'));
  execFileSync('node', [join(dentro, 'instalar.mjs'), '--clave', 'sk-prueba'], {
    env: { ...process.env, HOME: casa },
    encoding: 'utf8',
  });
  execFileSync('node', [join(dentro, 'verificar.mjs')], { env: { ...process.env, HOME: casa }, encoding: 'utf8' });
  console.log('   y el instalador del zip funciona en una maquina limpia');
  rmSync(casa, { recursive: true, force: true });
} finally {
  rmSync(temporal, { recursive: true, force: true });
}

console.log('');
console.log(`Listo: ${ZIP}`);
console.log('');
console.log('Para usarlo en otra PC: descomprimir, y decirle al agente:');
console.log('  «lee LEEME-PRIMERO.md y ejecutalo»');
