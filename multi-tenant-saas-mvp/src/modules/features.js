import { Bind, Body, Controller, Dependencies, ForbiddenException, Get, Param, Put, Req } from '@nestjs/common';
import { z } from 'zod';
import { TenantDb } from '../infra/database';
import { Roles } from '../common/decorators';
import { ZodPipe } from '../common/http';
import { audit } from './audit';

export const FEATURE_KEYS = ['reports'];

/** 套餐决定"有没有资格"，租户开关只能在资格范围内开启/关闭 */
export const isFeatureOn = (plan, key, flag) => plan.features.includes(key) && (flag?.enabled ?? true);

@Controller('features')
@Dependencies(TenantDb)
export class FeatureController {
  constructor(db) { this.db = db; }

  @Get()
  @Bind(Req())
  async list({ auth }) {
    const flags = await this.db.run(auth.tenantId, (tx) => tx.featureFlag.findMany());
    return FEATURE_KEYS.map((key) => ({
      key,
      entitled: auth.plan.features.includes(key),
      enabled: isFeatureOn(auth.plan, key, flags.find((f) => f.key === key)),
    }));
  }

  @Put(':key')
  @Roles('ADMIN')
  @Bind(Req(), Param('key'), Body(new ZodPipe(z.object({ enabled: z.boolean() }).strict())))
  set({ auth }, key, { enabled }) {
    if (!FEATURE_KEYS.includes(key) || (enabled && !auth.plan.features.includes(key))) {
      throw new ForbiddenException('当前套餐不包含该功能');
    }
    return this.db.run(auth.tenantId, async (tx) => {
      const flag = await tx.featureFlag.upsert({
        where: { tenantId_key: { tenantId: auth.tenantId, key } },
        create: { tenantId: auth.tenantId, key, enabled },
        update: { enabled },
      });
      await audit(tx, auth, 'feature.set', key, { enabled });
      return { key: flag.key, enabled: flag.enabled };
    });
  }
}
