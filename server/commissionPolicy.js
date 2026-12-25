// D-77: one company per existing deployment/SQLite database. This stores rates,
// not payments; publishing a rate never rewrites a completed order.
const DEFAULT_COMMISSION_BPS = 2500;
const RULE_KEYS = Object.freeze(['baseWage', 'overtime', 'tools', 'ancillary', 'goldenPremium']);
const DEFAULT_COMMISSION_RULES = Object.freeze({
  baseWage: true,
  overtime: false,
  tools: false,
  ancillary: false,
  goldenPremium: false,
});
// Published rows created before component rules keep the previous base:
// final amount minus tools. New default versions use DEFAULT_COMMISSION_RULES.
const LEGACY_COMMISSION_RULES = Object.freeze({
  baseWage: true,
  overtime: true,
  tools: false,
  ancillary: true,
  goldenPremium: true,
});

function rateToBasisPoints(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) return null;
  const scaled = value * 100;
  const rounded = Math.round(scaled);
  return Math.abs(scaled - rounded) < 1e-9 ? rounded : null;
}

function cloneRules(rules) {
  return {
    baseWage: rules.baseWage === true,
    overtime: rules.overtime === true,
    tools: rules.tools === true,
    ancillary: rules.ancillary === true,
    goldenPremium: rules.goldenPremium === true,
  };
}

function parseRules(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (Object.keys(value).length !== RULE_KEYS.length) return null;
  const rules = {};
  for (const key of RULE_KEYS) {
    if (typeof value[key] !== 'boolean') return null;
    rules[key] = value[key];
  }
  return rules;
}

function parseStoredRules(raw) {
  if (raw == null || raw === '') return cloneRules(LEGACY_COMMISSION_RULES);
  try {
    return parseRules(JSON.parse(raw));
  } catch {
    return null;
  }
}

function createCommissionPolicy({ database, transaction }) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS commission_policy_versions (
      version INTEGER PRIMARY KEY CHECK (version > 0),
      rateBps INTEGER NOT NULL CHECK (rateBps BETWEEN 0 AND 10000),
      createdAt TEXT NOT NULL,
      actor TEXT NOT NULL
    );
    CREATE TRIGGER IF NOT EXISTS commission_policy_no_update
    BEFORE UPDATE ON commission_policy_versions
    BEGIN SELECT RAISE(ABORT, 'commission policy history is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS commission_policy_no_delete
    BEFORE DELETE ON commission_policy_versions
    BEGIN SELECT RAISE(ABORT, 'commission policy history is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS commission_policy_no_replace
    BEFORE INSERT ON commission_policy_versions
    WHEN EXISTS (SELECT 1 FROM commission_policy_versions WHERE version = NEW.version)
    BEGIN SELECT RAISE(ABORT, 'commission policy history is immutable'); END;
  `);
  const columns = new Set(database.prepare('PRAGMA table_info(commission_policy_versions)').all().map(column => column.name));
  if (!columns.has('rulesJson')) {
    database.exec('ALTER TABLE commission_policy_versions ADD COLUMN rulesJson TEXT');
  }
  const latest = database.prepare('SELECT version, rateBps, rulesJson, createdAt FROM commission_policy_versions ORDER BY version DESC LIMIT 1');
  const insert = database.prepare('INSERT INTO commission_policy_versions (version, rateBps, rulesJson, createdAt, actor) VALUES (?, ?, ?, ?, ?)');
  function read() {
    const row = latest.get();
    if (!row) {
      return {
        version: 0,
        ratePercent: DEFAULT_COMMISSION_BPS / 100,
        effectiveAt: null,
        rules: cloneRules(DEFAULT_COMMISSION_RULES),
      };
    }
    const rules = parseStoredRules(row.rulesJson);
    if (!rules) throw new Error('INVALID_COMMISSION_RULES');
    return { version: row.version, ratePercent: row.rateBps / 100, effectiveAt: row.createdAt, rules };
  }
  function publish(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return { code: 'invalid' };
    const keys = Object.keys(input);
    const allowed = keys.every(key => key === 'ratePercent' || key === 'expectedVersion' || key === 'rules');
    if (!allowed || !Object.hasOwn(input, 'ratePercent') || !Object.hasOwn(input, 'expectedVersion') ||
        !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 0) return { code: 'invalid' };
    const bps = rateToBasisPoints(input.ratePercent);
    if (bps === null) return { code: 'invalid' };
    const submittedRules = Object.hasOwn(input, 'rules') ? parseRules(input.rules) : undefined;
    if (Object.hasOwn(input, 'rules') && !submittedRules) return { code: 'invalid' };
    return transaction(() => {
      const current = read();
      if (current.version !== input.expectedVersion) return { code: 'conflict', policy: current };
      const rules = submittedRules || cloneRules(current.rules);
      insert.run(current.version + 1, bps, JSON.stringify(rules), new Date().toISOString(), 'admin');
      return { code: 'ok', policy: read() };
    });
  }
  return { read, publish };
}

module.exports = {
  createCommissionPolicy,
  rateToBasisPoints,
  DEFAULT_COMMISSION_RULES,
  LEGACY_COMMISSION_RULES,
  parseRules,
  cloneRules,
};
