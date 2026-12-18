import { Inject, Injectable } from '@nestjs/common';
import { MIDTRANS_CONFIG, type MidtransConfig } from './payments.config.js';

export interface CreateSnapTransactionInput {
  orderId: string;
  amount: number;
  customerName: string;
  customerEmail: string | null;
  finishUrl: string;
}

export interface SnapTransactionResult {
  token: string;
  redirectUrl: string;
}

export type MidtransStatusResponse = Record<string, unknown> & {
  order_id?: string;
  status_code?: string;
  gross_amount?: string;
  transaction_status?: string;
  fraud_status?: string;
  payment_type?: string;
  transaction_id?: string;
  settlement_time?: string;
};

@Injectable()
export class MidtransClient {
  constructor(@Inject(MIDTRANS_CONFIG) private readonly config: MidtransConfig) {}

  private requireServerKey(): string {
    if (!this.config.serverKey) {
      throw new Error('MIDTRANS_SERVER_KEY belum dikonfigurasi');
    }
    return this.config.serverKey;
  }

  private authorizationHeader(): string {
    const serverKey = this.requireServerKey();
    return `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
  }

  async createSnapTransaction(
    input: CreateSnapTransactionInput,
  ): Promise<SnapTransactionResult> {
    const response = await fetch(
      `${this.config.snapBaseUrl}/snap/v1/transactions`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: this.authorizationHeader(),
        },
        body: JSON.stringify({
          transaction_details: {
            order_id: input.orderId,
            gross_amount: input.amount,
          },
          customer_details: {
            first_name: input.customerName,
            ...(input.customerEmail ? { email: input.customerEmail } : {}),
          },
          callbacks: {
            finish: input.finishUrl,
          },
        }),
      },
    );

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `Midtrans Snap menolak transaksi (${response.status}): ${text.slice(0, 300)}`,
      );
    }

    const data = (await response.json()) as {
      token?: string;
      redirect_url?: string;
    };
    if (!data.token || !data.redirect_url) {
      throw new Error('Respons Midtrans Snap tidak lengkap');
    }
    return { token: data.token, redirectUrl: data.redirect_url };
  }

  async getTransactionStatus(
    orderId: string,
  ): Promise<MidtransStatusResponse> {
    const response = await fetch(
      `${this.config.apiBaseUrl}/v2/${encodeURIComponent(orderId)}/status`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: this.authorizationHeader(),
        },
      },
    );
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `Gagal cek status Midtrans (${response.status}): ${text.slice(0, 300)}`,
      );
    }
    return (await response.json()) as MidtransStatusResponse;
  }

  async expireTransaction(orderId: string): Promise<void> {
    const response = await fetch(
      `${this.config.apiBaseUrl}/v2/${encodeURIComponent(orderId)}/expire`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: this.authorizationHeader(),
        },
      },
    );
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      throw new Error(
        `Gagal expire transaksi Midtrans (${response.status}): ${text.slice(0, 300)}`,
      );
    }
  }
}
