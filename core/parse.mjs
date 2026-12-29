// Pure parsers. No network, no clock: everything here is covered by tests.

export const AI_BOTS = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-User', 'Claude-SearchBot', 'anthropic-ai',
  'Google-Extended', 'PerplexityBot', 'Perplexity-User', 'CCBot', 'Bytespider', 'Applebot-Extended', 'Meta-ExternalAgent',
  'Amazonbot', 'MistralAI-User', 'cohere-ai', 'DeepSeekBot'];

/** DNS JSON answers -> joined TXT strings */
export const txtStrings = (json) => (json.Answer || []).filter((a) => a.type === 16)
  .map((a) => a.data.replace(/^"|"$/g, '').replace(/"\s*"/g, '').replace(/\\"/g, '"'));

const FIXED = [
  [/^MS=(ms)?\d+/i, 'microsoft-365'],
  [/^v=msv1/i, 'microsoft-365'],
  [/^docusign=/i, 'docusign'],
  [/^amazonses:/i, 'amazon-ses'],
  [/^zoom_verify_/i, 'zoom'],
  [/^webexdomainverification\./i, 'webex'],
  [/^_?globalsign/i, 'globalsign'],
  [/^asv=/i, 'azure'],
];
// "<vendor>-domain-verification", "...-site-verification-ab12cd", "...-verification-code" and so on
const GENERIC = /^([a-z][a-z0-9]*(?:[-_.][a-z0-9]+)*?)[-_.]?(?:domain|site|sso|developer|owner|ownership|email|account|workspace|org)?[-_.]?(?:verification|verify|validation|verified|verifier)(?:[-_](?:code|token|key|id))?(?:[-_][a-z0-9]{4,12})?$/i;
const ALIAS = { h1: 'hackerone', 'perplexity-ai': 'perplexity', 'monday-com': 'monday', 'adobe-idp': 'adobe', 'adobe-sign': 'adobe-sign',
  'cisco-ci': 'cisco', 'status-page': 'statuspage', 'have-i-been-pwned': 'hibp', codeium: 'windsurf', 'hugging-face': 'huggingface',
  msfpkey: 'microsoft-365', 'x-ai': 'xai', 'mistral-ai': 'mistral', docusign: 'docusign', 'google-gws-recovery': 'google' };
const NOISE = /^(domain|site|txt|dns|email|mail|verification|owner|the|my|www|key|token|ca|ca3|acme|test|old|new)$/;

/** One TXT string -> {key} for a vendor, {unmapped} for a name worth a look, or null */
export function txtKey(raw) {
  const s = raw.trim();
  if (!s || /^v=(spf1|dmarc1|dkim1|tlsrptv1|stsv1|bimi1)/i.test(s)) return null;
  for (const [re, key] of FIXED) if (re.test(s)) return { key };
  const m = s.match(/^([A-Za-z][A-Za-z0-9_.-]{2,60}?)\s*[=:]/);
  if (!m) return null;
  const head = m[1].toLowerCase();
  const g = head.match(GENERIC);
  if (g && !NOISE.test(g[1]) && g[1].length <= 30) {
    const base = g[1].replace(/[_.]/g, '-');
    return { key: ALIAS[base] || base };
  }
  return { unmapped: head.slice(0, 40) };
}

const SPF = { '_spf.salesforce.com': 'salesforce', 'mail.zendesk.com': 'zendesk', 'servers.mcsv.net': 'mailchimp', 'sendgrid.net': 'sendgrid',
  'mktomail.com': 'marketo', 'amazonses.com': 'amazon-ses', 'mailgun.org': 'mailgun', 'service-now.com': 'servicenow', 'freshdesk.com': 'freshworks',
  'email.freshdesk.com': 'freshworks', '_spf.qualtrics.com': 'qualtrics', 'spf.mtasv.net': 'postmark', 'sparkpostmail.com': 'sparkpost',
  '_spf.atlassian.net': 'atlassian', 'spf.protection.outlook.com': 'microsoft-365', '_spf.google.com': 'google-workspace', '_spf.intacct.com': 'sage-intacct',
  'successfactors.com': 'sap-successfactors', 'myworkday.com': 'workday', '_spf.workday.com': 'workday' };
export function spfKeys(txts) {
  const out = new Set();
  for (const t of txts) if (/^v=spf1/i.test(t)) for (const [, h] of t.toLowerCase().matchAll(/include:([a-z0-9._-]+)/g)) {
    for (const k in SPF) if (h === k || h.endsWith('.' + k)) out.add(SPF[k]);
    if (/\.hubspotemail\.net$/.test(h)) out.add('hubspot');
  }
  return [...out];
}

const MX = [[/(^|\.)(google|googlemail)\.com$/, 'google-workspace'], [/\.mail\.protection\.outlook\.com$|\.mx\.microsoft$/, 'microsoft-365'],
  [/\.(pphosted|ppe-hosted)\.com$|\.gpphosted\.com$/, 'proofpoint'], [/\.mimecast\.(com|co\.za)$|\.mimecast-offshore\.com$/, 'mimecast'],
  [/\.iphmx\.com$/, 'cisco-secure-email'], [/\.barracudanetworks\.com$/, 'barracuda'], [/\.messagelabs\.com$/, 'symantec-email-security'],
  [/\.trendmicro\.(com|eu)$/, 'trend-micro'], [/\.amazonaws\.com$/, 'amazon-ses'], [/\.zoho\.(com|eu)$/, 'zoho-mail'], [/\.hornetsecurity\.com$|\.antispameurope\.com$/, 'hornetsecurity'],
  [/\.mxrecord\.(io|mx)$|\.cloudflare\.net$/, 'cloudflare-email-security'], [/\.fortimail(cloud)?\.com$/, 'fortinet'], [/\.sophos\.com$/, 'sophos']];
export function mxKeys(json) {
  const out = new Set();
  for (const a of json.Answer || []) if (a.type === 15) {
    const host = a.data.split(/\s+/).pop().toLowerCase().replace(/\.$/, '');
    for (const [re, k] of MX) if (re.test(host)) out.add(k);
  }
  return [...out];
}

/** robots.txt -> AI bots shut out of the whole site; '*' when every crawler is */
export function robotsBlocked(text, bots = AI_BOTS) {
  const groups = []; let cur = null, inAgents = false;
  for (const line of text.slice(0, 512000).split(/\r\n|\r|\n/)) {
    const m = line.replace(/#.*/, '').match(/^\s*([A-Za-z-]+)\s*:\s*(.*?)\s*$/);
    if (!m) continue;
    const f = m[1].toLowerCase(), v = m[2];
    if (f === 'user-agent') {
      if (!inAgents) groups.push(cur = { agents: [], rules: [] });
      cur.agents.push(v.toLowerCase()); inAgents = true;
    } else if (f === 'allow' || f === 'disallow') {
      inAgents = false; if (cur && v) cur.rules.push([f, v]);
    } // other fields (sitemap, crawl-delay) do not end a list of agents
  }
  const blocked = (agent) => {
    const rules = groups.filter((g) => g.agents.includes(agent)).flatMap((g) => g.rules);
    if (!groups.some((g) => g.agents.includes(agent))) return null;
    const root = (t) => rules.some(([f, v]) => f === t && /^\/?\*?$/.test(v));
    return root('disallow') && !root('allow');
  };
  const out = bots.filter((b) => blocked(b.toLowerCase()));
  if (blocked('*')) out.push('*');
  return out;
}

/** A real llms.txt is markdown with a heading near the top, not an HTML page served for every path */
export const isLlmsTxt = (text) => !/^\s*(<|\{)/.test(text) && /^\uFEFF?(\s*|(?:.*\n){0,5})#\s+\S/.test(text.slice(0, 2000));
export const looksHtml = (text) => /^\s*<(!doctype|html|head|\?xml|body|script|meta)/i.test(text);

const SLD = /\.(co|com|net|org|gov|ac|or|ne|bank)\.[a-z]{2}$/;
const SHARED = /^(facebook|linkedin|twitter|x|instagram|youtube|wikipedia|google|blogspot|wordpress|wixsite|github|archive)\.(com|org|io)$/;
/** Website URL -> registrable domain, or null when it isn't the company's own */
export function apex(url) {
  let h; try { h = new URL(url).hostname.toLowerCase().replace(/\.$/, ''); } catch { return null; }
  const p = h.split('.'); if (p.length < 2 || /^\d+$/.test(p.at(-1))) return null;
  const d = p.slice(SLD.test('.' + h) && p.length > 2 ? -3 : -2).join('.');
  return SHARED.test(d) ? null : d;
}
export const slugify = (s) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
