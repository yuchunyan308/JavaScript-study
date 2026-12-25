import { Controller, Get, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { PlatformDb, TenantDb } from './infra/database';
import { RateLimiter } from './infra/rate-limiter';
import { AuthGuard, IpRateGuard } from './common/guards';
import { ErrorFilter } from './common/http';
import { Public } from './common/decorators';
import { AuthController } from './modules/auth';
import { UserController } from './modules/users';
import { ProjectController, TenantInfoController } from './modules/workspace';
import { FeatureController } from './modules/features';
import { PlatformController } from './modules/platform';

@Controller('health')
@Public()
class HealthController {
  @Get()
  check() { return { ok: true }; }
}

@Module({
  controllers: [
    HealthController, AuthController, UserController, ProjectController,
    TenantInfoController, FeatureController, PlatformController,
  ],
  providers: [
    TenantDb, PlatformDb, RateLimiter,
    { provide: APP_GUARD, useClass: IpRateGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_FILTER, useClass: ErrorFilter },
  ],
})
export class AppModule {}
