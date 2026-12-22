import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthenticateUseCase } from './application/authenticate.use-case.js';
import { LoginUseCase } from './application/login.use-case.js';
import { LogoutUseCase } from './application/logout.use-case.js';
import { ManageUsersUseCase } from './application/manage-users.use-case.js';
import { AccessTokenService } from './application/ports/access-token-service.js';
import { PasswordHasher } from './application/ports/password-hasher.js';
import { SessionRepository } from './application/ports/session-repository.js';
import { UserRepository } from './application/ports/user-repository.js';
import { RefreshSessionUseCase } from './application/refresh-session.use-case.js';
import { SessionIssuer } from './application/session-issuer.js';
import { Argon2PasswordHasher } from './infrastructure/argon2-password-hasher.js';
import { JoseAccessTokenService } from './infrastructure/jose-access-token.service.js';
import { PrismaSessionRepository } from './infrastructure/prisma-session.repository.js';
import { PrismaUserRepository } from './infrastructure/prisma-user.repository.js';
import { AuthController } from './presentation/auth.controller.js';
import { AuthGuard } from './presentation/auth.guard.js';
import { UsersController } from './presentation/users.controller.js';

@Module({
  controllers: [AuthController, UsersController],
  providers: [
    AuthenticateUseCase,
    LoginUseCase,
    LogoutUseCase,
    RefreshSessionUseCase,
    ManageUsersUseCase,
    SessionIssuer,
    { provide: AccessTokenService, useClass: JoseAccessTokenService },
    { provide: PasswordHasher, useClass: Argon2PasswordHasher },
    { provide: SessionRepository, useClass: PrismaSessionRepository },
    { provide: UserRepository, useClass: PrismaUserRepository },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [ManageUsersUseCase, UserRepository],
})
export class AuthModule {}
