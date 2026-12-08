const crypto = require('node:crypto');

const KINDS = Object.freeze(['nationalId', 'birthCertificate', 'criminalRecord']);
const LABELS = Object.freeze({
  nationalId: 'تصویر کارت ملی',
  birthCertificate: 'کپی شناسنامه',
  criminalRecord: 'گواهی عدم سوءپیشینه',
});
const REVIEWS = new Set(['PENDING', 'APPROVED', 'REJECTED']);
const DOCUMENT_ID = /^wd_[0-9a-f]{32}$/;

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

function parseDocuments(payload, parseFile) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { error: 'هر سه مدرک هویتی الزامی هستند.' };
  }
  const files = {};
  for (const kind of KINDS) {
    const file = parseFile(payload[kind]);
    if (file.error) return { error: LABELS[kind] + ': ' + file.error };
    files[kind] = file;
  }
  return { files };
}

function deleteDocuments(storage, ids) {
  for (const id of new Set(ids.filter(Boolean))) {
    try { storage.deleteWorkerDocument(id); } catch { /* Private, unreferenced file; no public URL. */ }
  }
}

function uploadDocuments(storage, files) {
  const docs = {};
  try {
    for (const kind of KINDS) {
      const file = files[kind];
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
  revision, approvedDocuments, parseDocuments, uploadDocuments, deleteDocuments,
};
