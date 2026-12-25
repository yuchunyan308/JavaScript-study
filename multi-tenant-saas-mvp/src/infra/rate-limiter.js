import { Injectable, HttpException } from '@nestjs/common';
import Redis from 'ioredis';

// INCR 与设置过期时间必须原子完成
const SCRIPT = `
local n = redis.call('INCR', KEYS[1])
if n == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
return {n, redis.call('PTTL', KEYS[1])}`;

@Injectable()
export class RateLimiter {
  constructor() {
    this.redis = new Redis(process.env.REDIS_URL, { maxRetriesPerRequest: 1 });
    this.redis.on('error', (e) => console.error('[redis]', e.message));
  }

  /** 固定窗口限流。failOpen：Redis 故障时放行（登录等敏感接口应设为 false） */
  async hit(key, limit, res, { windowMs = 60000, failOpen = true } = {}) {
    let count;
    let ttl;
    try {
      [count, ttl] = await this.redis.eval(SCRIPT, 1, `rl:${key}`, windowMs);
    } catch (e) {
      if (failOpen) return;
      throw new HttpException('限流服务暂不可用', 503);
    }
    res.setHeader('X-RateLimit-Limit', limit);
    res.setHeader('X-RateLimit-Remaining', Math.max(0, limit - count));
    if (count > limit) {
      res.setHeader('Retry-After', Math.max(1, Math.ceil(ttl / 1000)));
      throw new HttpException('请求过于频繁', 429);
    }
  }

  async onModuleDestroy() {
    this.redis.disconnect();
  }
}
