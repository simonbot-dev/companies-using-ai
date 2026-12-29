import test from 'node:test';
import assert from 'node:assert/strict';
import { txtKey, txtStrings, spfKeys, mxKeys, robotsBlocked, isLlmsTxt, looksHtml, apex, slugify } from '../core/parse.mjs';

test('AI vendor tokens', () => {
  assert.deepEqual(txtKey('openai-domain-verification=dv-abc123'), { key: 'openai' });
  assert.deepEqual(txtKey('anthropic-domain-verification-a1b2c3=Zk3v9QxW0aB7cD5eF6gH8iJ2k'), { key: 'anthropic' });
  assert.deepEqual(txtKey('cursor-domain-verification-9x8y7z=abcdef'), { key: 'cursor' });
  assert.deepEqual(txtKey('perplexity-ai-domain-verification-q1w2e3=abcdef'), { key: 'perplexity' });
});
test('other vendor tokens and new vendors without a code change', () => {
  const t = { 'MS=ms12345678': 'microsoft-365', 'docusign=05958488-4752-4ef2': 'docusign', 'atlassian-domain-verification=x': 'atlassian',
    'ZOOM_verify_abc': 'zoom', 'webexdomainverification.8YX6G=abc': 'webex', 'h1-domain-verification=x': 'hackerone', 'adobe-idp-site-verification=x': 'adobe',
    'google-site-verification=abc': 'google', 'google-site-verification: abc': 'google', 'brandnewtool-domain-verification=1': 'brandnewtool',
    'miro-verification=1': 'miro', 'lastpass-verification-code=1': 'lastpass', 'stripe-verification=ab': 'stripe', 'teamviewer-sso-verification=1': 'teamviewer' };
  for (const [k, v] of Object.entries(t)) assert.deepEqual(txtKey(k), { key: v }, k);
});
test('mail policy, free text and private notes are never vendors', () => {
  for (const s of ['v=spf1 include:_spf.google.com ~all', 'hello world', 'contact john@example.com', '', 'k3jh4kj3h4kj3h4', 'domain-verification=abc'])
    assert.ok(!txtKey(s)?.key, s);
});
test('TXT answers are joined and unquoted', () => {
  assert.deepEqual(txtStrings({ Answer: [{ type: 16, data: '"v=spf1 inc" "lude:x"' }, { type: 5, data: 'cname' }] }), ['v=spf1 include:x']);
  assert.deepEqual(txtStrings({}), []);
});
test('SPF and MX', () => {
  assert.deepEqual(spfKeys(['v=spf1 include:_spf.salesforce.com include:12345.spf03.hubspotemail.net -all']), ['salesforce', 'hubspot']);
  assert.deepEqual(mxKeys({ Answer: [{ type: 15, data: '10 acme-com.mail.protection.outlook.com.' }, { type: 15, data: '1 mxa-0001.gslb.pphosted.com.' }] }), ['microsoft-365', 'proofpoint']);
  assert.deepEqual(mxKeys({ Answer: [{ type: 15, data: '10 notgoogle.com.evil.net.' }] }), []);
});
test('robots.txt: named blocks, shared groups, wildcard, partial blocks', () => {
  assert.deepEqual(robotsBlocked('User-agent: GPTBot\nDisallow: /'), ['GPTBot']);
  assert.deepEqual(robotsBlocked('User-agent: GPTBot\nUser-agent: ClaudeBot\nCrawl-delay: 1\nDisallow: /\n\nUser-agent: *\nDisallow: /private'), ['GPTBot', 'ClaudeBot']);
  assert.deepEqual(robotsBlocked('User-agent: *\nDisallow: /'), ['*']);
  assert.deepEqual(robotsBlocked('User-agent: *\nDisallow: /\nUser-agent: GPTBot\nAllow: /'), ['*']);
  assert.deepEqual(robotsBlocked('User-agent: GPTBot\nDisallow: /secret/'), []);
  assert.deepEqual(robotsBlocked('User-agent: GPTBot\nDisallow:'), []);
  assert.deepEqual(robotsBlocked('User-agent: GPTBot\nDisallow: /\nAllow: /'), []);
  assert.deepEqual(robotsBlocked('user-agent: gptbot # openai\r\ndisallow: /*\r\n'), ['GPTBot']);
  assert.deepEqual(robotsBlocked(''), []);
});
test('llms.txt must be a real file', () => {
  assert.ok(isLlmsTxt('# Acme\n\n> We make things'));
  assert.ok(isLlmsTxt('\n\n# Acme'));
  assert.ok(!isLlmsTxt('<!doctype html><h1># no</h1>'));
  assert.ok(!isLlmsTxt('Not found'));
  assert.ok(looksHtml('  <!DOCTYPE html>'));
});
test('domains', () => {
  assert.equal(apex('https://www.walmart.com/ip'), 'walmart.com');
  assert.equal(apex('https://corporate.tesco.co.uk'), 'tesco.co.uk');
  assert.equal(apex('https://www.facebook.com/acme'), null);
  assert.equal(apex('nonsense'), null);
  assert.equal(apex('https://abc.xyz/'), 'abc.xyz');
  assert.equal(slugify('AT&T Inc.'), 'at-and-t-inc');
  assert.equal(slugify('Nestlé S.A.'), 'nestle-s-a');
});
