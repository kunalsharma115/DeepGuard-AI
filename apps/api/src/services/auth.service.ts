import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type {
  AuthResponse,
  AuthTokens,
  LoginInput,
  RegisterInput,
  UpdateProfileInput,
  UserProfile,
} from '@deepguard/shared';
import type { AppEnv } from '../config/env';
import type { DataRepository, UserEntity } from '../repositories/types';
import { ConflictError, NotFoundError, UnauthorizedError } from '../utils/errors';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: 'USER' | 'ADMIN';
  type: 'access';
}

interface RefreshTokenPayload {
  sub: string;
  jti: string;
  type: 'refresh';
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseDurationMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) {
    return 7 * 24 * 60 * 60 * 1000;
  }
  const value = Number(match[1]);
  const unit = match[2];
  const multiplier =
    unit === 's'
      ? 1000
      : unit === 'm'
        ? 60 * 1000
        : unit === 'h'
          ? 60 * 60 * 1000
          : 24 * 60 * 60 * 1000;
  return value * multiplier;
}

export function toUserProfile(user: UserEntity): UserProfile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export class AuthService {
  constructor(
    private readonly repo: DataRepository,
    private readonly env: AppEnv
  ) {}

  async register(input: RegisterInput): Promise<AuthResponse> {
    const existing = await this.repo.findUserByEmail(input.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const user = await this.repo.createUser({
      name: input.name,
      email: input.email,
      passwordHash,
      role: 'USER',
    });

    const tokens = await this.issueTokenPair(user);
    return {
      user: toUserProfile(user),
      tokens,
    };
  }

  async login(input: LoginInput): Promise<AuthResponse> {
    const user = await this.repo.findUserByEmail(input.email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const passwordMatches = await bcrypt.compare(input.password, user.passwordHash);
    if (!passwordMatches) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const tokens = await this.issueTokenPair(user);
    return {
      user: toUserProfile(user),
      tokens,
    };
  }

  async refresh(refreshToken: string): Promise<AuthResponse> {
    let payload: RefreshTokenPayload;
    try {
      payload = jwt.verify(refreshToken, this.env.JWT_REFRESH_SECRET) as RefreshTokenPayload;
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token');
    }

    if (payload.type !== 'refresh') {
      throw new UnauthorizedError('Invalid token type');
    }

    const tokenHash = hashToken(refreshToken);
    const storedToken = await this.repo.findRefreshTokenByHash(tokenHash);
    if (!storedToken) {
      throw new UnauthorizedError('Refresh session not recognized');
    }

    if (storedToken.revokedAt) {
      // Reuse detection: revoke all sessions for this user if a rotated token is replayed
      await this.repo.revokeAllUserRefreshTokens(storedToken.userId);
      throw new UnauthorizedError('Refresh token has been revoked');
    }

    if (storedToken.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedError('Refresh token has expired');
    }

    const user = await this.repo.findUserById(payload.sub);
    if (!user) {
      throw new UnauthorizedError('User account no longer exists');
    }

    await this.repo.revokeRefreshToken(tokenHash);
    const tokens = await this.issueTokenPair(user);
    return {
      user: toUserProfile(user),
      tokens,
    };
  }

  async logout(refreshToken?: string, userId?: string): Promise<void> {
    if (refreshToken) {
      await this.repo.revokeRefreshToken(hashToken(refreshToken));
      return;
    }
    if (userId) {
      await this.repo.revokeAllUserRefreshTokens(userId);
    }
  }

  async getMe(userId: string): Promise<UserProfile> {
    const user = await this.repo.findUserById(userId);
    if (!user) {
      throw new NotFoundError('User profile not found');
    }
    return toUserProfile(user);
  }

  async updateMe(userId: string, input: UpdateProfileInput): Promise<UserProfile> {
    const existing = await this.repo.findUserById(userId);
    if (!existing) {
      throw new NotFoundError('User profile not found');
    }
    const updated = await this.repo.updateUserName(userId, input.name);
    return toUserProfile(updated);
  }

  verifyAccessToken(token: string): AccessTokenPayload {
    try {
      const payload = jwt.verify(token, this.env.JWT_ACCESS_SECRET) as AccessTokenPayload;
      if (payload.type !== 'access') {
        throw new UnauthorizedError('Invalid token type');
      }
      return payload;
    } catch {
      throw new UnauthorizedError('Invalid or expired access token');
    }
  }

  private async issueTokenPair(user: UserEntity): Promise<AuthTokens> {
    const accessToken = jwt.sign(
      {
        sub: user.id,
        email: user.email,
        role: user.role,
        type: 'access',
      } satisfies AccessTokenPayload,
      this.env.JWT_ACCESS_SECRET,
      { expiresIn: this.env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
    );

    const refreshToken = jwt.sign(
      {
        sub: user.id,
        jti: crypto.randomUUID(),
        type: 'refresh',
      } satisfies RefreshTokenPayload,
      this.env.JWT_REFRESH_SECRET,
      { expiresIn: this.env.JWT_REFRESH_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
    );

    const expiresAt = new Date(Date.now() + parseDurationMs(this.env.JWT_REFRESH_EXPIRES_IN));
    await this.repo.createRefreshToken({
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      expiresAt,
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.env.JWT_ACCESS_EXPIRES_IN,
    };
  }
}
