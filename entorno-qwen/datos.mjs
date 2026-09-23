// Los datos y la logica de FUSION. Lo comparten el instalador y el verificador, para que
// no puedan discrepar: si el instalador escribe algo que el verificador no espera, es un bug
// de un solo sitio.

export const CLAVE_ENV = 'DEEPSEEK_API_KEY';

// El perfil de razonamiento de DeepSeek. Se eligio leyendo el codigo del runtime: es el que
// se selecciona cuando el modelo es DeepSeek y su campo de apagado es `thinking`, que es lo
// que hace que se emita `reasoning_effort` plano. `openai-effort` es el generico de OpenAI.
const PERFIL = 'deepseek-openai';
const ESCALONES = ['low', 'medium', 'high', 'xhigh', 'max'];

// Los dos modelos que el usuario usa. `deepseek-v4-pro` razona fuerte y no tiene vision;
// `deepseek-flash` es el barato y SI tiene vision.
export function modelos(clave) {
  return {
    openai: [
      {
        id: 'deepseek-v4-pro',
        name: '[DeepSeek] deepseek-v4-pro (thinking max)',
        baseUrl: 'https://api.deepseek.com',
        envKey: CLAVE_ENV,
        capabilities: {
          reasoning: { profile: PERFIL, efforts: [...ESCALONES], defaultEffort: 'max' },
        },
        generationConfig: { contextWindowSize: 1000000 },
      },
      {
        id: 'deepseek-flash',
        name: '[DeepSeek] deepseek-flash (vision)',
        baseUrl: 'https://api.deepseek.com',
        envKey: CLAVE_ENV,
        capabilities: {
          vision: true,
          agent: true,
          reasoning: { profile: PERFIL, efforts: [...ESCALONES], defaultEffort: 'high' },
        },
        generationConfig: { contextWindowSize: 1000000 },
      },
    ],
  };
}

// El modelo con el que arranca cada sesion. `reasoningEffort` TIENE que ser un escalon, no
// "none": con "none" el selector muestra `low` y el usuario cree ir al minimo cuando en
// realidad va con el pensamiento encendido.
export const MODELO_ACTIVO = {
  name: 'deepseek-v4-pro',
  baseUrl: 'https://api.deepseek.com',
  reasoningEffort: 'high',
};

// `toolSearch` desactivado para DeepSeek: conserva cache de prefijo, y ToolSearch mete y saca
// esquemas de herramientas entre turnos, lo que cambia el prefijo y hace fallar el cache.
export const TOOLS = {
  approvalMode: 'auto',
  toolSearch: { enabled: false },
};

export const AUTH = { auth: { selectedType: 'openai' } };

// Une lo que ya habia con lo que traemos, sin pisar lo del usuario:
//
//   - Los modelos se AGREGAN si falta su id; uno existente se deja intacto.
//   - `tools`, `security` y `model` se RELLENAN clave a clave.
//   - `permissions` y todo lo demas NO se toca: no es asunto de este paquete.
//
// Devuelve tambien la lista de cambios, para poder decirle al usuario que se hizo.
export function fusionar(actual, clave) {
  const antes = JSON.parse(JSON.stringify(actual ?? {}));
  const salida = JSON.parse(JSON.stringify(actual ?? {}));
  const cambios = [];

  if (!salida.env) salida.env = {};
  if (!salida.env[CLAVE_ENV]) {
    salida.env[CLAVE_ENV] = clave ?? '';
    cambios.push(`env.${CLAVE_ENV} (${clave ? 'con la clave que pasaste' : 'VACIA: hay que rellenarla'})`);
  }

  salida.modelProviders = salida.modelProviders ?? {};
  const traidos = modelos(clave).openai;
  const existentes = salida.modelProviders.openai ?? [];
  // La identidad de un modelo es id + baseUrl: el mismo id contra otro endpoint es otro modelo.
  const llave = (m) => `${m.id}|${m.baseUrl ?? ''}`;
  const yaEstan = new Set(existentes.map(llave));

  for (const modelo of traidos) {
    if (yaEstan.has(llave(modelo))) {
      const puesto = existentes.find((m) => llave(m) === llave(modelo));
      // Si ya declara razonamiento, se deja como esta: puede tener otro subconjunto de
      // escalones elegido a proposito. Solo se anade cuando FALTA, que es justo el bug que
      // deja `/effort` vacio.
      if (puesto.capabilities?.reasoning === undefined) {
        puesto.capabilities = { ...puesto.capabilities, reasoning: modelo.capabilities.reasoning };
        cambios.push(`modelProviders.openai → ${modelo.id}: anadida capabilities.reasoning (sin esto /effort sale vacio)`);
      }
      continue;
    }
    existentes.push(modelo);
    cambios.push(`modelProviders.openai → ${modelo.id}: anadido`);
  }
  salida.modelProviders.openai = existentes;
  if (!salida.modelProviders.openai.length) delete salida.modelProviders.openai;

  salida.tools = salida.tools ?? {};
  for (const [k, v] of Object.entries(TOOLS)) {
    if (k === 'toolSearch') {
      // La guarda tiene que ser `!== false`, NO `!enabled`: con `!enabled` un `false` ya
      // escrito vuelve a contar como cambio y el instalador deja de ser idempotente.
      if (salida.tools.toolSearch?.enabled !== false) {
        salida.tools.toolSearch = { ...(salida.tools.toolSearch ?? {}), enabled: false };
        cambios.push('tools.toolSearch.enabled → false (mantiene el prefijo estable para el cache)');
      }
      continue;
    }
    if (salida.tools[k] === undefined) {
      salida.tools[k] = v;
      cambios.push(`tools.${k} → ${JSON.stringify(v)}`);
    }
  }

  salida.security = salida.security ?? {};
  if (salida.security.auth?.selectedType === undefined) {
    salida.security.auth = { ...(salida.security.auth ?? {}), ...AUTH.auth };
    cambios.push('security.auth.selectedType → openai');
  }

  salida.model = salida.model ?? {};
  if (salida.model.name === undefined) {
    salida.model.name = MODELO_ACTIVO.name;
    cambios.push(`model.name → ${MODELO_ACTIVO.name}`);
  }
  if (salida.model.baseUrl === undefined) {
    salida.model.baseUrl = MODELO_ACTIVO.baseUrl;
    cambios.push(`model.baseUrl → ${MODELO_ACTIVO.baseUrl}`);
  }
  // Este se CORRIGE aunque exista, porque un valor que no es escalon hace mentir al selector.
  const effort = salida.model.reasoningEffort;
  if (effort === undefined || !ESCALONES.includes(effort)) {
    salida.model.reasoningEffort = MODELO_ACTIVO.reasoningEffort;
    cambios.push(
      `model.reasoningEffort: ${JSON.stringify(effort)} → ${MODELO_ACTIVO.reasoningEffort}` +
        (effort !== undefined ? ' (un valor que no es escalon hace que /effort mienta)' : ''),
    );
  }

  salida.$version = salida.$version ?? 4;

  return { resultado: salida, cambios, antes };
}

// Las reglas del runtime para `capabilities.reasoning`, reproducidas. Si la declaracion esta
// mal formada, el runtime la DESCARTA sin avisar y el sintoma es un menu vacio. Por eso se
// comprueba aqui, antes de reiniciar.
const PERFILES_VALIDOS = [
  'openai-effort', 'openai-reasoning', 'deepseek-openai', 'dashscope-effort',
  'dashscope-thinking', 'qwen-chat-template', 'anthropic-manual', 'anthropic-adaptive',
  'deepseek-anthropic', 'gemini',
];

export function validar(modelosALaVez) {
  const fallos = [];
  for (const m of modelosALaVez) {
    const r = m.capabilities && m.capabilities.reasoning;
    if (!r) {
      fallos.push(`${m.id}: sin capabilities.reasoning -> /effort no ofrece escalones`);
      continue;
    }
    if (!PERFILES_VALIDOS.includes(r.profile)) {
      fallos.push(`${m.id}: profile invalido "${r.profile}"`);
    }
    if (!Array.isArray(r.efforts) || r.efforts.length === 0) {
      fallos.push(`${m.id}: efforts ausente o vacio`);
    } else {
      for (const e of r.efforts) if (!ESCALONES.includes(e)) fallos.push(`${m.id}: escalon invalido "${e}"`);
      if (new Set(r.efforts).size !== r.efforts.length) fallos.push(`${m.id}: efforts trae repetidos`);
    }
    if (r.defaultEffort === undefined) fallos.push(`${m.id}: falta defaultEffort`);
    else if (!ESCALONES.includes(r.defaultEffort)) fallos.push(`${m.id}: defaultEffort invalido "${r.defaultEffort}"`);
    else if (Array.isArray(r.efforts) && !r.efforts.includes(r.defaultEffort)) {
      fallos.push(`${m.id}: defaultEffort "${r.defaultEffort}" fuera del subconjunto`);
    }
  }
  return fallos;
}

export { ESCALONES, PERFIL };
