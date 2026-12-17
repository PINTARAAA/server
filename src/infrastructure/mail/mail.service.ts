import { Injectable, Logger } from '@nestjs/common';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  async sendPasswordReset(email: string, resetLink: string): Promise<void> {
    this.logger.log(`Password reset link untuk ${email}: ${resetLink}`);
  }
}
