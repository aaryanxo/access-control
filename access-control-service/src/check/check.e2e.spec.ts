import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../app.module';
import { SeedService } from '../seed/seed.service';

const SERVICE_KEY = 'expense-dev-key';

describe('/v1/check (e2e, in-memory, no OPA process)', () => {
  let app: INestApplication;
  let seed: SeedService;

  beforeAll(async () => {
    process.env.SERVICE_API_KEYS = 'expense-service:expense-dev-key,notification-service:notification-dev-key';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    seed = moduleRef.get(SeedService);
  });

  afterAll(async () => {
    await app.close();
  });

  const check = (body: Record<string, unknown>) =>
    request(app.getHttpServer()).post('/v1/check').set('x-service-api-key', SERVICE_KEY).send(body);

  it('allows manager to approve a $300 expense in their org tree', async () => {
    const tenantA = seed.tenants[0];
    const res = await check({
      subject_id: tenantA.managerUserId,
      tenant_id: tenantA.tenantId,
      action: 'approve_expense',
      resource: {
        type: 'expense',
        id: 'expense-a-1',
        tenant_id: tenantA.tenantId,
        org_id: tenantA.grandchildOrgId,
        amount: 300,
      },
    });
    expect(res.status).toBe(201);
    expect(res.body.allowed).toBe(true);
  });

  it('denies cross-tenant approval attempt', async () => {
    const tenantA = seed.tenants[0];
    const tenantB = seed.tenants[1];
    const res = await check({
      subject_id: tenantA.managerUserId,
      tenant_id: tenantA.tenantId,
      action: 'approve_expense',
      resource: {
        type: 'expense',
        id: 'expense-b-1',
        tenant_id: tenantB.tenantId,
        org_id: tenantB.grandchildOrgId,
        amount: 300,
      },
    });
    expect(res.body.allowed).toBe(false);
  });

  it('denies employee approving an expense (role lacks approve_expense)', async () => {
    const tenantA = seed.tenants[0];
    const res = await check({
      subject_id: tenantA.employeeUserId,
      tenant_id: tenantA.tenantId,
      action: 'approve_expense',
      resource: {
        type: 'expense',
        id: 'expense-a-2',
        tenant_id: tenantA.tenantId,
        org_id: tenantA.grandchildOrgId,
        amount: 300,
      },
    });
    expect(res.body.allowed).toBe(false);
  });

  it('allows employee to view their own expense via member_of_org_ids', async () => {
    const tenantA = seed.tenants[0];
    const res = await check({
      subject_id: tenantA.employeeUserId,
      tenant_id: tenantA.tenantId,
      action: 'view_expense',
      resource: {
        type: 'expense',
        id: 'expense-a-2',
        tenant_id: tenantA.tenantId,
        org_id: tenantA.grandchildOrgId,
        amount: 300,
      },
    });
    expect(res.body.allowed).toBe(true);
  });

  it('denies manager approving a $10,000 expense (ABAC threshold)', async () => {
    const tenantA = seed.tenants[0];
    const res = await check({
      subject_id: tenantA.managerUserId,
      tenant_id: tenantA.tenantId,
      action: 'approve_expense',
      resource: {
        type: 'expense',
        id: 'expense-a-3',
        tenant_id: tenantA.tenantId,
        org_id: tenantA.grandchildOrgId,
        amount: 10000,
      },
    });
    expect(res.body.allowed).toBe(false);
  });

  it('allows admin to approve any amount via tenant-wide bypass', async () => {
    const tenantA = seed.tenants[0];
    const res = await check({
      subject_id: tenantA.adminUserId,
      tenant_id: tenantA.tenantId,
      action: 'approve_expense',
      resource: {
        type: 'expense',
        id: 'expense-a-4',
        tenant_id: tenantA.tenantId,
        org_id: tenantA.grandchildOrgId,
        amount: 999999,
      },
    });
    expect(res.body.allowed).toBe(true);
  });

  it('rejects requests without a valid service API key', async () => {
    const tenantA = seed.tenants[0];
    const res = await request(app.getHttpServer())
      .post('/v1/check')
      .send({
        subject_id: tenantA.adminUserId,
        tenant_id: tenantA.tenantId,
        action: 'approve_expense',
        resource: { type: 'expense', id: 'x', tenant_id: tenantA.tenantId, org_id: tenantA.grandchildOrgId, amount: 1 },
      });
    expect(res.status).toBe(401);
  });
});
