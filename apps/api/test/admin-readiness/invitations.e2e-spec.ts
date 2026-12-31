import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import request from 'supertest';
import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  assertAbsentKeys,
  assertStatus,
  readinessApp,
  setPlan,
  type Identity,
  type Tenant,
} from './fixtures.js';

const send = vi.hoisted(() =>
  vi.fn<(message: { to: string; html: string }) => Promise<unknown>>(),
);
vi.mock('resend', () => ({
  Resend: class {
    emails = { send };
  },
}));

const inviteList = '/staff/invitations';
const freshEmail = () => `j${randomUUID()}@cadence.test`;
const hash = (token: string) =>
  createHash('sha256').update(token).digest('hex');

describe('ADM-06 staff invitations', () => {
  beforeAll(() => {
    vi.stubEnv('RESEND_API_KEY', 'test-resend-key');
    vi.stubEnv('SENDER_EMAIL', 'sender@cadence.test');
    send.mockResolvedValue({ data: { id: 'test-message' }, error: null });
  });
  afterAll(() => vi.unstubAllEnvs());

  const { api, audit, db, identity, member, server, tenant } = readinessApp();
  let owner: Tenant;
  let foreign: Tenant;

  beforeAll(async () => {
    foreign = await tenant();
  });

  beforeEach(async () => {
    owner = await tenant();
  });

  const payload = (email: string, from = owner) => ({
    email,
    displayName: 'Invited Staff',
    roleKey: 'RECEPTIONIST',
    branchIds: [from.branchId],
    departmentIds: [from.departmentId],
  });
  const invite = (email: string, from = owner, key = randomUUID()) =>
    api('post', '/staff', from)
      .set('Idempotency-Key', key)
      .send(payload(email, from));
  const accept = (token: string, user?: Identity, key = randomUUID()) =>
    api('post', '/invitations/accept', user)
      .set('Idempotency-Key', key)
      .send({ token });
  const preview = (token: string) =>
    api('get', '/invitations/preview').query({ token });
  const resend = (id: string) =>
    api('post', `${inviteList}/${id}/resend`, owner).set(
      'Idempotency-Key',
      randomUUID(),
    );
  const revoke = (id: string, actor = owner) =>
    api('delete', `${inviteList}/${id}`, actor);

  async function stored(id: string) {
    const { rows } = await db.query(
      'SELECT * FROM staff_invitations WHERE id = $1',
      [id],
    );
    expect(rows).toHaveLength(1);
    return rows[0];
  }

  function lastToken(email: string) {
    const message = send.mock.calls
      .map(([mail]) => mail)
      .reverse()
      .find((mail) => mail.to === email);
    expect(message).toBeDefined();
    const link = message!.html.match(
      /https?:\/\/[^"\s<>]+\/invitations\/accept\?token=[^"\s<>&]+/,
    )?.[0];
    expect(link).toBeDefined();
    return new URL(link!).searchParams.get('token')!;
  }

  async function issued(email = freshEmail()) {
    const body = assertStatus(await invite(email), 202);
    return { email, id: body.id as string, token: lastToken(email) };
  }

  it('TEST-ADM-INV-001 normalizes email, stores a hash and limits token disclosure to delivery', async () => {
    const email = freshEmail();
    const log = ['log', 'warn', 'error', 'debug', 'verbose'].map((level) =>
      vi.spyOn(Logger.prototype, level as 'log'),
    );
    try {
      const now = Date.now();
      const response = await invite(` ${email.toUpperCase()} `);
      const body = assertStatus(response, 202);
      const token = lastToken(email);
      const row = await stored(body.id);
      expect(row.email).toBe(email);
      expect(row.token_hash).toMatch(/^[a-f0-9]{64}$/);
      expect(row.token_hash).toBe(hash(token));
      expect(Buffer.from(token, 'base64url')).toHaveLength(32);
      expect(row.expires_at.getTime()).toBeGreaterThanOrEqual(
        now + 7 * 86400_000,
      );
      expect(row.expires_at.getTime()).toBeLessThanOrEqual(
        Date.now() + 7 * 86400_000,
      );
      expect(
        send.mock.calls.filter(([mail]) => mail.to === email),
      ).toHaveLength(1);
      assertAbsentKeys(body, /token|hash/i);
      expect(response.text).not.toContain(token);
      expect(
        JSON.stringify(log.flatMap((spy) => spy.mock.calls)),
      ).not.toContain(token);
      expect(await audit(owner, 'staff:invitation:create', body.id)).toEqual({
        roleKey: 'RECEPTIONIST',
        branchCount: 1,
        departmentCount: 1,
      });
    } finally {
      for (const spy of log) spy.mockRestore();
    }
  });

  it('TEST-ADM-INV-002 rejects escalation and invalid assignments', async () => {
    const manager = await member(owner, 'MANAGER');
    const sendAs = (actor: Identity & { tenantId: string }, changes: object) =>
      api('post', '/staff', actor)
        .set('Idempotency-Key', randomUUID())
        .send({ ...payload(freshEmail()), ...changes });
    assertStatus(
      await sendAs(manager, { roleKey: 'OWNER' }),
      403,
      'ROLE_ASSIGNMENT_FORBIDDEN',
    );
    const scopedManagerKey = 'INVITE_ONLY_MANAGER';
    assertStatus(
      await api('post', '/roles', owner).send({
        code: scopedManagerKey,
        name: 'Invite only manager',
        baseRoleKey: 'MANAGER',
        permissions: ['staff:manage'],
      }),
      201,
    );
    const scopedManager = await member(owner, scopedManagerKey);
    assertStatus(
      await sendAs(scopedManager, { roleKey: 'MANAGER' }),
      403,
      'ROLE_ASSIGNMENT_FORBIDDEN',
    );
    assertStatus(
      await sendAs(manager, {
        branchIds: [foreign.branchId],
        departmentIds: [],
      }),
      403,
      'SCOPE_FORBIDDEN',
    );
    const fresh = await tenant();
    await db.query("UPDATE departments SET status = 'INACTIVE' WHERE id = $1", [
      fresh.departmentId,
    ]);
    const invalidDepartment = await invite(freshEmail(), fresh);
    expect([400, 409]).toContain(invalidDepartment.status);
    expect(invalidDepartment.body.code).toEqual(expect.any(String));
  });

  it('TEST-ADM-INV-003 permits one pending invitation under concurrent duplicate requests', async () => {
    const email = freshEmail();
    const results = await Promise.all([
      invite(email),
      invite(email.toUpperCase()),
    ]);
    expect(
      results.map((result) => result.status).sort((a, b) => a - b),
    ).toEqual([202, 409]);
    const winner = results.find((result) => result.status === 202)!;
    expect(
      assertStatus(
        results.find((result) => result.status === 409)!,
        409,
        'CONFLICT',
      ).details.invitationId,
    ).toBe(winner.body.id);
    expect(await stored(winner.body.id)).toMatchObject({
      email,
      status: 'PENDING',
    });
    expect(
      assertStatus(await invite(email), 409, 'CONFLICT').details.invitationId,
    ).toBe(winner.body.id);
  });

  it('TEST-ADM-INV-004 refuses to invite an existing member', async () => {
    const existing = await member(owner, 'RECEPTIONIST');
    assertStatus(await invite(existing.email), 409, 'ALREADY_MEMBER');
  });

  it('TEST-ADM-INV-005 preserves invitations when delivery fails', async () => {
    send.mockRejectedValueOnce(new Error('Synthetic mail outage'));
    const response = assertStatus(await invite(freshEmail()), 202);
    expect(response.delivery).toBe('FAILED');
    expect(await stored(response.id)).toMatchObject({ status: 'PENDING' });
  });

  it('TEST-ADM-INV-005 preserves invitations when delivery is unconfigured', async () => {
    const original = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      const email = freshEmail();
      const response = assertStatus(await invite(email), 202);
      expect(response.delivery).toBe('SKIPPED');
      expect(await stored(response.id)).toMatchObject({ status: 'PENDING' });
      expect(send.mock.calls.some(([mail]) => mail.to === email)).toBe(false);
    } finally {
      if (original !== undefined) process.env.RESEND_API_KEY = original;
    }
  });

  it('TEST-ADM-INV-006 counts pending invitations and releases the seat on revocation', async () => {
    const fresh = await tenant();
    await setPlan(db, fresh.tenantId, { maxStaff: 2 });
    const pending = assertStatus(await invite(freshEmail(), fresh), 202);
    expect(
      assertStatus(await invite(freshEmail(), fresh), 403, 'PLAN_LIMIT_REACHED')
        .details,
    ).toEqual({ limit: 2, current: 2, entitlement: 'maxStaff' });
    assertStatus(await revoke(pending.id, fresh), 204);
    assertStatus(await invite(freshEmail(), fresh), 202);
  });

  it('TEST-ADM-INV-007 replays the same invite and delivers once', async () => {
    const key = randomUUID();
    const email = freshEmail();
    const first = assertStatus(await invite(email, owner, key), 202);
    expect(assertStatus(await invite(email, owner, key), 202)).toEqual(first);
    assertStatus(
      await invite(freshEmail(), owner, key),
      409,
      'IDEMPOTENCY_CONFLICT',
    );
    expect(send.mock.calls.filter(([mail]) => mail.to === email)).toHaveLength(
      1,
    );
  });

  it('TEST-ADM-INV-008 lists state, rotates tokens, limits resends and revokes', async () => {
    const { email, id, token } = await issued();
    const list = async (status: string) =>
      assertStatus(
        await api('get', inviteList, owner).query({ status, pageSize: 100 }),
        200,
      ).data;
    expect(await list('PENDING')).toContainEqual(
      expect.objectContaining({ id, status: 'PENDING' }),
    );
    const {
      rows: [expired],
    } = await db.query(
      "UPDATE staff_invitations SET expires_at = now() - interval '1 day' WHERE id = $1 RETURNING expires_at",
      [id],
    );
    expect(await list('EXPIRED')).toContainEqual(
      expect.objectContaining({ id, status: 'EXPIRED' }),
    );
    for (let index = 0; index < 5; index++) assertStatus(await resend(id), 200);
    const row = await stored(id);
    expect(row.resend_count).toBe(5);
    expect(row.expires_at.getTime()).toBeGreaterThan(
      expired.expires_at.getTime(),
    );
    expect(row.token_hash).toBe(hash(lastToken(email)));
    expect(row.token_hash).not.toBe(hash(token));
    assertStatus(await preview(token), 404);
    assertStatus(await resend(id), 429, 'RATE_LIMITED');
    assertStatus(await revoke(id, foreign), 404, 'RESOURCE_NOT_FOUND');
    assertStatus(await revoke(id), 204);
    expect(await list('REVOKED')).toContainEqual(
      expect.objectContaining({ id, status: 'REVOKED' }),
    );
    expect(await audit(owner, 'staff:invitation:resend', id)).toEqual({
      roleKey: 'RECEPTIONIST',
      branchCount: 1,
      departmentCount: 1,
    });
    expect(await audit(owner, 'staff:invitation:revoke', id)).toEqual({
      roleKey: 'RECEPTIONIST',
      branchCount: 1,
      departmentCount: 1,
    });
  });

  it('TEST-ADM-INV-009/010/011 protects preview and accepts only the verified invitee', async () => {
    const issuedInvite = await issued();
    const { email, id, token } = issuedInvite;
    const unverified = await identity(email, false);
    const unrelated = await identity();
    expect(assertStatus(await preview(token), 200)).toEqual({
      tenantName: owner.name,
      roleName: expect.any(String),
      inviterName: expect.any(String),
      expiresAt: expect.any(String),
      emailHint: 'j***@cadence.test',
      displayName: 'Invited Staff',
      hasAccount: false,
    });
    for (const account of [unverified, unrelated]) {
      const response = await accept(token, account);
      assertStatus(response, 403, 'SCOPE_FORBIDDEN');
      expect(response.text).not.toContain(email);
    }
    assertStatus(await accept(token), 401, 'AUTH_REQUIRED');
    await db.query('UPDATE "user" SET email_verified = true WHERE id = $1', [
      unverified.userId,
    ]);
    const key = randomUUID();
    const response = assertStatus(await accept(token, unverified, key), 200);
    expect(response).toMatchObject({
      tenantId: owner.tenantId,
      membershipId: expect.any(String),
    });
    expect(assertStatus(await accept(token, unverified, key), 200)).toEqual(
      response,
    );
    expect(await stored(id)).toMatchObject({
      status: 'ACCEPTED',
      accepted_membership_id: response.membershipId,
    });
    const membership = assertStatus(
      await api('get', '/me', { ...unverified, tenantId: owner.tenantId }),
      200,
    );
    expect(membership.activeContext).toMatchObject({
      membershipId: response.membershipId,
      branches: [expect.objectContaining({ id: owner.branchId })],
      departments: [expect.objectContaining({ id: owner.departmentId })],
    });
    expect(await audit(owner, 'staff:invitation:accept', id)).toEqual({
      roleKey: 'RECEPTIONIST',
      branchCount: 1,
      departmentCount: 1,
    });
    assertStatus(await revoke(id), 409, 'INVALID_STATUS_TRANSITION');
    const accepted = assertStatus(
      await api('get', inviteList, owner).query({
        status: 'ACCEPTED',
        pageSize: 100,
      }),
      200,
    );
    expect(accepted.data).toContainEqual(
      expect.objectContaining({ id, status: 'ACCEPTED' }),
    );
    assertStatus(
      await accept(token, unverified),
      410,
      'INVITATION_UNAVAILABLE',
    );

    const expired = await issued();
    const revoked = await issued();
    await db.query(
      "UPDATE staff_invitations SET expires_at = now() - interval '1 day' WHERE id = $1",
      [expired.id],
    );
    assertStatus(await revoke(revoked.id), 204);
    const unknown = assertStatus(
      await preview(randomBytes(32).toString('base64url')),
      404,
    );
    for (const unavailable of [token, expired.token, revoked.token]) {
      expect(assertStatus(await preview(unavailable), 404)).toEqual(unknown);
    }
    for (const unavailable of [expired, revoked]) {
      assertStatus(
        await accept(unavailable.token, await identity(unavailable.email)),
        410,
        'INVITATION_UNAVAILABLE',
      );
    }
  });

  it.each(['role', 'department', 'seat'] as const)(
    'TEST-ADM-INV-012 revalidates the %s before acceptance',
    async (kind) => {
      const fresh = await tenant();
      const email = freshEmail();
      const { id } = assertStatus(await invite(email, fresh), 202);
      const token = lastToken(email);
      if (kind === 'role')
        await db.query(
          "UPDATE tenant_roles SET status = 'INACTIVE' WHERE tenant_id = $1 AND code = 'RECEPTIONIST'",
          [fresh.tenantId],
        );
      if (kind === 'department')
        await db.query(
          "UPDATE departments SET status = 'INACTIVE' WHERE id = $1",
          [fresh.departmentId],
        );
      if (kind === 'seat') await setPlan(db, fresh.tenantId, { maxStaff: 1 });
      const response = await accept(token, await identity(email));
      if (kind === 'seat') assertStatus(response, 403, 'PLAN_LIMIT_REACHED');
      else assertStatus(response, 409, 'INVALID_STATUS_TRANSITION');
      expect(await stored(id)).toMatchObject({
        status: 'PENDING',
        accepted_membership_id: null,
      });
    },
  );

  it('TEST-ADM-INV-013 atomically accepts one of two simultaneous requests', async () => {
    const { email, token } = await issued();
    const account = await identity(email);
    const results = await Promise.all([
      accept(token, account),
      accept(token, account),
    ]);
    expect(
      results.map((response) => response.status).sort((a, b) => a - b),
    ).toEqual([200, 410]);
    assertStatus(
      results.find((response) => response.status === 410)!,
      410,
      'INVITATION_UNAVAILABLE',
    );
    expect(
      (
        await db.query(
          'SELECT 1 FROM tenant_memberships WHERE tenant_id = $1 AND auth_user_id = $2',
          [owner.tenantId, account.userId],
        )
      ).rowCount,
    ).toBe(1);
  });

  it('TEST-ADM-INV-016 assigns an owner-chosen username that signs in once the invite is accepted', async () => {
    const inviteWith = (email: string, username: string, from = owner) =>
      api('post', '/staff', from)
        .set('Idempotency-Key', randomUUID())
        .send({ ...payload(email, from), username });
    const handle = `Jane.${randomUUID().slice(0, 8)}`;
    const email = freshEmail();

    const created = assertStatus(await inviteWith(email, ` ${handle} `), 202);
    expect(created.username).toBe(handle.toLowerCase());
    expect((await stored(created.id)).username).toBe(handle.toLowerCase());
    const mail = send.mock.calls
      .map(([m]) => m)
      .reverse()
      .find((m) => m.to === email)!;
    expect(mail.html).toContain(handle.toLowerCase());

    // A pending invitation reserves the username across every business.
    assertStatus(
      await inviteWith(freshEmail(), handle.toUpperCase(), foreign),
      409,
      'CONFLICT',
    );
    for (const bad of ['ab', 'has space', 'not@allowed', 'x'.repeat(31)]) {
      assertStatus(await inviteWith(freshEmail(), bad), 400);
    }

    // Revoking releases the reservation.
    assertStatus(await revoke(created.id), 204);
    const reissued = assertStatus(await inviteWith(email, handle), 202);

    // Accepting applies the username to the invitee's account. Read the token
    // before sign-up, which sends its own verification email to the same address.
    const token = lastToken(email);
    const invitee = await identity(email, false);
    await db.query('UPDATE "user" SET email_verified = true WHERE id = $1', [
      invitee.userId,
    ]);
    assertStatus(await accept(token, invitee), 200);
    expect(
      (
        await db.query('SELECT username FROM "user" WHERE id = $1', [
          invitee.userId,
        ])
      ).rows[0].username,
    ).toBe(handle.toLowerCase());
    expect((await stored(reissued.id)).status).toBe('ACCEPTED');

    const login = await request(server())
      .post('/api/auth/sign-in/username')
      .send({
        username: handle.toUpperCase(),
        password: 'AdmTestPassword123!',
      });
    expect(login.status).toBe(200);
    expect(login.headers['set-cookie']).toBeDefined();

    // The username now belongs to an account, so nobody else can be invited with it.
    assertStatus(await inviteWith(freshEmail(), handle), 409, 'CONFLICT');
  });

  const setPassword = (token: string, password = 'FirstPass123!') =>
    api('post', '/invitations/set-password').send({ token, password });
  const signIn = (email: string, password: string) =>
    request(server()).post('/api/auth/sign-in/email').send({ email, password });

  it('TEST-W2R-INV-001 sets a first password, joins and signs in', async () => {
    const { email, id, token } = await issued();
    assertStatus(await setPassword(token, 'short'), 400);
    expect(assertStatus(await setPassword(token), 200)).toEqual({ email });
    expect((await stored(id)).status).toBe('ACCEPTED');
    const login = await signIn(email, 'FirstPass123!');
    expect(login.status).toBe(200);
    const me = await request(server())
      .get('/api/v1/me')
      .set('Cookie', login.headers['set-cookie'] as unknown as string[])
      .set('x-tenant-id', owner.tenantId);
    expect(assertStatus(me, 200).activeContext).toMatchObject({
      departments: [expect.objectContaining({ id: owner.departmentId })],
    });
    // The link works once, and cannot be used to change the password later.
    assertStatus(
      await setPassword(token, 'OtherPass123!'),
      410,
      'INVITATION_UNAVAILABLE',
    );
    expect((await signIn(email, 'OtherPass123!')).status).toBe(401);
  });

  it('TEST-W2R-INV-002 lets one of two simultaneous submissions through', async () => {
    const { email, token } = await issued();
    const results = await Promise.all([setPassword(token), setPassword(token)]);
    expect(results.map((r) => r.status).sort((a, b) => a - b)).toEqual([
      200, 410,
    ]);
    const { rowCount } = await db.query(
      'SELECT 1 FROM "user" WHERE email = $1',
      [email],
    );
    expect(rowCount).toBe(1);
  });

  it('TEST-W2R-INV-003 never changes the password of a verified account', async () => {
    const { email, id, token } = await issued();
    await identity(email);
    expect(assertStatus(await preview(token), 200).hasAccount).toBe(true);
    assertStatus(await setPassword(token), 409, 'CONFLICT');
    expect((await stored(id)).status).toBe('PENDING');
    expect((await signIn(email, 'AdmTestPassword123!')).status).toBe(200);
  });

  it('TEST-W2R-INV-004 discards the password and sessions of an unverified sign-up', async () => {
    const { email, token } = await issued();
    const squatter = await identity(email, false);
    assertStatus(await setPassword(token), 200);
    assertStatus(await api('get', '/me', squatter), 401);
    expect((await signIn(email, 'AdmTestPassword123!')).status).toBe(401);
    expect((await signIn(email, 'FirstPass123!')).status).toBe(200);
  });

  it('TEST-W2R-INV-005 creates nothing when the invitation cannot be used', async () => {
    const [expired, revoked, full] = [
      await issued(),
      await issued(),
      await issued(),
    ];
    await db.query(
      "UPDATE staff_invitations SET expires_at = now() - interval '1 day' WHERE id = $1",
      [expired.id],
    );
    assertStatus(await revoke(revoked.id), 204);
    for (const { token } of [expired, revoked])
      assertStatus(await setPassword(token), 410, 'INVITATION_UNAVAILABLE');
    assertStatus(
      await setPassword(randomBytes(32).toString('base64url')),
      410,
      'INVITATION_UNAVAILABLE',
    );
    await setPlan(db, owner.tenantId, { maxStaff: 1 });
    assertStatus(await setPassword(full.token), 403, 'PLAN_LIMIT_REACHED');
    const { rowCount } = await db.query(
      'SELECT 1 FROM "user" WHERE email = ANY($1)',
      [[expired.email, revoked.email, full.email]],
    );
    expect(rowCount).toBe(0);
  });

  it('TEST-ADM-INV-015 documents the legacy authUserId path as deprecated', async () => {
    const body = assertStatus(
      await request(server()).get('/docs/openapi.json'),
      200,
    );
    const operation = body.paths['/api/v1/staff'].post;
    const schema = operation.requestBody.content['application/json'].schema;
    const definitions = body.components.schemas;
    const candidates = schema.oneOf ?? [schema];
    const legacyShape = candidates
      .map((item: { $ref?: string; properties?: object }) =>
        item.$ref ? definitions[item.$ref.split('/').at(-1)!] : item,
      )
      .find(
        (item: { properties?: { authUserId?: unknown } }) =>
          item.properties?.authUserId,
      );
    expect(legacyShape?.properties?.authUserId).toMatchObject({
      deprecated: true,
    });
  });

  it('TEST-ADM-INV-015 still creates direct members and rejects ambiguous requests', async () => {
    const existing = await identity();
    const membership = assertStatus(
      await api('post', '/staff', owner).send({
        authUserId: existing.userId,
        displayName: 'Direct member',
        roleKey: 'RECEPTIONIST',
        branchIds: [owner.branchId],
        departmentIds: [owner.departmentId],
      }),
      201,
    );
    expect(membership).toMatchObject({
      id: expect.any(String),
      authUserId: existing.userId,
    });
    const account = await identity();
    assertStatus(
      await api('post', '/staff', owner)
        .set('Idempotency-Key', randomUUID())
        .send({
          ...payload(account.email),
          authUserId: account.userId,
        }),
      400,
      'VALIDATION_FAILED',
    );
  });
});
