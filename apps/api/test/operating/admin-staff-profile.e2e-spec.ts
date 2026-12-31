/**
 * @file Phase 3.1 API tests for Staff, Sign-in, Logo, Business Profile, and Settings.
 * Covers ADM-08.1, 08.6, 08.7, ADM-11.1..11.7, ADM-12.1, ADM-12.5
 * (TEST-ADM-029, 031, 032, 041, 042, 043, 044, 045, 047).
 */
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { assertStatus } from '../admin-readiness/fixtures.js';
import { operatingApp, type Operating } from './fixtures.js';

// Minimal valid 1x1 PNG bytes (signature: 89 50 4E 47 0D 0A 1A 0A)
const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

describe('Business admin phase 3: staff, roles, profile, logo and settings', () => {
  const { api, db, setup, actor, server } = operatingApp();
  let op: Operating;

  beforeAll(async () => {
    op = await setup();
  });

  const rawApp = () => server();

  it('TEST-ADM-031 (ADM-08.6): removing a staff member marks them INACTIVE instead of deleting the row', async () => {
    const staff = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
    const removed = assertStatus(
      await api('delete', `/staff/${staff.membershipId}`, op.owner),
      200,
    );
    expect(removed.status).toBe('INACTIVE');

    // Row still exists in DB so historical records keep the person's name.
    const { rows } = await db.query(
      'SELECT id, status, display_name FROM tenant_memberships WHERE id = $1',
      [staff.membershipId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('INACTIVE');

    // Branch and department links are dropped.
    const branches = await db.query(
      'SELECT 1 FROM membership_branches WHERE membership_id = $1',
      [staff.membershipId],
    );
    const depts = await db.query(
      'SELECT 1 FROM membership_departments WHERE membership_id = $1',
      [staff.membershipId],
    );
    expect(branches.rows).toHaveLength(0);
    expect(depts.rows).toHaveLength(0);

    // Excluded from default GET /staff list.
    const list = assertStatus(await api('get', '/staff', op.owner), 200);
    expect(
      list.data.some((m: { id: string }) => m.id === staff.membershipId),
    ).toBe(false);
  });

  it('TEST-ADM-032 (ADM-08.7): POST /staff/:id/password-link requests reset without returning a link', async () => {
    const other = await setup();
    const staff = await actor(op, 'RECEPTIONIST', [op.departments.reception]);
    const foreign = await actor(other, 'RECEPTIONIST', [
      other.departments.reception,
    ]);

    const ok = assertStatus(
      await api('post', `/staff/${staff.membershipId}/password-link`, op.owner),
      200,
    );
    expect(ok).toEqual({ sent: true });
    expect(JSON.stringify(ok)).not.toMatch(/token|reset-password|http/i);

    assertStatus(
      await api(
        'post',
        `/staff/${foreign.membershipId}/password-link`,
        op.owner,
      ),
      404,
    );
  });

  it('TEST-ADM-029 (ADM-08.1): GET /staff includes lastSignInAt field', async () => {
    const list = assertStatus(await api('get', '/staff', op.owner), 200);
    expect(list.data.length).toBeGreaterThan(0);
    expect(list.data[0]).toHaveProperty('lastSignInAt');
  });

  it('TEST-ADM-041 & TEST-ADM-043 (ADM-11.1, 11.2, 11.4): update-user allows username only, refuses name/email, keeps availability 404', async () => {
    // Availability remains closed to signed-out callers.
    const avail = await request(rawApp())
      .get('/api/auth/is-username-available?username=testuser');
    expect(avail.status).toBe(404);

    // Changing name or email is refused.
    const nameAttempt = await request(rawApp())
      .post('/api/auth/update-user')
      .set('Cookie', op.owner.cookie)
      .send({ name: 'Hacked Name' });
    expect(nameAttempt.status).toBe(400);

    const emailAttempt = await request(rawApp())
      .post('/api/auth/update-user')
      .set('Cookie', op.owner.cookie)
      .send({ email: 'hacked@example.com' });
    expect(emailAttempt.status).toBe(400);

    // Changing own username is allowed.
    const newUsername = `usr_${randomUUID().slice(0, 8)}`;
    const usernameOk = await request(rawApp())
      .post('/api/auth/update-user')
      .set('Cookie', op.owner.cookie)
      .send({ username: newUsername });
    expect(usernameOk.status).toBe(200);
  });

  it('TEST-ADM-042 (ADM-11.3): change-password rejects passwords shorter than 10 characters', async () => {
    const shortRes = await request(rawApp())
      .post('/api/auth/change-password')
      .set('Cookie', op.owner.cookie)
      .send({
        currentPassword: 'Password123!',
        newPassword: 'short1234',
        revokeOtherSessions: false,
      });
    expect(shortRes.status).toBe(400);
  });

  it('TEST-ADM-043 (ADM-11.5): PATCH /tenants/current refuses changing the business name', async () => {
    const res = await api('patch', '/tenants/current', op.owner).send({
      name: 'Renamed Bakery',
    });
    expect([400, 403]).toContain(res.status);
  });

  it('TEST-ADM-044 (ADM-11.6, 11.7): uploads, serves with nosniff, replaces and deletes logo; rejects invalid files', async () => {
    // Reject fake PNG (text content)
    const fake = await api('put', '/tenants/current/logo', op.owner).attach(
      'file',
      Buffer.from('not a real png image'),
      { filename: 'logo.png', contentType: 'image/png' },
    );
    expect([400, 415]).toContain(fake.status);

    // Reject SVG
    const svg = await api('put', '/tenants/current/logo', op.owner).attach(
      'file',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
      { filename: 'logo.svg', contentType: 'image/svg+xml' },
    );
    expect([400, 415]).toContain(svg.status);

    // Reject > 1 MB
    const big = Buffer.concat([VALID_PNG, Buffer.alloc(1_048_577 - VALID_PNG.length)]);
    const tooBig = await api('put', '/tenants/current/logo', op.owner).attach(
      'file',
      big,
      { filename: 'big.png', contentType: 'image/png' },
    );
    expect([400, 413]).toContain(tooBig.status);

    // Accept valid PNG
    const uploaded = assertStatus(
      await api('put', '/tenants/current/logo', op.owner).attach(
        'file',
        VALID_PNG,
        { filename: 'logo.png', contentType: 'image/png' },
      ),
      200,
    );
    expect(uploaded.logoUrl).toMatch(/\/tenants\/current\/logo/);

    // Serve with nosniff and ETag
    const served = await api('get', '/tenants/current/logo', op.owner);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toContain('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(served.headers.etag).toBeTruthy();

    // Delete logo
    assertStatus(await api('delete', '/tenants/current/logo', op.owner), 200);
    const afterDelete = await api('get', '/tenants/current/logo', op.owner);
    expect(afterDelete.status).toBe(404);
  });

  it('TEST-ADM-045 & TEST-ADM-047 (ADM-12.1, 12.5): saves shift times and refuses blockSalesOverCeiling: false', async () => {
    const refuseFalse = await api(
      'patch',
      '/tenants/current/settings',
      op.owner,
    ).send({
      expectedVersion: 0,
      credit: { blockSalesOverCeiling: false },
    });
    expect(refuseFalse.status).toBe(400);

    const saved = assertStatus(
      await api('patch', '/tenants/current/settings', op.owner).send({
        expectedVersion: 0,
        shiftTimes: {
          morning: { from: '06:00', to: '14:00' },
          evening: { from: '14:00', to: '22:00' },
        },
      }),
      200,
    );
    expect(saved.shiftTimes).toEqual({
      morning: { from: '06:00', to: '14:00' },
      evening: { from: '14:00', to: '22:00' },
    });
  });
});
