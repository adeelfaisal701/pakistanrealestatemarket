import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import type { SignOptions } from 'jsonwebtoken';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { JwtStrategy } from './strategies/jwt.strategy';
import { AuthRateLimitService } from './auth-rate-limit.service';
import { AuthRateLimitGuard } from './auth-rate-limit.guard';
import { MongooseModule } from '@nestjs/mongoose';
import {
  RateLimitBucket,
  RateLimitBucketSchema,
} from './schemas/rate-limit-bucket.schema';

@Module({
  imports: [
    UsersModule,
    MongooseModule.forFeature([
      { name: RateLimitBucket.name, schema: RateLimitBucketSchema },
    ]),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.getOrThrow<string>('jwt.secret'),
        signOptions: {
          expiresIn: configService.get<SignOptions['expiresIn']>('jwt.expiresIn') || '1h',
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    AuthRateLimitService,
    AuthRateLimitGuard,
  ],
  exports: [AuthService, AuthRateLimitService, JwtModule, PassportModule],
})
export class AuthModule {}
