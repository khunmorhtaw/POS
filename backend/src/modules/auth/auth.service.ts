import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { DataSource } from 'typeorm';
import { ChangePasswordDto, LoginDto } from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const rows = await this.dataSource.query(
      `SELECT id, name, email, role, password, is_active FROM users WHERE lower(email) = lower($1)`,
      [dto.email.trim()],
    );
    const user = rows[0];
    if (!user || !user.is_active || !(await bcrypt.compare(dto.password, user.password))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      email: user.email,
      role: user.role,
    });
    return {
      accessToken,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    };
  }

  async me(userId: string) {
    const rows = await this.dataSource.query(
      `SELECT id, name, email, role, is_active AS "isActive", created_at AS "createdAt"
       FROM users WHERE id = $1`,
      [userId],
    );
    if (!rows[0]) throw new UnauthorizedException('Account not found');
    return rows[0];
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const rows = await this.dataSource.query(`SELECT password FROM users WHERE id = $1`, [userId]);
    if (!rows[0]) throw new UnauthorizedException('Account not found');
    const matches = await bcrypt.compare(dto.currentPassword, rows[0].password);
    if (!matches) throw new UnauthorizedException('Current password is incorrect');
    const hash = await bcrypt.hash(dto.newPassword, 12);
    await this.dataSource.query(`UPDATE users SET password = $1, updated_at = now() WHERE id = $2`, [
      hash,
      userId,
    ]);
    return { success: true };
  }
}
