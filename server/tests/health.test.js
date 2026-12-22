import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../src/app.js';

describe('GET /api/health', () => {
  it('returns 200 with { status: "ok" }', async () => {
    const response = await request(app).get('/api/health');

    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { status: 'ok' });
  });

  it('returns 404 for unknown API routes', async () => {
    const response = await request(app).get('/api/non-existent-route');

    assert.equal(response.status, 404);
    assert.ok(response.body.error);
  });
});
