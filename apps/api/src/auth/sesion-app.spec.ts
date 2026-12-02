import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';

jest.mock('argon2', () => ({ verify: jest.fn().mockResolvedValue(true) }));

const SECRETOS: Record<string, string> = {
  JWT_ACCESS_SECRET: 'acceso',
  JWT_REFRESH_SECRET: 'refresco',
};
const config = {
  getOrThrow: (k: string) => SECRETOS[k],
  get: (_k: string, porDefecto: string) => porDefecto,
};

/** Un solo usuario en memoria: lo que guarda update() es lo que luego se lee. */
function armar() {
  const usuario = {
    id: 'u1',
    email: 'a@adn.co',
    nombre: 'A',
    rol: 'AUDITOR',
    activo: true,
    passwordHash: 'x',
    sesionAppId: null as string | null,
  };
  const prisma = {
    usuario: {
      findUnique: jest.fn(() => Promise.resolve({ ...usuario })),
      update: jest.fn(({ data }: { data: object }) => {
        Object.assign(usuario, data);
        return Promise.resolve(usuario);
      }),
    },
  };
  const jwt = new JwtService();
  const service = new AuthService(prisma as never, jwt, config as never);
  const strategy = new JwtStrategy(config as never, prisma as never);
  const entrar = (buildApp?: string) =>
    service.login({ email: usuario.email, password: 'p' }, buildApp);
  /** Una petición autenticada, como la ve la API. */
  const pedir = (accessToken: string, buildApp?: string) =>
    strategy.validate(
      { headers: buildApp ? { 'x-app-build': buildApp } : {} },
      jwt.decode(accessToken),
    );
  const tokenViejo = (type: 'access' | 'refresh') =>
    jwt.sign(
      { sub: 'u1', type },
      {
        secret:
          SECRETOS[
            type === 'access' ? 'JWT_ACCESS_SECRET' : 'JWT_REFRESH_SECRET'
          ],
      },
    );
  return { service, entrar, pedir, tokenViejo };
}

describe('una sola sesión activa en la app', () => {
  it('el segundo inicio en la app cierra el primero (acceso y refresco)', async () => {
    const { service, entrar, pedir } = armar();
    const pda1 = await entrar('59');
    const pda2 = await entrar('59');

    await expect(pedir(pda1.accessToken, '59')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      service.refresh({ refreshToken: pda1.refreshToken }, '59'),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    await expect(pedir(pda2.accessToken, '59')).resolves.toMatchObject({
      id: 'u1',
    });
    const renovado = await service.refresh(
      { refreshToken: pda2.refreshToken },
      '59',
    );
    await expect(pedir(renovado.accessToken, '59')).resolves.toMatchObject({
      id: 'u1',
    });
  });

  it('entrar en la web no cierra la app, ni la app cierra la web', async () => {
    const { entrar, pedir } = armar();
    const app = await entrar('59');
    const web = await entrar();

    await expect(pedir(app.accessToken, '59')).resolves.toBeDefined();
    await entrar('59');
    await expect(pedir(web.accessToken)).resolves.toBeDefined();
  });

  it('las sesiones abiertas antes del despliegue siguen hasta que ese usuario entre de nuevo', async () => {
    const { service, entrar, pedir, tokenViejo } = armar();
    await expect(pedir(tokenViejo('access'), '57')).resolves.toBeDefined();
    await expect(
      service.refresh({ refreshToken: tokenViejo('refresh') }, '57'),
    ).resolves.toBeDefined();

    await entrar('59');

    await expect(pedir(tokenViejo('access'), '57')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(
      service.refresh({ refreshToken: tokenViejo('refresh') }, '57'),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('un token de la app reemplazado no sirve aunque se omita el header', async () => {
    const { entrar, pedir } = armar();
    const pda1 = await entrar('59');
    await entrar('59');

    await expect(pedir(pda1.accessToken)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });
});
