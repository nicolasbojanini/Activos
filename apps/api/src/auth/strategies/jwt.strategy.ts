import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { IncomingHttpHeaders } from 'node:http';
import {
  MENSAJE_SESION_REEMPLAZADA,
  sesionAppReemplazada,
} from '../auth.service';
import { ControlPrismaService } from '../../prisma/control-prisma.service';
import type { AuthenticatedUser } from '../types/authenticated-user';

interface JwtAccessPayload {
  sub: string;
  type: 'access';
  sid?: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    config: ConfigService,
    private readonly prisma: ControlPrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      passReqToCallback: true,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(
    req: { headers: IncomingHttpHeaders },
    payload: JwtAccessPayload,
  ): Promise<AuthenticatedUser> {
    if (payload.type !== 'access') {
      throw new UnauthorizedException('Token inválido');
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
    });
    if (!usuario || !usuario.activo) {
      throw new UnauthorizedException('Usuario no encontrado o inactivo');
    }
    const buildApp = req.headers['x-app-build'] as string | undefined;
    if (sesionAppReemplazada(usuario.sesionAppId, payload.sid, buildApp)) {
      throw new UnauthorizedException(MENSAJE_SESION_REEMPLAZADA);
    }

    return {
      id: usuario.id,
      email: usuario.email,
      rol: usuario.rol,
    };
  }
}
