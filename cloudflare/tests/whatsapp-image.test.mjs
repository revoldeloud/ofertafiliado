import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isAllowedWhatsAppImageUrl } from '../src/whatsapp-image.mjs';

test('WhatsApp aceita imagens oficiais da Shopee e marketplaces permitidos', () => {
  assert.equal(isAllowedWhatsAppImageUrl('https://cf.shopee.com.br/file/image.jpg'), true);
  assert.equal(isAllowedWhatsAppImageUrl('https://down-tx.susercontent.com/file/image.jpg'), true);
  assert.equal(isAllowedWhatsAppImageUrl('https://http2.mlstatic.com/D_123.jpg'), true);
});

test('WhatsApp rejeita hosts parecidos, HTTP e URLs inválidas', () => {
  assert.equal(isAllowedWhatsAppImageUrl('https://shopee.com.br.example.net/image.jpg'), false);
  assert.equal(isAllowedWhatsAppImageUrl('https://evil.example/image.jpg'), false);
  assert.equal(isAllowedWhatsAppImageUrl('http://cf.shopee.com.br/file/image.jpg'), false);
  assert.equal(isAllowedWhatsAppImageUrl('not a URL'), false);
});
