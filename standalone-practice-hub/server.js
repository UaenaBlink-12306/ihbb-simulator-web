/**
 * Practice Hub — local/deploy server (optional but recommended).
 *
 * Serves the static frontend AND proxies AI grading to DeepSeek so the API
 * key never touches the browser.
 *
 * Usage:
 *   DEEPSEEK_API_KEY=sk-xxx node server.js        (Linux/macOS/Git Bash)
 *   set DEEPSEEK_API_KEY=sk-xxx && node server.js (Windows cmd)
 *   $env:DEEPSEEK_API_KEY="sk-xxx"; node server.js (Windows PowerShell)
 *
 * Env vars:
 *   DEEPSEEK_API_KEY          (required for AI grading; unresolved answers await manual review without it)
 *   DEEPSEEK_MODEL            (optional, default: deepseek-chat)
 *   PORT                      (optional, default: 3000)
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const ROOT = __dirname;
const { parseAnswer, judgeAnswer } = require('./answer-judge');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon'
};

function parseJsonFromContent(content) {
  if (!content) return null;
  try { return JSON.parse(content); } catch { /* try fenced */ }
  const m = String(content).match(/\{[\s\S]*\}/);
  try { return m ? JSON.parse(m[0]) : null; } catch { return null; }
}

async function callDeepSeek(messages, maxTokens) {
  const key = process.env.DEEPSEEK_API_KEY;
  const model = process.env.DEEPSEEK_MODEL || 'deepseek-chat';
  const response = await fetch('https://api.deepseek.com/v1/chat/completions', {
    method: 'POST', signal: AbortSignal.timeout(12000),
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model, messages,
      response_format: { type: 'json_object' },
      temperature: 0.0,
      max_tokens: maxTokens
    })
  });
  const data = await response.json();
  const content = data?.choices?.[0]?.message?.content?.trim();
  return parseJsonFromContent(content);
}

async function handleGrade(body) {
  const question = String(body.question || '');
  const { answer: expected, aliases, instructions } = parseAnswer(body.expected, body.aliases, body.instructions);
  const userAnswer = String(body.answer ?? body.user_answer ?? '');
  const strict = !!body.strict;

  const local = judgeAnswer(userAnswer, expected, aliases, instructions);
  if (local.correct !== null) return local;
  const pending = { ...local, source: 'fallback', reason: 'Grader unavailable. This answer needs review.' };
  if (!process.env.DEEPSEEK_API_KEY) return pending;
  try {
    const messages = [
      { role: 'system', content: [
        'You are an IHBB short-answer grader. Follow official moderator instructions. Respect dates and regnal numbers.',
        'In strict mode require an official form or alias. Otherwise allow clear phonetic and spelling variants.',
'Return only JSON: {"correct":boolean,"reason":string}.'
      ].join(' ') },
      { role: 'user', content: JSON.stringify({ question, expected, aliases, instructions, user_answer: userAnswer, strict }) }
    ];
    const result = await callDeepSeek(messages, 220);
    if (typeof result?.correct !== 'boolean') return pending;
    return { correct: result.correct, reason: String(result.reason || ''), source: 'deepseek' };
  } catch {
    return pending;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 1e6) { reject(new Error('body too large')); req.destroy(); } });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (url.pathname === '/api/grade' && req.method === 'POST') {
    try {
      const body = await readBody(req);
      const out = await handleGrade(body);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(out));
    } catch (e) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'The grading service could not process the request.' }));
    }
    return;
  }
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ok: true,
      deepseek: process.env.DEEPSEEK_API_KEY ? 'env key configured' : 'no key — official answer matching and manual review'
    }));
    return;
  }
  // static files
  let file = url.pathname === '/' ? '/index.html' : url.pathname;
  file = path.normalize(file).replace(/^(\.\.[/\\])+/, '');
  const full = path.join(ROOT, file);
  if (!full.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' });
    res.end(buf);
  });
});

server.listen(PORT, () => {
  console.log(`Practice Hub running at http://localhost:${PORT}`);
  console.log(`DeepSeek grading: ${process.env.DEEPSEEK_API_KEY ? `ON (model: ${process.env.DEEPSEEK_MODEL || 'deepseek-chat'})` : 'OFF — set DEEPSEEK_API_KEY to enable AI grading'}`);
});
