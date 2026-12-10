const crypto = require('node:crypto');

const KINDS = Object.freeze(['nationalId', 'birthCertificate', 'criminalRecord']);
const LABELS = Object.freeze({
  nationalId: 'تصویر کارت ملی',
  birthCertificate: 'کپی شناسنامه',
  criminalRecord: 'گواهی عدم سوءپیشینه',
});
const REVIEWS = new Set(['PENDING', 'APPROVED', 'REJECTED']);
const DOCUMENT_ID = /^wd_[0-9a-f]{32}$/;

// A changed legal name or national ID must be re-verified against the national ID;
// a changed birth date must be re-verified against the birth certificate.
const FIELD_DOCUMENT_REQUIREMENTS = Object.freeze({
  name: Object.freeze(['nationalId']),
  nationalId: Object.freeze(['nationalId']),
  birthDate: Object.freeze(['birthCertificate']),
});

function normalizedDocuments(value) {
  const result = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
  for (const kind of KINDS) {
    const doc = value[kind];
    if (doc && typeof doc.documentId === 'string' && DOCUMENT_ID.test(doc.documentId)) {
      result[kind] = {
        documentId: doc.documentId,
        review: REVIEWS.has(doc.review) ? doc.review : 'PENDING',
      };
    }
  }
  return result;
}

function requiredReplacementKinds(previous, next) {
  const required = new Set();
  const existingDocs = normalizedDocuments(previous?.workerIdentityDocuments);
  for (const [field, kinds] of Object.entries(FIELD_DOCUMENT_REQUIREMENTS)) {
    const before = typeof previous?.[field] === 'string' ? previous[field].trim() : '';
    const after = typeof next?.[field] === 'string' ? next[field].trim() : '';
    // An empty initial value is not a replacement unless a matching document
    // is already on record. Filling a legacy blank must not retain an old approval.
    if (before !== after) {
      for (const kind of kinds) if (before || existingDocs[kind]) required.add(kind);
    }
  }
  return KINDS.filter(kind => required.has(kind));
}

function submissionStatus(currentStatus, value, updatedKinds = [], previousValue = value) {
  if (currentStatus === 'BLOCKED') return 'BLOCKED';
  const docs = normalizedDocuments(value);
  if (KINDS.some(kind => docs[kind]?.review === 'REJECTED')) return 'REJECTED';
  if (currentStatus === 'REJECTED') {
    const previous = normalizedDocuments(previousValue);
    const unresolvedKinds = KINDS.filter(kind => !previous[kind] || previous[kind].review === 'REJECTED');
    if (!unresolvedKinds.length || !unresolvedKinds.every(kind => updatedKinds.includes(kind))) {
      return 'REJECTED';
    }
  }
  if (currentStatus === 'REJECTED' || KINDS.some(kind => !docs[kind] || docs[kind].review !== 'APPROVED')) return 'PENDING_VERIFICATION';
  return currentStatus;
}

function readDocuments(raw) {
  try {
    return normalizedDocuments(JSON.parse(raw || '{}'));
  } catch {
    return {};
  }
}

function revision(doc) {
  return crypto.createHash('sha256').update(doc.documentId + ':' + doc.review).digest('hex');
}

function summarizeDocuments(value) {
  const docs = normalizedDocuments(value);
  return Object.fromEntries(KINDS.map(kind => {
    const doc = docs[kind];
    return [kind, doc ? { present: true, review: doc.review, revision: revision(doc) } : { present: false, review: 'MISSING' }];
  }));
}

function approvedDocuments(value, storage) {
  const docs = normalizedDocuments(value);
  const uniqueIds = new Set(KINDS.map(kind => docs[kind]?.documentId));
  return uniqueIds.size === KINDS.length && KINDS.every(kind => {
    const doc = docs[kind];
    return doc && doc.review === 'APPROVED' && storage.hasWorkerDocument(doc.documentId);
  });
}

function parseDocumentUpdates(payload, parseFile) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { error: 'identityDocuments must be an object.' };
  const unknownKinds = Object.keys(payload).filter(kind => !KINDS.includes(kind));
  if (unknownKinds.length) return { error: 'مدرک هویتی نامعتبر است.' };
  const files = {};
  for (const kind of KINDS) {
    const value = payload[kind];
    if (value === undefined || value === null || value === '') continue;
    const file = parseFile(value);
    if (file.error) return { error: LABELS[kind] + ': ' + file.error };
    files[kind] = file;
  }
  return { files };
}

function parseDocuments(payload, parseFile) {
  const parsed = parseDocumentUpdates(payload, parseFile);
  if (parsed.error) return parsed;
  for (const kind of KINDS) {
    if (!parsed.files[kind]) {
      const missing = parseFile(undefined);
      return { error: LABELS[kind] + ': ' + (missing.error || 'required') };
    }
  }
  return parsed;
}

function mergeDocuments(existing, updates) {
  const merged = normalizedDocuments(existing);
  const incoming = normalizedDocuments(updates);
  for (const kind of KINDS) if (incoming[kind]) merged[kind] = incoming[kind];
  return merged;
}
function deleteDocuments(storage, ids) {
  for (const id of new Set(ids.filter(Boolean))) {
    try { storage.deleteWorkerDocument(id); } catch { /* Private, unreferenced file; no public URL. */ }
  }
}

function uploadDocuments(storage, files, options = {}) {
  const allowPartial = options.allowPartial === true;
  const docs = {};
  try {
    for (const kind of KINDS) {
      const file = files[kind];
      if (!file) {
        if (allowPartial) continue;
        throw new Error('Missing parsed file for ' + kind);
      }
      const saved = storage.uploadWorkerDocument({ buffer: file.buffer, ext: file.ext });
      docs[kind] = { documentId: saved.documentId, review: 'PENDING' };
    }
    return docs;
  } catch (error) {
    deleteDocuments(storage, Object.values(docs).map(doc => doc.documentId));
    throw error;
  }
}
module.exports = {
  KINDS, LABELS, normalizedDocuments, readDocuments, summarizeDocuments,
  revision, approvedDocuments, requiredReplacementKinds, submissionStatus, parseDocumentUpdates, parseDocuments, mergeDocuments, uploadDocuments, deleteDocuments,
};
