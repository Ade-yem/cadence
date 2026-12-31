import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { validateEnvironment } from './config/environment.js';
import { DatabaseModule } from './database/database.module.js';
import { MeModule } from './me/me.module.js';
import { AuditModule } from './audit/audit.module.js';
import { TenantsModule } from './tenants/tenants.module.js';
import { BranchesModule } from './branches/branches.module.js';
import { DepartmentsModule } from './departments/departments.module.js';
import { StaffModule } from './staff/staff.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { SuppliersModule } from './suppliers/suppliers.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { AccessControlApiModule } from './access-control/access-control.module.js';
import { HealthModule } from './health/health.module.js';
import { IdempotencyModule } from './common/idempotency/idempotency.module.js';
import { MailModule } from './common/mail/mail.module.js';
import { SubscriptionsModule } from './subscriptions/subscriptions.module.js';
import { WebhooksModule } from './webhooks/webhooks.module.js';
import { LedgerModule } from './ledger/ledger.module.js';
import { ProcurementModule } from './procurement/procurement.module.js';
import { ExpensesModule } from './expenses/expenses.module.js';
import { FinancesModule } from './finances/finances.module.js';
import { ProductionModule } from './production/production.module.js';
import { TransfersModule } from './transfers/transfers.module.js';
import { IncidentsModule } from './incidents/incidents.module.js';
import { OrdersModule } from './orders/orders.module.js';
import { CreditModule } from './credit/credit.module.js';
import { InventoryModule } from './inventory/inventory.module.js';
import { ActivityModule } from './activity/activity.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { ShiftsModule } from './shifts/shifts.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnvironment,
    }),
    DatabaseModule,
    AuthModule,
    MeModule,
    AuditModule,
    TenantsModule,
    BranchesModule,
    DepartmentsModule,
    StaffModule,
    CatalogModule,
    SuppliersModule,
    CustomersModule,
    AccessControlApiModule,
    HealthModule,
    IdempotencyModule,
    MailModule,
    SubscriptionsModule,
    WebhooksModule,
    LedgerModule,
    ProcurementModule,
    ExpensesModule,
    FinancesModule,
    ProductionModule,
    TransfersModule,
    IncidentsModule,
    OrdersModule,
    CreditModule,
    InventoryModule,
    ActivityModule,
    ReportsModule,
    ShiftsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
