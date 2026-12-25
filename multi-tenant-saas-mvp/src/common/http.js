import { BadRequestException, Catch, ConflictException, HttpException, InternalServerErrorException } from '@nestjs/common';

export class ZodPipe {
  constructor(schema) { this.schema = schema; }

  transform(value) {
    const result = this.schema.safeParse(value ?? {});
    if (!result.success) {
      throw new BadRequestException(result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
    }
    return result.data;
  }
}

/** 把 Prisma 错误转换为合适的 HTTP 状态，且不向客户端泄露内部信息 */
@Catch()
export class ErrorFilter {
  catch(err, host) {
    let out = err;
    if (!(err instanceof HttpException)) {
      if (err.code === 'P2002') out = new ConflictException('数据已存在');
      else if (err.type === 'entity.parse.failed') out = new BadRequestException('JSON 格式错误');
      else {
        console.error(err);
        out = new InternalServerErrorException();
      }
    }
    const body = out.getResponse();
    host.switchToHttp().getResponse().status(out.getStatus())
      .json(typeof body === 'string' ? { statusCode: out.getStatus(), message: body } : body);
  }
}
