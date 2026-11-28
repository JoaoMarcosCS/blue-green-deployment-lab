import { Controller, Get, VERSION_NEUTRAL } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from './shared/decorators/public.decorator.js';
import { env, type Env } from './shared/environment/env.js';

@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class AppController {
  @Public()
  @SkipThrottle()
  @Get()
  check(): { status: string; image?: Env['DEPLOY_COLOR'] } {
    return { status: 'ok', image: env.DEPLOY_COLOR };
  }
}
