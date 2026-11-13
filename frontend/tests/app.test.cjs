const test = require('node:test');
const assert = require('node:assert/strict');
const {JSDOM} = require('jsdom');
const React = require('react');
const {act} = require('react');
global.IS_REACT_ACT_ENVIRONMENT = true;

async function setup() {
  const dom = new JSDOM('<!doctype html><div id="root"></div>', {url:'https://preview.example/'});
  global.window = dom.window;
  global.document = dom.window.document;
  global.navigator = dom.window.navigator;
  global.HTMLElement = dom.window.HTMLElement;
  global.fetch = async () => ({ok:true,json:async()=>({enabled:false})});
  delete require.cache[require.resolve('../.test-dist/app.cjs')];
  await act(async () => { require('../.test-dist/app.cjs'); await new Promise(resolve=>setImmediate(resolve)); });
  return dom;
}

test('menu mobile abre, navega e fecha com estado acessível', async () => {
  const dom = await setup();
  const open = document.querySelector('[aria-label="Abrir menu"]');
  const nav = document.querySelector('#primary-navigation');
  assert.ok(nav);
  assert.equal(open.getAttribute('aria-controls'), 'primary-navigation');
  assert.equal(open.getAttribute('aria-expanded'), 'false');
  await act(async () => { open.dispatchEvent(new dom.window.MouseEvent('click', {bubbles:true})); });
  assert.equal(open.getAttribute('aria-expanded'), 'true');
  const offers = [...nav.querySelectorAll('button')].find(button => button.textContent.includes('Ofertas'));
  await act(async () => { offers.dispatchEvent(new dom.window.MouseEvent('click', {bubbles:true})); });
  assert.equal(document.querySelector('header').textContent.includes('Ofertas'), true);
  assert.equal(open.getAttribute('aria-expanded'), 'false');
  dom.window.close();
});

test('menu mobile fecha pelo botão nomeado', async () => {
  const dom = await setup();
  const open = document.querySelector('[aria-label="Abrir menu"]');
  await act(async () => { open.click(); });
  const close = document.querySelector('#primary-navigation [aria-label="Fechar menu"]');
  assert.ok(close);
  await act(async () => { close.click(); });
  assert.equal(open.getAttribute('aria-expanded'), 'false');
  dom.window.close();
});
