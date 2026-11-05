import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ForbiddenException,
} from '@nestjs/common';

@Injectable()
export class AdminIpAllowlistGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const allowlistEnv = process.env.ADMIN_IP_ALLOWLIST;
    if (!allowlistEnv || allowlistEnv.trim() === '' || allowlistEnv.trim() === '*') {
      return true;
    }

    const request = context.switchToHttp().getRequest();
    const clientIp = (
      request.headers['x-forwarded-for']?.toString().split(',')[0] ||
      request.socket?.remoteAddress ||
      request.ip ||
      ''
    ).trim();

    const allowedIps = allowlistEnv.split(',').map((ip) => ip.trim());

    const isAllowed = allowedIps.some((allowed) => {
      if (allowed === '*' || allowed === clientIp) return true;
      if (allowed === '127.0.0.1' && (clientIp === '::1' || clientIp === '127.0.0.1' || clientIp === '::ffff:127.0.0.1')) {
        return true;
      }
      return false;
    });

    if (!isAllowed) {
      throw new ForbiddenException(`Client IP '${clientIp}' is not permitted by ADMIN_IP_ALLOWLIST.`);
    }

    return true;
  }
}

