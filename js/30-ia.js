/* SK Mapa — 30-ia.js · IA econômica, qualquer modelo.
   Para a IA vai SÓ: o seu prompt (campinho, pode ficar vazio) + o que o botão manda (o plano, ou UM arquivo).
   Nada escondido, sem histórico nos botões. O chat livre manda só as últimas mensagens. */
(function (M) {
  'use strict';
  M.PROV = {
    groq: { nome: 'Groq', url: 'https://api.groq.com/openai/v1/chat/completions', modelo: 'llama-3.3-70b-versatile', tipo: 'oa' },
    gemini: { nome: 'Gemini', modelo: 'gemini-2.0-flash', tipo: 'gemini' },
    openrouter: { nome: 'OpenRouter', url: 'https://openrouter.ai/api/v1/chat/completions', modelo: 'openrouter/auto', tipo: 'oa' },
    deepseek: { nome: 'DeepSeek', url: 'https://api.deepseek.com/chat/completions', modelo: 'deepseek-chat', tipo: 'oa' },
    openai: { nome: 'OpenAI', url: 'https://api.openai.com/v1/chat/completions', modelo: 'gpt-4o-mini', tipo: 'oa' },
    anthropic: { nome: 'Claude', modelo: 'claude-3-5-haiku-latest', tipo: 'claude' },
    ollama: { nome: 'Ollama (no aparelho)', modelo: 'llama3.2', tipo: 'oa', semChave: true },
  };
  let ultimoPedido = null, parar = false;
  async function chamar(msgs, opt) {
    opt = opt || {}; const c = M.cfg, P = M.PROV[c.prov]; if (!P) throw new Error('Escolha a IA em ⚙️.');
    const chave = (c.chaves[c.prov] || '').trim(), modelo = (c.modelo || P.modelo).trim(), sis = (c.prompt || '').trim();
    if (!chave && !P.semChave) throw new Error('Falta a chave da ' + P.nome + ' (⚙️ — fica só no aparelho).');
    ultimoPedido = { prov: P.nome, modelo, sistema: sis, msgs, letras: sis.length + msgs.reduce((a, m) => a + m.content.length, 0), quando: new Date() };
    M.emitir('pedido', ultimoPedido);
    let r, j;
    if (P.tipo === 'gemini') {
      r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(modelo) + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave }, body: JSON.stringify({ contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })), systemInstruction: sis ? { parts: [{ text: sis }] } : undefined, generationConfig: { maxOutputTokens: opt.max || 4096, temperature: 0.3 } }) });
      j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || r.status);
      return ((j.candidates || [])[0]?.content?.parts || []).map((p) => p.text || '').join('');
    }
    if (P.tipo === 'claude') {
      r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, body: JSON.stringify({ model: modelo, max_tokens: opt.max || 4096, system: sis || undefined, messages: msgs }) });
      j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || r.status);
      return (j.content || []).map((p) => p.text || '').join('');
    }
    const url = c.prov === 'ollama' ? c.ollama.replace(/\/+$/, '') + '/v1/chat/completions' : P.url;
    const h = { 'Content-Type': 'application/json' }; if (chave) h.Authorization = 'Bearer ' + chave;
    r = await fetch(url, { method: 'POST', headers: h, body: JSON.stringify({ model: modelo, max_tokens: opt.max || 4096, temperature: 0.3, messages: (sis ? [{ role: 'system', content: sis }] : []).concat(msgs) }) });
    j = await r.json().catch(() => ({})); if (!r.ok) throw new Error((j.error && (j.error.message || j.error)) || ('erro ' + r.status));
    return (j.choices || [])[0]?.message?.content || '';
  }
  function nota(titulo, tipo, arquivo, texto, pergunta) { const n = { id: M.uid(), titulo, tipo, arquivo: arquivo || '', texto, pergunta: pergunta || '', quando: new Date().toISOString() }; M.S.notas.unshift(n); M.salvar(); M.emitir('notas'); return n; }
  const corta = (t, n) => (t.length > n ? t.slice(0, n) + '\n… (cortado: o arquivo tem ' + t.length + ' letras)' : t);
  const lang = (p) => (p.split('.').pop() || '').toLowerCase().replace('mjs', 'js').replace('cjs', 'js');
  // ---------- 📝 resumo curtinho de cada arquivo (uma vez; só refaz se o arquivo mudou) ----------
  async function resumirTodos(aoAndar) {
    parar = false; const info = (M.mapaInfo || M.mapa.analisar()).info;
    const lista = Object.values(info).filter((i) => ['componente', 'código', 'página', 'python', 'estilo'].includes(i.tipo) && i.linhas > 3);
    let feitos = 0, pulados = 0, gasto = 0;
    for (let k = 0; k < lista.length; k++) {
      if (parar) break; const p = lista[k].p, t = M.S.arquivos[p], h = M.hash(t);
      if (M.S.resumos[p] && M.S.resumos[p].hash === h) { pulados++; continue; }
      if (aoAndar) aoAndar(k + 1, lista.length, p);
      const msg = 'Resuma este arquivo em ATÉ 3 linhas: o que ele faz e para que serve no projeto. Depois, numa linha, as funções principais. Português, sem enrolação.\n\nArquivo: ' + p + '\n```' + lang(p) + '\n' + corta(t, Math.min(M.cfg.maxArq, 8000)) + '\n```';
      gasto += msg.length;
      const r = await chamar([{ role: 'user', content: msg }], { max: 300 });
      M.S.resumos[p] = { texto: r.trim(), hash: h, quando: new Date().toISOString() }; feitos++; M.salvar();
    }
    M.emitir('resumos'); return { feitos, pulados, gasto, parado: parar };
  }
  // ---------- 🗺 perguntar com o plano (a IA diz ONDE ir) ----------
  async function perguntarPlano(pergunta, comResumo) {
    const plano = M.mapa.planoTexto(comResumo);
    const msg = plano + '\n\nPERGUNTA: ' + pergunta + '\n\nResponda dizendo QUAIS arquivos e funções olhar (com a linha) e por quê. Curto e direto.';
    const r = await chamar([{ role: 'user', content: msg }]);
    return nota('🗺 ' + pergunta.slice(0, 60), 'plano', '', r, pergunta);
  }
  // ---------- por arquivo ----------
  const PEDE = {
    analisar: ['🔍 Analisar', 'Analise este arquivo: aponte erros, partes quebradas ou arriscadas e o que falta. Para cada um: a LINHA, o problema e o conserto. Curto.'],
    resumir: ['📝 Resumir', 'Resuma este arquivo: o que faz, as funções principais (com a linha) e com quais outros arquivos ele conversa.'],
    explicar: ['💡 Explicar', 'Explique este arquivo de forma simples, para quem não é programador: o que cada parte faz e onde mexer para mudar cada coisa (com a linha).'],
    refatorar: ['🛠 Refatorar', 'Refatore este arquivo SEM mudar o que ele faz: deixe mais limpo e consertado. Devolva o arquivo COMPLETO num ÚNICO bloco de código (```), e depois, em poucas linhas, o que mudou.'],
  };
  async function acaoArquivo(p, tipo, extra) {
    const [nome, pede] = PEDE[tipo]; const t = M.S.arquivos[p];
    const msg = pede + (extra ? '\n\nO QUE EU QUERO: ' + extra : '') + '\n\nArquivo: ' + p + '\n```' + lang(p) + '\n' + (tipo === 'refatorar' ? t : corta(t, M.cfg.maxArq)) + '\n```';
    const r = await chamar([{ role: 'user', content: msg }], { max: tipo === 'refatorar' ? 8192 : 3000 });
    const n = nota(nome + ' — ' + p, tipo, p, r, extra);
    if (tipo === 'refatorar') {
      const blocos = [...r.matchAll(/```[^\n]*\n([\s\S]*?)```/g)].map((m) => m[1]).sort((a, b) => b.length - a.length);
      if (blocos[0] && blocos[0].length > t.length * 0.3) { M.S.rascunhos[p] = { texto: blocos[0].replace(/\n$/, '') + '\n', nota: n.id, quando: new Date().toISOString() }; M.salvar(); M.emitir('notas'); n.rascunho = true; }
    }
    return n;
  }
  // ---------- 💬 chat livre ----------
  async function chat(texto, anexo) {
    let conteudo = texto; if (anexo && M.S.arquivos[anexo] != null) conteudo += '\n\nArquivo: ' + anexo + '\n```' + lang(anexo) + '\n' + corta(M.S.arquivos[anexo], M.cfg.maxArq) + '\n```';
    M.S.chat.push({ role: 'user', content: conteudo, quando: Date.now() });
    const hist = M.S.chat.slice(-Math.max(2, M.cfg.msgs)).map((m) => ({ role: m.role, content: m.content }));
    while (hist.length > 1 && hist[0].role !== 'user') hist.shift();
    try { const r = await chamar(hist); M.S.chat.push({ role: 'assistant', content: r, quando: Date.now() }); M.salvar(); return r; }
    catch (e) { M.S.chat.pop(); throw e; }
  }
  M.ia = { chamar, resumirTodos, perguntarPlano, acaoArquivo, chat, nota, PEDE, ultimo: () => ultimoPedido, parar: () => { parar = true; } };
})(window.M);
