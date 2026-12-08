// Synthetic fixtures used only by local integration tests.
const assert = require('node:assert/strict');

function fixtureDocuments(card = { mimeType: 'image/jpeg', data: Buffer.from([255,216,255,1,255,217]).toString('base64') }) {
  return {
    nationalId: card,
    birthCertificate: { mimeType: 'image/jpeg', data: Buffer.from([255,216,255,2,255,217]).toString('base64') },
    criminalRecord: { mimeType: 'image/jpeg', data: Buffer.from([255,216,255,3,255,217]).toString('base64') },
  };
}

async function reviewAllWorkerDocuments(request, server, workerId, adminToken) {
  const listed = await request(server, { pathname: '/api/admin/users?role=WORKER', token: adminToken });
  assert.equal(listed.status, 200);
  const worker = listed.json.users.find(row => row.id === workerId);
  for (const kind of Object.keys(fixtureDocuments())) {
    const entry = worker.identityDocuments[kind];
    assert.equal(entry.present, true);
    const reviewed = await request(server, {
      method: 'PUT', pathname: '/api/admin/workers/' + workerId + '/documents/' + kind + '/review',
      token: adminToken, body: { review: 'APPROVED', expectedRevision: entry.revision },
    });
    assert.equal(reviewed.status, 200);
  }
}

async function submitAndReviewWorkerDocuments(request, server, actor, adminToken) {
  const submitted = await request(server, {
    method: 'PUT', pathname: '/api/users/worker-onboarding', token: actor.token,
    body: {
      name: 'متخصص آزمایشی', nationalId: '1098765432', birthDate: '1368/05/12',
      address: 'نشانی آزمایشی', city: 'تهران', bankSheba: 'IR120000000000000000000000',
      identityDocuments: fixtureDocuments(),
    },
  });
  assert.equal(submitted.status, 200);
  await reviewAllWorkerDocuments(request, server, actor.user.id, adminToken);
}

module.exports = { fixtureDocuments, reviewAllWorkerDocuments, submitAndReviewWorkerDocuments };
