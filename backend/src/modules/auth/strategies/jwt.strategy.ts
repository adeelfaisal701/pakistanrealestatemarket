import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../users/users.service';
import { UserAccountStatus, UserRole } from '../../users/schemas/user.schema';
import { isAgentProfileComplete } from '../../users/agent-profile.utils';


@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    private usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('jwt.secret'),
    });
  }

  async validate(payload: { sub: string; email: string; role: string; sv?: number }) {
    const user = await this.usersService.findById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('Invalid user credentials');
    }
    if (
      user.accountStatus &&
      user.accountStatus !== UserAccountStatus.ACTIVE
    ) {
      throw new UnauthorizedException('This account is not active');
    }
    if (!Number.isInteger(payload.sv) || payload.sv !== (user.sessionVersion ?? 0)) {
      throw new UnauthorizedException('This session has been revoked');
    }
    return {
      id: payload.sub,
      email: user.email,
      role: user.role,
      profileComplete:
        user.role !== UserRole.AGENT || isAgentProfileComplete(user),
    };
  }
}
