import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildContactFormBatchUpdateRequests,
  isValidGoogleFormEmbedUrl,
  parseGoogleFormEmbedUrl,
} from './googleForms';

test('parseGoogleFormEmbedUrl normalizes standard and published Google Form links', () => {
  const std = parseGoogleFormEmbedUrl(
    'https://docs.google.com/forms/d/1FAIpQLScAbCdEf123456/viewform?usp=sf_link'
  );
  assert.deepEqual(std, {
    formId: '1FAIpQLScAbCdEf123456',
    embedUrl: 'https://docs.google.com/forms/d/1FAIpQLScAbCdEf123456/viewform?embedded=true',
  });

  const editUrl = parseGoogleFormEmbedUrl(
    'https://docs.google.com/forms/d/1FAIpQLScAbCdEf123456/edit'
  );
  assert.equal(
    editUrl?.embedUrl,
    'https://docs.google.com/forms/d/1FAIpQLScAbCdEf123456/viewform?embedded=true'
  );

  const pub = parseGoogleFormEmbedUrl(
    'https://docs.google.com/forms/d/e/1FAIpQLSeXYZ987654/viewform'
  );
  assert.deepEqual(pub, {
    formId: '1FAIpQLSeXYZ987654',
    embedUrl: 'https://docs.google.com/forms/d/e/1FAIpQLSeXYZ987654/viewform?embedded=true',
  });
});

test('parseGoogleFormEmbedUrl rejects unsafe or non-Google URLs', () => {
  assert.equal(parseGoogleFormEmbedUrl('javascript:alert(1)'), null);
  assert.equal(parseGoogleFormEmbedUrl('https://evil.example/forms/d/123456/viewform'), null);
  assert.equal(parseGoogleFormEmbedUrl('http://docs.google.com/forms/d/123456/viewform'), null);
  assert.equal(parseGoogleFormEmbedUrl('not-a-url'), null);
  assert.equal(isValidGoogleFormEmbedUrl('https://docs.google.com/forms/d/123456/viewform?embedded=true'), true);
  assert.equal(isValidGoogleFormEmbedUrl('https://docs.google.com/forms/d/123456/edit'), false);
});

test('buildContactFormBatchUpdateRequests creates all 4 requested fields', () => {
  const payload = buildContactFormBatchUpdateRequests('es', false);
  const items = payload.requests.filter((r) => 'createItem' in r);
  assert.equal(items.length, 4);

  const fallbackPayload = buildContactFormBatchUpdateRequests('en', true);
  const last = fallbackPayload.requests[fallbackPayload.requests.length - 1] as {
    createItem: { item: { questionItem: { question: { scaleQuestion?: { high: number } } } } };
  };
  assert.equal(last.createItem.item.questionItem.question.scaleQuestion?.high, 5);
});
