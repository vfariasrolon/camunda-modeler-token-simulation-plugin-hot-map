# Lee esto y ejecútalo. No describas, no resumas: IMPLEMENTA.

Eres un agente de Qwen Code en una máquina nueva. Esta carpeta trae todo lo necesario para
dejar los selectores de esta máquina iguales a los de la máquina de origen: **modelo**,
**modo de aprobación**, **pensamiento** y **auth**.

**Tu trabajo es UNO:** dejar `settings.json` escrito, fusionado y verificado. Nada más.

> Si has recibido esto como un `.zip`, ya está descomprimido: esta carpeta contiene el
> instalador, la guía larga y los datos. Todo lo demás es automático.

---

## Paso 1 — Ejecuta el instalador

```bash
node instalar.mjs
```

**En Windows (PowerShell):** `node instalar.mjs` (es igual, `node` funciona en los dos).

El instalador:

1. Localiza tu `settings.json` (en macOS/Linux `~/.qwen/`, en Windows
   `%USERPROFILE%\.qwen\`).
2. Hace copia de seguridad antes de tocar nada.
3. Fusiona solo lo que falta: **no pisa** lo que ya tuvieras.
4. Te avisa si falta la clave de API.
5. Se valida a sí mismo al terminar.

**Si el instalador dice que falta la clave**, no la inventes: pídesela al usuario y vuelve a
ejecutarlo así:

```bash
node instalar.mjs --clave sk-xxxxxxxx
```

Sin clave, los selectores **aparecen** pero los modelos **fallan al responder**. Eso es peor
que no hacer nada, porque parece que funcionó. No lo dejes a medias.

---

## Paso 2 — Comprueba que de verdad quedó

```bash
node verificar.mjs
```

Tiene que imprimir `OK`. Si imprime `FALLO`, para y mira el motivo que da: cada línea dice qué
modelo y qué campo está mal.

Este paso **no es opcional**. El error típico de esta configuración es que el runtime **descarta
en silencio** una declaración mal formada, y el síntoma es un menú vacío. El verificador
reproduce las reglas del runtime para que eso se vea **ahora** y no después de reiniciar.

---

## Paso 3 — Dilo con estas palabras

*"Reinicia Qwen Code (`/exit` y volver a abrir). Los selectores `/model`, `/approval-mode` y
`/effort` ya estarán poblados en todos los chats."*

**Por qué hay que reiniciar:** `modelProviders` se relee en caliente, pero `tools` y
`tools.toolSearch` **se leen al arrancar**. Hasta que no se reinicie, el modo no cambia.

---

## Paso 4 — Que el usuario compruebe los cuatro selectores

1. `/model` → tienen que aparecer **los dos** modelos.
2. `/approval-mode` sin argumentos → el **selector**, con el modo actual marcado.
3. `/effort` sin argumentos → el **selector de pensamiento** con los cinco escalones. Si sale
   vacío, falta `capabilities.reasoning` en esa entrada del modelo.
4. `/auth` → el proveedor y la clave.

---

## Qué hay en esta carpeta

| Fichero | Para qué |
| --- | --- |
| `LEEME-PRIMERO.md` | Esto. La orden y los pasos. |
| `instalar.mjs` | Escribe y fusiona el `settings.json`. Todo lo demás es automático. |
| `verificar.mjs` | Comprueba que quedó bien. Reproduce las reglas del runtime. |
| `datos.mjs` | Los datos (modelos, escalones) y la lógica de fusión. Lo comparten los dos anteriores. |
| `ENTORNO-QWEN-DEEPSEEK.md` | La guía larga: por qué cada clave, qué selector depende de qué, y los errores ya cometidos. **Léela si algo no cuadra**, no antes de ejecutar. |

---

## Si estás MANTENIENDO esto, no instalándolo

Dos comandos más, que **no** viajan en el zip:

```bash
node probar.mjs        # 41 comprobaciones contra HOMEs de mentira
node empaquetar.mjs    # corre lo anterior y genera entorno-qwen.zip
```

`probar.mjs` monta máquinas falsas —una virgen, otra ya configurada con otro proveedor, una
con el JSON roto, una sin clave— y comprueba que en cada una el instalador hace lo que promete:
escribir sin pisar, o negarse sin tocar nada. Incluye **pruebas negativas**: se inyecta el fallo
y se comprueba que se detecta. Un test que pasa con y sin el bug no prueba nada.

`empaquetar.mjs` **no genera el zip si las pruebas no pasan**, y después lo descomprime en un
temporal para comprobar que el instalador de dentro arranca. Un zip que existe no es un zip que
sirve.

> Si editas `ENTORNO-QWEN-DEEPSEEK.md` en la raíz del repo, cópialo aquí antes de empaquetar:
> esta carpeta tiene su propia copia, y es la que viaja.

---

## Lo que NO debes hacer

- **No inventes la clave de API.** Se pide o se deja vacía y se avisa.
- **No pises** el `settings.json` que ya existía. El instalador fusiona; respétalo.
- **No añadas reglas de permisos ni de git.** Nadie las pidió, y ya hubo que corregir esa
  desviación una vez. Esta configuración es **solo** para los selectores.
- **No prometas un botón nuevo en la interfaz.** Los selectores ya existen y son fijos; lo que
  esta configuración hace es **poblarlos**.
- **No des el trabajo por hecho sin ejecutar `verificar.mjs`.** Sin esa comprobación no sabes si
  funcionó.
