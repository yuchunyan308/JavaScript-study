import { SetMetadata } from '@nestjs/common';

export const Public = () => SetMetadata('public', true);
export const Roles = (...roles) => SetMetadata('roles', roles);
export const Feature = (key) => SetMetadata('feature', key);
