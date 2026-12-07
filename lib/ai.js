'use strict';
const fsp = require('fs').promises;
const path = require('path');
const { P, home, exists, dirSize, childrenSizes, run } = require('./util');

const j = (...a) => path.join(...a);
const env = process.env;

function tagFor(name) {
  const n = name.toLowerCase();
  if (/model|blobs|hub|gguf|safetensors|checkpoint|lora|weights|\.bin$|\.gguf$/.test(n)) return 'MODELOS';
  if (/cache|gpucache|cacheddata|code cache|dawn|shader|tmp|temp/.test(n)) return 'CACHE';
  if (/log/.test(n)) return 'LOGS';
  if (/project|session|history|conversation|chat|todos|transcript/.test(n)) return 'HISTÓRICO';
  if (/extension/.test(n)) return 'EXTENSÕES';
  if (/program|app-|resources|\.exe$/.test(n)) return 'APP';
  return 'DADOS';
}

const aiTools = [
  { id: 'ollama', name: 'Ollama', icon: '🦙', kind: 'models', paths: () => [env.OLLAMA_MODELS || j(home, '.ollama', 'models'), j(P.LOCALAPPDATA, 'Ollama'), j(P.LOCALAPPDATA, 'Programs', 'Ollama')], note: 'Remova modelos com "ollama rm" para não deixar blobs órfãos.' },
  { id: 'lmstudio', name: 'LM Studio', icon: '🧪', kind: 'models', paths: () => [j(home, '.lmstudio'), j(home, '.cache', 'lm-studio'), j(P.APPDATA, 'LM Studio'), j(P.LOCALAPPDATA, 'Programs', 'LM Studio')], note: 'Modelos ficam em .lmstudio\\models.' },
  { id: 'huggingface', name: 'Hugging Face', icon: '🤗', kind: 'models', paths: () => [env.HF_HOME || j(home, '.cache', 'huggingface')], note: 'Modelos e datasets baixados por transformers/diffusers. São baixados de novo quando usados.' },
  { id: 'torch', name: 'PyTorch / Whisper', icon: '🔥', kind: 'models', paths: () => [j(home, '.cache', 'torch'), j(home, '.cache', 'whisper')], note: 'Pesos baixados automaticamente; podem ser baixados de novo.' },
  { id: 'gpt4all', name: 'GPT4All', icon: '🧠', kind: 'models', paths: () => [j(P.LOCALAPPDATA, 'nomic.ai', 'GPT4All'), j(P.APPDATA, 'nomic.ai')] },
  { id: 'jan', name: 'Jan', icon: '👋', kind: 'models', paths: () => [j(home, 'jan'), j(P.APPDATA, 'Jan'), j(P.APPDATA, 'jan')] },
  { id: 'comfy', name: 'ComfyUI / Stable Diffusion', icon: '🎨', kind: 'models', paths: () => [j(home, 'ComfyUI'), j(home, 'Documents', 'ComfyUI'), j(P.APPDATA, 'ComfyUI'), j(home, 'stable-diffusion-webui'), j(home, 'Documents', 'stable-diffusion-webui')] },
  { id: 'claude', name: 'Claude', icon: '✳️', kind: 'app', paths: () => [j(P.APPDATA, 'Claude'), j(P.LOCALAPPDATA, 'AnthropicClaude'), j(home, '.claude')], note: 'Cache e logs podem ser limpos com o app fechado. .claude guarda histórico do Claude Code.' },
  { id: 'chatgpt', name: 'ChatGPT', icon: '💬', kind: 'app', paths: () => pkgDirs(/^OpenAI\.ChatGPT/i) },
  { id: 'codex', name: 'Codex CLI', icon: '🧾', kind: 'app', paths: () => [j(home, '.codex')], note: 'sessions guarda o histórico das conversas do Codex.' },
  { id: 'cursor', name: 'Cursor', icon: '⌨️', kind: 'app', paths: () => [j(P.APPDATA, 'Cursor'), j(home, '.cursor'), j(P.LOCALAPPDATA, 'Programs', 'cursor')] },
  { id: 'windsurf', name: 'Windsurf', icon: '🏄', kind: 'app', paths: () => [j(P.APPDATA, 'Windsurf'), j(home, '.codeium'), j(home, '.windsurf'), j(P.LOCALAPPDATA, 'Programs', 'Windsurf')] },
  { id: 'copilot', name: 'GitHub Copilot', icon: '🐙', kind: 'app', paths: () => [j(P.LOCALAPPDATA, 'github-copilot'), j(home, '.copilot')] },
  { id: 'gemini', name: 'Gemini / Antigravity', icon: '♊', kind: 'app', paths: () => [j(home, '.gemini'), j(P.APPDATA, 'Antigravity'), j(P.LOCALAPPDATA, 'Programs', 'Antigravity')] },
];

async function pkgDirs(re) {
  const base = j(P.LOCALAPPDATA, 'Packages');
  try { return (await fsp.readdir(base)).filter((n) => re.test(n)).map((n) => j(base, n)); } catch { return []; }
}

async function ollamaModels(modelsDir) {
  const out = [];
  const man = j(modelsDir, 'manifests');
  const walk = async (d, parts) => {
    let ents;
    try { ents = await fsp.readdir(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const fp = j(d, e.name);
      if (e.isDirectory()) await walk(fp, parts.concat(e.name));
      else {
        try {
          const m = JSON.parse(await fsp.readFile(fp, 'utf8'));
          const size = (m.layers || []).reduce((a, l) => a + (l.size || 0), 0) + ((m.config && m.config.size) || 0);
          const [registry, ns, model] = parts;
          const name = (registry === 'registry.ollama.ai' && ns === 'library' ? model : parts.slice(registry === 'registry.ollama.ai' ? 1 : 0).join('/')) + ':' + e.name;
          out.push({ label: name, size, tag: 'MODELO', path: fp, ollama: name });
        } catch { }
      }
    }
  };
  await walk(man, []);
  return out.sort((a, b) => b.size - a.size);
}

async function hfModels(hfHome) {
  const hub = j(hfHome, 'hub');
  const kids = await childrenSizes(hub);
  return kids.filter((k) => /^(models|datasets|spaces)--/.test(k.name)).map((k) => {
    const [type, ...rest] = k.name.split('--');
    return { label: rest.join('/'), size: k.size, tag: type === 'models' ? 'MODELO' : type === 'datasets' ? 'DATASET' : 'SPACE', path: k.path };
  });
}

async function lmsModels(root) {
  const out = [];
  for (const pub of await childrenSizes(j(root, 'models'))) {
    if (!pub.isDir) continue;
    for (const m of await childrenSizes(pub.path)) out.push({ label: `${pub.name}/${m.name}`, size: m.size, tag: 'MODELO', path: m.path });
  }
  return out;
}

async function analyzeTool(t) {
  const roots = [];
  for (const p of await t.paths()) if (p && await exists(p)) roots.push(p);
  if (!roots.length) return null;
  let items = [];
  let size = 0;
  for (const r of roots) {
    const kids = await childrenSizes(r);
    const rsize = kids.reduce((a, k) => a + k.size, 0);
    size += rsize;
    if (t.id === 'ollama' && path.basename(r) === 'models') {
      const models = await ollamaModels(r);
      if (models.length) { items.push(...models); continue; }
    }
    if (t.id === 'huggingface') {
      const models = await hfModels(r);
      if (models.length) {
        items.push(...models);
        const rest = kids.filter((k) => k.name !== 'hub');
        items.push(...rest.map((k) => ({ label: k.name, size: k.size, tag: tagFor(k.name), path: k.path })));
        continue;
      }
    }
    if (t.id === 'lmstudio' && path.basename(r) === '.lmstudio') {
      const models = await lmsModels(r);
      if (models.length) {
        items.push(...models);
        items.push(...kids.filter((k) => k.name !== 'models').map((k) => ({ label: k.name, size: k.size, tag: tagFor(k.name), path: k.path })));
        continue;
      }
    }
    const short = r.replace(home, '~');
    items.push(...kids.map((k) => ({ label: `${path.basename(r)}\\${k.name}`, size: k.size, tag: tagFor(k.name), path: k.path, root: short })));
  }
  items = items.filter((i) => i.size > 0).sort((a, b) => b.size - a.size);
  const modelBytes = items.filter((i) => i.tag === 'MODELO' || i.tag === 'MODELOS').reduce((a, i) => a + i.size, 0);
  return { id: t.id, name: t.name, icon: t.icon, kind: t.kind, note: t.note || '', roots, size, modelBytes, count: items.length, items: items.slice(0, 60) };
}

async function analyze(customPaths = [], onPartial) {
  const tools = aiTools.slice();
  customPaths.forEach((p, i) => tools.push({ id: 'custom' + i, name: path.basename(p), icon: '📁', kind: 'custom', paths: () => [p] }));
  const res = (await Promise.all(tools.map(async (t) => {
    const r = await analyzeTool(t);
    if (r && onPartial) onPartial(r);
    return r;
  }))).filter(Boolean).sort((a, b) => b.size - a.size);
  return res;
}

async function ollamaRemove(name) {
  const r = await run('ollama', ['rm', name]);
  return { ok: r.code === 0, error: r.code ? (r.stderr || r.stdout || 'ollama não encontrado no PATH') : null };
}

const procPatterns = [
  ['Ollama', /^ollama( app)?(\.exe)?$|^ollama_llama_server/i],
  ['LM Studio', /^lm ?studio|^llmster/i],
  ['Claude', /^claude(\.exe)?$/i],
  ['ChatGPT', /^chatgpt(\.exe)?$/i],
  ['Cursor', /^cursor(\.exe)?$/i],
  ['Windsurf', /^windsurf(\.exe)?$|^language_server_windows/i],
  ['Jan', /^jan(\.exe)?$/i],
  ['GPT4All', /^(chat|gpt4all)(\.exe)?$/i],
  ['llama.cpp', /^llama-(server|cli)/i],
  ['Copilot', /^copilot-language-server|^m365copilot/i],
];
const cmdPatterns = [
  ['Claude Code', /claude-code|@anthropic-ai[\\/]claude|\\\.claude\\|claude\.exe/i],
  ['Codex CLI', /@openai[\\/]codex|codex\.exe/i],
  ['Gemini CLI', /@google[\\/]gemini-cli/i],
  ['ComfyUI', /comfyui|ComfyUI[\\/]main\.py/i],
  ['Stable Diffusion WebUI', /stable-diffusion-webui|launch\.py.*webui/i],
  ['Python (IA)', /torch|transformers|vllm|diffusers|llama_cpp|whisper|gradio/i],
];

function classify(p) {
  for (const [label, re] of procPatterns) if (re.test(p.name)) return label;
  if (/^(node|python|pythonw|bun|deno)(\.exe)?$/i.test(p.name)) {
    const cmd = `${p.path || ''} ${p.command || ''} ${p.params || ''}`;
    for (const [label, re] of cmdPatterns) if (re.test(cmd)) return label;
  }
  return null;
}

const knownPorts = { 11434: 'Ollama', 1234: 'LM Studio', 8188: 'ComfyUI', 7860: 'Gradio / SD WebUI', 7861: 'Gradio', 8080: 'llama.cpp / web', 1337: 'Jan', 4891: 'GPT4All', 5000: 'Flask / API', 8000: 'Servidor Python', 3000: 'Dev server', 5173: 'Vite', 6333: 'Qdrant', 8001: 'Servidor', 9000: 'Servidor' };

async function listeningPorts() {
  const r = await run('netstat.exe', ['-ano', '-p', 'TCP']);
  const r6 = await run('netstat.exe', ['-ano', '-p', 'TCPv6']);
  const out = new Map();
  for (const line of (r.stdout + '\n' + r6.stdout).split(/\r?\n/)) {
    const m = line.trim().match(/^TCP\s+(\S+):(\d+)\s+\S+\s+(LISTENING|ESCUTANDO|ABH\S*|ÉCOUTE)\s+(\d+)$/i);
    if (!m) continue;
    const port = +m[2], pid = +m[4];
    const addr = m[1].replace(/^\[|\]$/g, '');
    const key = port + ':' + pid;
    const local = /^(127\.|::1)/.test(addr);
    if (out.has(key)) { if (!local) out.get(key).local = false; continue; }
    out.set(key, { port, pid, addr, local });
  }
  return [...out.values()];
}

module.exports = { analyze, ollamaRemove, classify, listeningPorts, knownPorts };
