'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const http = require('node:http');
const { conflito } = require('../src/horarios');
const { createServer } = require('../src/server');

test('horários sobrepostos conflitam', () => {
  assert.equal(conflito({ dia: 1, inicio: 8, fim: 10 }, { dia: 1, inicio: 9, fim: 11 }), true);
});

test('horários separados não conflitam', () => {
  assert.equal(conflito({ dia: 1, inicio: 8, fim: 10 }, { dia: 1, inicio: 11, fim: 12 }), false);
});

test('primeiro horário após o segundo não conflita', () => {
  assert.equal(conflito({ dia: 1, inicio: 11, fim: 12 }, { dia: 1, inicio: 8, fim: 10 }), false);
});

test('horários adjacentes não conflitam', () => {
  assert.equal(conflito({ dia: 1, inicio: 8, fim: 10 }, { dia: 1, inicio: 10, fim: 12 }), false);
});

test('dias distintos não conflitam', () => {
  assert.equal(conflito({ dia: 1, inicio: 8, fim: 10 }, { dia: 2, inicio: 8, fim: 10 }), false);
});

test('endpoint /health responde 200 ok', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.status, 'ok');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('endpoint /api/conflito calcula conflito com parâmetros informados', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const res = await fetch(
      `http://127.0.0.1:${port}/api/conflito?diaA=1&inicioA=8&fimA=10&diaB=1&inicioB=9&fimB=11`
    );
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.conflito, true);
    assert.deepEqual(body.a, { dia: 1, inicio: 8, fim: 10 });
    assert.deepEqual(body.b, { dia: 1, inicio: 9, fim: 11 });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('endpoint /api/conflito usa valores padrão quando parâmetros são omitidos', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/conflito`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.conflito, false);
    assert.deepEqual(body.a, { dia: 1, inicio: 8, fim: 10 });
    assert.deepEqual(body.b, { dia: 1, inicio: 10, fim: 12 });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('endpoint / retorna página HTML da aplicação', async () => {
  const server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  try {
    const res = await fetch(`http://127.0.0.1:${port}/`);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(html, /Gestão de Horários/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('execução direta de src/server.js inicia o servidor HTTP', async () => {
  const serverPath = require.resolve('../src/server');
  const prevCache = require.cache[serverPath];
  const prevMain = process.mainModule;
  const prevEnv = {
    PORT: process.env.PORT,
    APP_VERSION: process.env.APP_VERSION,
    APP_BUILD: process.env.APP_BUILD,
  };
  const origCreateServer = http.createServer;

  let startedServer;
  http.createServer = (...args) => {
    startedServer = origCreateServer.apply(http, args);
    return startedServer;
  };

  process.env.PORT = '19199';
  process.env.APP_VERSION = '1.0.0-test';
  process.env.APP_BUILD = '99';
  delete require.cache[serverPath];

  try {
    Module._load(serverPath, null, true);
    assert.ok(startedServer);

    if (!startedServer.listening) {
      await new Promise((resolve) => startedServer.once('listening', resolve));
    }

    const res = await fetch('http://127.0.0.1:19199/health');
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.version, '1.0.0-test');
    assert.equal(body.build, '99');
  } finally {
    http.createServer = origCreateServer;
    process.mainModule = prevMain;
    if (prevCache) {
      require.cache[serverPath] = prevCache;
    } else {
      delete require.cache[serverPath];
    }
    for (const [key, val] of Object.entries(prevEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
    if (startedServer?.listening) {
      await new Promise((resolve) => startedServer.close(resolve));
    }
  }
});