// Names and groups for vendors we know. Anything else found in DNS still appears, under its own record name.
const AI = 'AI', S = 'Software';
export const VENDORS = {
  openai: ['OpenAI', AI, 'ChatGPT Enterprise, Team or API organisation'], anthropic: ['Anthropic', AI, 'Claude for Work or Claude Platform'], cursor: ['Cursor', AI, 'AI code editor'],
  perplexity: ['Perplexity', AI, 'AI search'], mistral: ['Mistral AI', AI, 'Le Chat or La Plateforme'], cohere: ['Cohere', AI, 'language models'], huggingface: ['Hugging Face', AI, 'model hub'],
  xai: ['xAI', AI, 'Grok'], glean: ['Glean', AI, 'workplace AI search'], windsurf: ['Windsurf', AI, 'AI code editor'], replit: ['Replit', AI, 'AI app builder'], lovable: ['Lovable', AI, 'AI app builder'],
  elevenlabs: ['ElevenLabs', AI, 'AI voice'], writer: ['Writer', AI, 'enterprise AI platform'], jasper: ['Jasper', AI, 'AI marketing copy'], deepl: ['DeepL', AI, 'AI translation'], langsmith: ['LangSmith', AI, 'LLM tooling'],
  langchain: ['LangChain', AI, 'LLM tooling'], harvey: ['Harvey', AI, 'legal AI'], sierra: ['Sierra', AI, 'AI customer service agents'], decagon: ['Decagon', AI, 'AI customer service agents'], synthesia: ['Synthesia', AI, 'AI video'],
  midjourney: ['Midjourney', AI, 'AI images'], gamma: ['Gamma', AI, 'AI presentations'], granola: ['Granola', AI, 'AI meeting notes'], fireflies: ['Fireflies.ai', AI, 'AI meeting notes'],
  'read-ai': ['Read AI', AI, 'AI meeting notes'], poolside: ['Poolside', AI, 'AI coding'], augment: ['Augment Code', AI, 'AI coding'], dust: ['Dust', AI, 'AI agents'], manus: ['Manus', AI, 'AI agents'],
  kiro: ['Kiro', AI, 'AI code editor by AWS'], heygen: ['HeyGen', AI, 'AI video'], krisp: ['Krisp', AI, 'AI meeting notes'], 'gc-ai': ['GC AI', AI, 'legal AI'], lovo: ['Lovo', AI, 'AI voice'], otter: ['Otter.ai', AI, 'AI meeting notes'], tabnine: ['Tabnine', AI, 'AI coding'], v0: ['v0', AI, 'AI app builder'],
  duo: ['Cisco Duo', S], autodesk: ['Autodesk', S], 'hpe-greenlake': ['HPE GreenLake', S], pendo: ['Pendo', S], shopify: ['Shopify', S], 'pexip-ms-tenant': ['Pexip', S], foxit: ['Foxit', S], 'dell-technologies': ['Dell', S], wrike: ['Wrike', S], yahoo: ['Yahoo', S], lucidlink: ['LucidLink', S],
  'neat-pulse': ['Neat Pulse', S], zapier: ['Zapier', S], remarkable: ['reMarkable', S], parallels: ['Parallels', S], profound: ['Profound', S], drift: ['Drift', S], hcp: ['HashiCorp Cloud', S], 'amazon-business': ['Amazon Business', S], datadome: ['DataDome', S], sitecore: ['Sitecore', S], zoho: ['Zoho', S],
  jetbrains: ['JetBrains', S], liveramp: ['LiveRamp', S], browserstack: ['BrowserStack', S], sinch: ['Sinch', S], spycloud: ['SpyCloud', S], mindmanager: ['MindManager', S], censys: ['Censys', S], formstack: ['Formstack', S], appspace: ['Appspace', S], bluebeam: ['Bluebeam', S], 'new-relic': ['New Relic', S], launchdarkly: ['LaunchDarkly', S],
  google: ['Google (site verification)', S], 'google-workspace': ['Google Workspace', S], 'microsoft-365': ['Microsoft 365', S], docusign: ['Docusign', S], 'amazon-ses': ['Amazon SES', S], zoom: ['Zoom', S], webex: ['Webex', S], globalsign: ['GlobalSign', S],
  azure: ['Microsoft Azure', S], atlassian: ['Atlassian', S], adobe: ['Adobe', S], 'adobe-sign': ['Adobe Acrobat Sign', S], apple: ['Apple Business Manager', S], facebook: ['Meta Business', S], hackerone: ['HackerOne', S], monday: ['monday.com', S],
  cisco: ['Cisco', S], statuspage: ['Statuspage', S], hibp: ['Have I Been Pwned', S], miro: ['Miro', S], canva: ['Canva', S], figma: ['Figma', S], notion: ['Notion', S], slack: ['Slack', S], stripe: ['Stripe', S], onetrust: ['OneTrust', S],
  '1password': ['1Password', S], lastpass: ['LastPass', S], dropbox: ['Dropbox', S], box: ['Box', S], smartsheet: ['Smartsheet', S], teamviewer: ['TeamViewer', S], mongodb: ['MongoDB', S], docker: ['Docker', S], postman: ['Postman', S], jamf: ['Jamf', S],
  knowbe4: ['KnowBe4', S], citrix: ['Citrix', S], salesforce: ['Salesforce', S], pardot: ['Salesforce Pardot', S], zendesk: ['Zendesk', S], mailchimp: ['Mailchimp', S], sendgrid: ['Twilio SendGrid', S], twilio: ['Twilio', S], marketo: ['Adobe Marketo', S],
  mailgun: ['Mailgun', S], servicenow: ['ServiceNow', S], freshworks: ['Freshworks', S], qualtrics: ['Qualtrics', S], postmark: ['Postmark', S], sparkpost: ['SparkPost', S], 'sage-intacct': ['Sage Intacct', S], 'sap-successfactors': ['SAP SuccessFactors', S],
  workday: ['Workday', S], hubspot: ['HubSpot', S], proofpoint: ['Proofpoint', S], mimecast: ['Mimecast', S], 'cisco-secure-email': ['Cisco Secure Email', S], barracuda: ['Barracuda', S], 'symantec-email-security': ['Symantec Email Security', S],
  'trend-micro': ['Trend Micro', S], 'zoho-mail': ['Zoho Mail', S], hornetsecurity: ['Hornetsecurity', S], 'cloudflare-email-security': ['Cloudflare Email Security', S], fortinet: ['Fortinet', S], sophos: ['Sophos', S], asana: ['Asana', S],
  airtable: ['Airtable', S], intercom: ['Intercom', S], segment: ['Twilio Segment', S], snowflake: ['Snowflake', S], databricks: ['Databricks', S], github: ['GitHub', S], gitlab: ['GitLab', S], loom: ['Loom', S], linkedin: ['LinkedIn', S],
  workplace: ['Workplace from Meta', S], bugcrowd: ['Bugcrowd', S], klaviyo: ['Klaviyo', S], dynatrace: ['Dynatrace', S], palo: ['Palo Alto Networks', S], paloaltonetworks: ['Palo Alto Networks', S], cloudflare: ['Cloudflare', S], sap: ['SAP', S], uber: ['Uber for Business', S],
  pinterest: ['Pinterest', S], tiktok: ['TikTok', S], yandex: ['Yandex', S], ahrefs: ['Ahrefs', S], wiz: ['Wiz', S], vanta: ['Vanta', S], bitwarden: ['Bitwarden', S], dashlane: ['Dashlane', S], egnyte: ['Egnyte', S], mixpanel: ['Mixpanel', S], logmein: ['LogMeIn', S],
};
// Different record names, same product. Merged here and not in the collector, so stored history never changes.
const SAME = { ms: 'azure', ciscocidomain: 'cisco', 'atlassian-sending': 'atlassian', 'adobe-aem': 'adobe', successfactors: 'sap-successfactors', codeium: 'windsurf', palo: 'paloaltonetworks', mg: 'mailgun', readai: 'read-ai', gcai: 'gc-ai' };
export const canon = (key) => SAME[key] || key;
const pretty = (key) => key.split('-').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
export const vendor = (key) => { const v = VENDORS[key]; return v ? { key, name: v[0], ai: v[1] === AI, what: v[2] || '', known: true } : { key, name: pretty(key), ai: false, what: '', known: false }; };
export const BOTS = {
  GPTBot: ['OpenAI', 'collects training data'], 'OAI-SearchBot': ['OpenAI', 'indexes pages for ChatGPT search'], 'ChatGPT-User': ['OpenAI', 'opens a page when a ChatGPT user asks'],
  ClaudeBot: ['Anthropic', 'collects training data'], 'Claude-User': ['Anthropic', 'opens a page when a Claude user asks'], 'Claude-SearchBot': ['Anthropic', 'indexes pages for Claude search'], 'anthropic-ai': ['Anthropic', 'an older name for its crawler'],
  'Google-Extended': ['Google', 'controls use for Gemini training'], PerplexityBot: ['Perplexity', 'indexes pages for its answers'], 'Perplexity-User': ['Perplexity', 'opens a page when a user asks'], CCBot: ['Common Crawl', 'open web archive used for AI training'],
  Bytespider: ['ByteDance', 'collects training data'], 'Applebot-Extended': ['Apple', 'controls use for Apple AI training'], 'Meta-ExternalAgent': ['Meta', 'collects training data'], Amazonbot: ['Amazon', 'crawls for Amazon products such as Alexa'],
  'MistralAI-User': ['Mistral AI', 'opens a page when a user asks'], 'cohere-ai': ['Cohere', 'crawler'], DeepSeekBot: ['DeepSeek', 'crawler'],
};
export const RECORD = { openai: 'openai-domain-verification=dv-…', anthropic: 'anthropic-domain-verification-…=…', cursor: 'cursor-domain-verification-…=…', perplexity: 'perplexity-ai-domain-verification-…=…', 'microsoft-365': 'MS=ms…', docusign: 'docusign=…' };
