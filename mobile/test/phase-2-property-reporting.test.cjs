const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const test = require('node:test');
const ts = require('typescript');

const root = join(__dirname, '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

function loadTypeScript(path, mocks = {}) {
  const filename = join(root, path);
  const output = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: filename,
  }).outputText;
  const module = { exports: {} };
  const localRequire = (specifier) => Object.hasOwn(mocks, specifier) ? mocks[specifier] : require(specifier);
  const execute = new Function('exports', 'require', 'module', '__filename', '__dirname', output);
  execute(module.exports, localRequire, module, filename, dirname(filename));
  return module.exports;
}

const propertyId = '507f1f77bcf86cd799439011';
const reportId = '507f191e810c19729de860ea';
const types = loadTypeScript('src/features/property-reports/types.ts');
const validation = loadTypeScript('src/features/property-reports/validation.ts', {
  '@/features/property-reports/types': types,
});

test('the eight website category values and labels are exact', () => {
  assert.deepEqual(types.PROPERTY_REPORT_CATEGORIES, [
    { value: 'fake_property', label: 'Fake property' },
    { value: 'incorrect_price', label: 'Incorrect price' },
    { value: 'fraudulent_agent', label: 'Fraudulent agent' },
    { value: 'sold_or_rented', label: 'Already sold or rented' },
    { value: 'misleading_photos', label: 'Misleading photos' },
    { value: 'duplicate_advertisement', label: 'Duplicate advertisement' },
    { value: 'suspicious_behavior', label: 'Suspicious behavior' },
    { value: 'other', label: 'Other' },
  ]);
});

test('report validation fixes the target to property, trims values, and omits blank optional fields', () => {
  const result = validation.validatePropertyReport(propertyId.toUpperCase(), {
    category: 'incorrect_price',
    details: '  The advertised price differs from the agent quote.  ',
    reporterName: '  A Public Visitor  ',
    reporterEmail: '  visitor@example.com ',
    reporterPhone: '   ',
  });
  assert.deepEqual(result, {
    errors: {},
    value: {
      targetType: 'property',
      targetId: propertyId,
      category: 'incorrect_price',
      details: 'The advertised price differs from the agent quote.',
      reporterName: 'A Public Visitor',
      reporterEmail: 'visitor@example.com',
    },
  });
});

test('report validation rejects invalid IDs, categories, details, and optional-field bounds', () => {
  const invalid = validation.validatePropertyReport('invalid', {
    category: 'not_a_backend_category',
    details: ' short ',
    reporterName: 'n'.repeat(121),
    reporterEmail: 'invalid-email',
    reporterPhone: 'p'.repeat(41),
  });
  assert.match(invalid.errors.propertyId, /link is invalid/);
  assert.match(invalid.errors.category, /Choose a report reason/);
  assert.match(invalid.errors.details, /10 and 5,000/);
  assert.match(invalid.errors.reporterName, /120/);
  assert.match(invalid.errors.reporterEmail, /valid email/);
  assert.match(invalid.errors.reporterPhone, /40/);
  assert.equal(validation.validatePropertyReport(propertyId, {
    category: 'other', details: 'x'.repeat(5001), reporterName: '', reporterEmail: '', reporterPhone: '',
  }).value, undefined);
  assert.equal(validation.validatePropertyReport(propertyId, {
    category: 'other', details: 'x'.repeat(10), reporterName: '', reporterEmail: '', reporterPhone: '+92 (300) 123 4567',
  }).value.reporterPhone, '+92 (300) 123 4567');
});

test('the reports API posts only the normalized fixed-target payload through the bearer-free client', async () => {
  const requests = [];
  const api = loadTypeScript('src/features/property-reports/api.ts', {
    '@/features/public-interactions/client': {
      publicInteractionClient: {
        post: async (path, body, config) => {
          requests.push({ path, body, config });
          return { data: { data: { id: reportId, status: 'open' } } };
        },
      },
    },
    '@/features/property-reports/validation': validation,
  });
  const payload = {
    targetType: 'property',
    targetId: propertyId,
    category: 'other',
    details: 'The listing information needs a review.',
  };
  assert.deepEqual(await api.submitPropertyReport(payload), { id: reportId, status: 'open' });
  assert.deepEqual(requests, [{ path: '/reports', body: payload, config: undefined }]);
  await assert.rejects(api.submitPropertyReport({ ...payload, targetType: 'agent' }), /report is invalid/);
  await assert.rejects(api.submitPropertyReport({ ...payload, targetId: 'bad' }), /report is invalid/);
});

test('report success must be an open report with a valid ObjectId', async () => {
  const api = loadTypeScript('src/features/property-reports/api.ts', {
    '@/features/public-interactions/client': {
      publicInteractionClient: { post: async () => ({ data: { data: { id: 'bad', status: 'resolved' } } }) },
    },
    '@/features/property-reports/validation': validation,
  });
  await assert.rejects(api.submitPropertyReport({
    targetType: 'property', targetId: propertyId, category: 'other', details: 'A sufficiently long report detail.',
  }), /invalid report confirmation/);
});

test('400, 404, 409, 429, 503, timeout, and offline errors have safe reporting feedback', () => {
  const api = loadTypeScript('src/features/property-reports/api.ts', {
    '@/features/public-interactions/client': { publicInteractionClient: {} },
    '@/features/property-reports/validation': validation,
  });
  const error = (status, message) => ({ isAxiosError: true, response: { status, data: { message } } });
  assert.equal(api.propertyReportErrorMessage(error(400, ['Category is invalid'])), 'Category is invalid');
  assert.equal(api.propertyReportErrorMessage(error(404, 'ignored')), 'This property can no longer be reported.');
  assert.equal(api.propertyReportErrorMessage(error(409, 'A report for this item was recently submitted.')), 'A report for this item was recently submitted.');
  assert.match(api.propertyReportErrorMessage(error(429, 'ignored')), /wait and try again later/i);
  assert.match(api.propertyReportErrorMessage(error(503, 'ignored')), /temporarily unavailable/i);
  assert.match(api.propertyReportErrorMessage({ isAxiosError: true, code: 'ECONNABORTED' }), /timed out/i);
  assert.match(api.propertyReportErrorMessage({ isAxiosError: true, message: 'Network Error' }), /internet connection/i);
});

test('native report UI validates inline, preserves drafts on failure, and blocks duplicate submits', () => {
  const component = read('src/components/marketplace/PropertyReportForm.tsx');
  assert.match(component, /<SelectField/);
  assert.match(component, /<Field[\s\S]*label="Details"/);
  assert.match(component, /<Button[\s\S]*label="Submit report"/);
  assert.match(component, /SafeAreaView/);
  assert.match(component, /KeyboardAvoidingView/);
  assert.match(component, /if \(submittingRef\.current\) return/);
  assert.match(component, /submittingRef\.current = true/);
  assert.match(component, /submittingRef\.current = false/);
  assert.match(component, /setSubmitted\(true\)/);
  assert.match(component, /catch \(requestError\)[\s\S]*setMessage\(propertyReportErrorMessage\(requestError\)\)/);
  assert.doesNotMatch(component, /setDraft\(INITIAL_DRAFT\)|console\.(log|warn|error)/);
});

test('report integration is on property detail only and preserves unrelated Phase 2 actions', () => {
  const screen = read('src/app/property/[id].tsx');
  assert.match(screen, /function AgentPanel[\s\S]*isMongoObjectId\(property\.id\) \? <PropertyReportForm propertyId=\{property\.id\} \/> : null/);
  assert.match(screen, /<PropertyVisitorConversation property=\{property\}>[\s\S]*\{\(openConversation\) => \(/);
  assert.match(screen, /<AgentPanel property=\{property\}>\{contactRow\(openConversation\)\}<\/AgentPanel>/);
  assert.match(screen, /<PropertyContactActions property=\{property\} detailAction="call" \/>/);
  assert.match(screen, /<PropertyContactActions property=\{property\} detailAction="whatsapp" \/>/);
  assert.doesNotMatch(screen, /reporterEmail|reporterPhone|privateLocation|encryptedData|latitude|longitude|location\.address/);
});

test('reporting has no account, visitor-session, buyer, analytics, token, or private-location dependency', () => {
  const sources = [
    read('src/features/property-reports/types.ts'),
    read('src/features/property-reports/validation.ts'),
    read('src/features/property-reports/api.ts'),
    read('src/components/marketplace/PropertyReportForm.tsx'),
  ].join('\n');
  assert.match(read('src/features/property-reports/api.ts'), /publicInteractionClient\.post/);
  assert.doesNotMatch(sources, /apiClient|Authorization|Bearer|X-Visitor-Session|visitorSessionToken|buyer\/|conversation|analytics|console\.(log|warn|error)|privateLocation|encryptedData|latitude|longitude|location\.address/i);
  assert.doesNotMatch(read('src/features/public-interactions/client.ts'), /interceptors|getToken|Authorization|Bearer/);
});

test('protected Phase 0/1 files and Phase 2D1 production files remain byte-for-byte unchanged', () => {
  const expected = {
    'src/config/env.ts': '90830B9CE5CF195FC681640F1357BEFB83ECBD564219E102E02925938CD0D4C6',
    'src/lib/secure-storage.ts': '95CA7FF2CF0A2609DBAC2F076AFF45F18275DB92DD1B5C3099AF2D862C18FF56',
    'src/features/auth/session-store.ts': 'C5290985E62A08730493BE8604B07A2CE1A053D08E88636A6EAFBFB3698ED7BB',
    'src/app/_layout.tsx': '1951511D405FF8846431F1939D07CAF1BE559A0E19DFE52B2A0A4D918F7FFF32',
    'src/app/properties.tsx': '1871C1BAD3CE22CDB98F8D177152956D3B8264AF09E363A3A7DCCAC5BD66AC28',
    'src/components/marketplace/RemoteImage.tsx': 'E49324681D615A3F1687853261FBF334764D6D18B236752C7F00B6A8B7156BD9',
    'app.config.ts': '8B9362F83F656AEC4A5554DC81B36B3B0FCA20070CDDD6A70ABF280C7667B9DD',
    'test/baseline-stabilization.test.cjs': 'DE1BE3B80A62815E405D29D988B756B8A7B7F23FF862F0903C85D65E164F6422',
    'test-api-policy.json': '6EB01409457D3BFACAD258209BC3652A24F58AA07E3ECE0458E0BFBF116A9969',
    'src/features/public-interactions/client.ts': 'D34EE070267F12C44E2F0D89730A2EA2F1E7315BC2D4CC45962181592D560259',
    'src/features/property-conversations/types.ts': 'F83E7269EADAFC38BF2DF895B1D749D8C5AA29BFB7CDD743587EA1D876BCF117',
    'src/features/property-conversations/api.ts': 'FD3419276ED547858D432443E95EEB871BE35516A8BBA4C5005E3FDE19773639',
    'src/features/property-conversations/storage.ts': '8E5AFEB6F0F25931FB2CC3610AE0EF6E289595D19BC1FCB9356F005D40F3BB54',
    'src/features/property-conversations/validation.ts': '219A99F5DE8C6E76009A2DF880A0BC9BC9BEDA3CE7E7AFB15C033860A8CDCE70',
    'src/components/marketplace/PropertyVisitorConversation.tsx': '1768B5AA16A5D18B19B47137BA048C6A1DDFE7D67924C73D1A967ECD59ACBB97',
    'src/components/marketplace/PropertyContactActions.tsx': '6CC6E1261FE365BFCCD03A9E96408DC299526F9E58F4BDC8D29A9ED0D37115F7',
    'src/features/property-details/analytics.ts': '292D3DD736026FD3FFF3DCA766A6503123B369EEE48BD78F81CA7DB56F93C133',
    'src/features/property-details/contact-actions.ts': '7A4D77B81BEA23673A9CD9B23D7C4E8EF20F2AE42004897ABD24C2A965A62641',
    'src/features/property-details/use-property-view-analytics.ts': '7261E3335BC233A4EA77F0CF246C02F4A894B6E71A2EC000CDA331031D53723A',
  };
  for (const [path, hash] of Object.entries(expected)) {
    const actual = createHash('sha256').update(readFileSync(join(root, path))).digest('hex').toUpperCase();
    assert.equal(actual, hash, path);
  }
});
