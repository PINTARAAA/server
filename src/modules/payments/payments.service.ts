import {
  BadGatewayException,
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, count, desc, eq, inArray } from 'drizzle-orm';
import type { AuthUser } from '../../common/interfaces/auth-user.interface.js';
import { DRIZZLE } from '../../infrastructure/database/database.constants.js';
import type { DrizzleDB } from '../../infrastructure/database/database.provider.js';
import {
  invoices,
  paymentTransactions,
  users,
  type InvoicePaymentMethod,
  type PaymentTransactionStatus,
} from '../../infrastructure/database/schema/index.js';
import { NotificationsService } from '../notifications/services/notifications.service.js';
import { buildInvoicePaidContent } from '../notifications/notification-content.js';
import type { InvoicePaymentInitDto } from './dto/payment-response.dto.js';
import { MidtransClient, type MidtransStatusResponse } from './midtrans.client.js';
import {
  buildPaymentOrderId,
  mapMidtransTransactionStatus,
  midtransAmountMatches,
  parseMidtransTimestamp,
  verifyMidtransSignature,
} from './midtrans.util.js';
import { MIDTRANS_CONFIG, type MidtransConfig } from './payments.config.js';

const PAYMENT_TTL_MS = 24 * 60 * 60 * 1000;
const ACTIVE_STATUSES = ['PENDING', 'PENDING_REVIEW'] as const;

function asString(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function asOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

interface ResolvedMidtransStatus {
  mapped: PaymentTransactionStatus | null;
  transactionStatus: string;
  fraudStatus: string | null;
  paymentType: string | null;
  transactionId: string | null;
  settlementTime: string | null;
  rawPayload: Record<string, unknown>;
}

interface ApplyStatusOutcome {
  invoiceId: string;
  orderId: string;
  invoiceTransitioned: boolean;
  duplicateSettlement: boolean;
}

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: DrizzleDB,
    @Inject(MIDTRANS_CONFIG) private readonly config: MidtransConfig,
    private readonly midtransClient: MidtransClient,
    private readonly notificationsService: NotificationsService,
  ) {}

  async createPaymentForParent(
    user: AuthUser,
    invoiceId: string,
  ): Promise<InvoicePaymentInitDto> {
    return this.db.transaction(async (tx) => {
      const [invoice] = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, invoiceId))
        .limit(1)
        .for('update');
      if (!invoice) {
        throw new NotFoundException('Invoice tidak ditemukan');
      }
      if (invoice.parentId !== user.id) {
        throw new ForbiddenException('Invoice bukan milik Anda');
      }
      if (invoice.status === 'PAID') {
        throw new BadRequestException('Invoice sudah lunas');
      }
      if (invoice.total <= 0) {
        throw new BadRequestException('Invoice tidak dapat dibayar online');
      }

      const now = new Date();
      const [active] = await tx
        .select()
        .from(paymentTransactions)
        .where(
          and(
            eq(paymentTransactions.invoiceId, invoice.id),
            inArray(paymentTransactions.status, [...ACTIVE_STATUSES]),
          ),
        )
        .limit(1);
      if (active) {
        const activeNotExpired =
          active.expiresAt !== null && active.expiresAt.getTime() > now.getTime();
        if (activeNotExpired && active.redirectUrl && active.snapToken) {
          return {
            paymentId: active.id,
            orderId: active.orderId,
            token: active.snapToken,
            redirectUrl: active.redirectUrl,
          };
        }
        await tx
          .update(paymentTransactions)
          .set({ status: 'EXPIRED', updatedAt: now })
          .where(eq(paymentTransactions.id, active.id));
      }

      const [parent] = await tx
        .select({ name: users.name, email: users.email })
        .from(users)
        .where(eq(users.id, invoice.parentId))
        .limit(1);
      const [existingCount] = await tx
        .select({ value: count() })
        .from(paymentTransactions)
        .where(eq(paymentTransactions.invoiceId, invoice.id));
      const attempt = Number(existingCount?.value ?? 0) + 1;
      const orderId = buildPaymentOrderId(invoice.invoiceNumber, attempt);

      let snap: { token: string; redirectUrl: string };
      try {
        snap = await this.midtransClient.createSnapTransaction({
          orderId,
          amount: invoice.total,
          customerName: parent?.name ?? 'Wali Murid',
          customerEmail: parent?.email ?? null,
          finishUrl: `${this.config.frontendOrigin}/dashboard/invoices/${invoice.id}?payment=finish`,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Gagal membuat transaksi Snap untuk ${orderId}: ${message}`);
        throw new BadGatewayException('Gagal membuat transaksi pembayaran');
      }

      const [created] = await tx
        .insert(paymentTransactions)
        .values({
          invoiceId: invoice.id,
          provider: 'MIDTRANS',
          orderId,
          snapToken: snap.token,
          redirectUrl: snap.redirectUrl,
          amount: invoice.total,
          status: 'PENDING',
          expiresAt: new Date(now.getTime() + PAYMENT_TTL_MS),
        })
        .returning();
      if (!created) {
        throw new BadGatewayException('Gagal menyimpan transaksi pembayaran');
      }

      return {
        paymentId: created.id,
        orderId: created.orderId,
        token: snap.token,
        redirectUrl: snap.redirectUrl,
      };
    });
  }

  async handleMidtransNotification(
    body: Record<string, unknown>,
  ): Promise<{ received: true }> {
    const orderId = asString(body.order_id);
    const statusCode = asString(body.status_code);
    const grossAmount = asString(body.gross_amount);
    const signatureKey = asString(body.signature_key);
    const transactionStatus = asString(body.transaction_status);
    const fraudStatus = asOptionalString(body.fraud_status);

    if (
      !orderId ||
      !statusCode ||
      !grossAmount ||
      !signatureKey ||
      !transactionStatus
    ) {
      throw new BadRequestException('Payload notifikasi tidak lengkap');
    }
    if (
      !verifyMidtransSignature(
        {
          order_id: orderId,
          status_code: statusCode,
          gross_amount: grossAmount,
          signature_key: signatureKey,
        },
        this.config.serverKey,
      )
    ) {
      throw new BadRequestException('Signature notifikasi tidak valid');
    }

    const [existing] = await this.db
      .select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.orderId, orderId))
      .limit(1);
    if (!existing) {
      throw new NotFoundException('Transaksi pembayaran tidak ditemukan');
    }
    if (!midtransAmountMatches(grossAmount, existing.amount)) {
      throw new BadRequestException('Nominal notifikasi tidak sesuai');
    }

    let resolved: ResolvedMidtransStatus = {
      mapped: mapMidtransTransactionStatus(transactionStatus, fraudStatus),
      transactionStatus,
      fraudStatus,
      paymentType: asOptionalString(body.payment_type),
      transactionId: asOptionalString(body.transaction_id),
      settlementTime: asOptionalString(body.settlement_time),
      rawPayload: body,
    };

    if (resolved.mapped === 'SETTLED') {
      const providerStatus = await this.fetchResolvedProviderStatus(
        orderId,
        existing.amount,
      );
      resolved = {
        ...providerStatus,
        paymentType: providerStatus.paymentType ?? resolved.paymentType,
        transactionId: providerStatus.transactionId ?? resolved.transactionId,
        settlementTime: resolved.settlementTime ?? providerStatus.settlementTime,
        rawPayload: body,
      };
    }

    if (!resolved.mapped) {
      this.logger.warn(
        `Status Midtrans tidak dikenal untuk ${orderId}: ${resolved.transactionStatus}`,
      );
      return { received: true };
    }

    const outcome = await this.applyResolvedStatus(existing.id, resolved);
    await this.finalizeOutcome(outcome);
    return { received: true };
  }

  async syncPaymentForParent(
    user: AuthUser,
    invoiceId: string,
    orderId?: string,
  ): Promise<void> {
    const [invoice] = await this.db
      .select()
      .from(invoices)
      .where(eq(invoices.id, invoiceId))
      .limit(1);
    if (!invoice) {
      throw new NotFoundException('Invoice tidak ditemukan');
    }
    if (invoice.parentId !== user.id) {
      throw new ForbiddenException('Invoice bukan milik Anda');
    }
    await this.syncInvoiceTransaction(invoice, orderId);
  }

  async syncPaymentForAdmin(
    invoiceId: string,
    orderId?: string,
  ): Promise<void> {
    const [invoice] = await this.db
      .select()
      .from(invoices)
      .where(eq(invoices.id, invoiceId))
      .limit(1);
    if (!invoice) {
      throw new NotFoundException('Invoice tidak ditemukan');
    }
    await this.syncInvoiceTransaction(invoice, orderId);
  }

  private async syncInvoiceTransaction(
    invoice: typeof invoices.$inferSelect,
    orderId?: string,
  ): Promise<void> {
    const [txRow] = orderId
      ? await this.db
          .select()
          .from(paymentTransactions)
          .where(
            and(
              eq(paymentTransactions.invoiceId, invoice.id),
              eq(paymentTransactions.orderId, orderId),
            ),
          )
          .limit(1)
      : await this.db
          .select()
          .from(paymentTransactions)
          .where(eq(paymentTransactions.invoiceId, invoice.id))
          .orderBy(desc(paymentTransactions.createdAt), desc(paymentTransactions.id))
          .limit(1);
    if (!txRow) {
      if (orderId) {
        throw new NotFoundException('Transaksi pembayaran tidak ditemukan');
      }
      throw new BadRequestException(
        'Belum ada transaksi pembayaran online untuk invoice ini',
      );
    }
    if (invoice.status === 'PAID' && txRow.status === 'SETTLED') {
      return;
    }

    const resolved = await this.fetchResolvedProviderStatus(
      txRow.orderId,
      txRow.amount,
    );
    if (!resolved.mapped) {
      this.logger.warn(
        `Status Midtrans tidak dikenal saat sinkronisasi ${txRow.orderId}: ${resolved.transactionStatus}`,
      );
      return;
    }

    const outcome = await this.applyResolvedStatus(txRow.id, {
      ...resolved,
      rawPayload: { source: 'sync', ...resolved.rawPayload },
    });
    await this.finalizeOutcome(outcome);
  }

  private async fetchResolvedProviderStatus(
    orderId: string,
    expectedAmount: number,
  ): Promise<ResolvedMidtransStatus> {
    let verified: MidtransStatusResponse;
    try {
      verified = await this.midtransClient.getTransactionStatus(orderId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Gagal verifikasi status Midtrans ${orderId}: ${message}`);
      throw new BadGatewayException('Gagal verifikasi status pembayaran');
    }
    if (
      verified.order_id !== undefined &&
      asString(verified.order_id) !== orderId
    ) {
      throw new BadRequestException('Order ID status Midtrans tidak sesuai');
    }
    if (!midtransAmountMatches(asString(verified.gross_amount), expectedAmount)) {
      throw new BadRequestException('Nominal status Midtrans tidak sesuai');
    }
    const transactionStatus = asString(verified.transaction_status);
    const fraudStatus = asOptionalString(verified.fraud_status);
    return {
      mapped: mapMidtransTransactionStatus(transactionStatus, fraudStatus),
      transactionStatus,
      fraudStatus,
      paymentType: asOptionalString(verified.payment_type),
      transactionId: asOptionalString(verified.transaction_id),
      settlementTime: asOptionalString(verified.settlement_time),
      rawPayload: { ...verified },
    };
  }

  private async applyResolvedStatus(
    transactionId: string,
    resolved: ResolvedMidtransStatus,
  ): Promise<ApplyStatusOutcome> {
    const now = new Date();
    return this.db.transaction(async (tx) => {
      const [txRow] = await tx
        .select()
        .from(paymentTransactions)
        .where(eq(paymentTransactions.id, transactionId))
        .limit(1)
        .for('update');
      if (!txRow) {
        throw new NotFoundException('Transaksi pembayaran tidak ditemukan');
      }
      const [invoice] = await tx
        .select()
        .from(invoices)
        .where(eq(invoices.id, txRow.invoiceId))
        .limit(1)
        .for('update');

      const settledAt =
        resolved.mapped === 'SETTLED'
          ? (parseMidtransTimestamp(resolved.settlementTime) ??
            txRow.settledAt ??
            now)
          : txRow.settledAt;

      await tx
        .update(paymentTransactions)
        .set({
          status: resolved.mapped ?? txRow.status,
          paymentType: resolved.paymentType ?? txRow.paymentType,
          transactionId: resolved.transactionId ?? txRow.transactionId,
          fraudStatus: resolved.fraudStatus,
          rawPayload: resolved.rawPayload,
          settledAt,
          updatedAt: now,
        })
        .where(eq(paymentTransactions.id, txRow.id));

      let invoiceTransitioned = false;
      let duplicateSettlement = false;
      if (resolved.mapped === 'SETTLED' && invoice) {
        if (invoice.status === 'ISSUED') {
          await tx
            .update(invoices)
            .set({
              status: 'PAID',
              paidAt: settledAt ?? now,
              paymentMethod: 'PAYMENT_GATEWAY',
              paymentProvider: txRow.provider,
              paidBy: null,
              updatedAt: now,
            })
            .where(and(eq(invoices.id, invoice.id), eq(invoices.status, 'ISSUED')));
          invoiceTransitioned = true;
        } else if (txRow.status !== 'SETTLED') {
          duplicateSettlement = true;
        }
      }

      return {
        invoiceId: txRow.invoiceId,
        orderId: txRow.orderId,
        invoiceTransitioned,
        duplicateSettlement,
      };
    });
  }

  private async finalizeOutcome(outcome: ApplyStatusOutcome): Promise<void> {
    if (outcome.duplicateSettlement) {
      this.logger.warn(
        `Pembayaran ${outcome.orderId} lunas untuk invoice ${outcome.invoiceId} yang sudah PAID; perlu rekonsiliasi`,
      );
    }
    if (outcome.invoiceTransitioned) {
      await this.notifyInvoicePaid(outcome.invoiceId).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(`Gagal mengirim notifikasi invoice lunas: ${message}`);
      });
    }
  }

  async expireActiveTransactions(invoiceId: string): Promise<void> {
    const activeRows = await this.db
      .select()
      .from(paymentTransactions)
      .where(
        and(
          eq(paymentTransactions.invoiceId, invoiceId),
          inArray(paymentTransactions.status, [...ACTIVE_STATUSES]),
        ),
      );
    for (const row of activeRows) {
      try {
        await this.midtransClient.expireTransaction(row.orderId);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(
          `Gagal expire transaksi Midtrans ${row.orderId}; tetap tandai dibatalkan lokal: ${message}`,
        );
      }
    }
    if (activeRows.length > 0) {
      await this.db
        .update(paymentTransactions)
        .set({ status: 'CANCELLED', updatedAt: new Date() })
        .where(
          and(
            eq(paymentTransactions.invoiceId, invoiceId),
            inArray(paymentTransactions.status, [...ACTIVE_STATUSES]),
          ),
        );
    }
  }

  async notifyInvoicePaid(invoiceId: string): Promise<void> {
    const [row] = await this.db
      .select({
        invoice: invoices,
        parentName: users.name,
        parentEmail: users.email,
        parentPhone: users.phone,
      })
      .from(invoices)
      .innerJoin(users, eq(invoices.parentId, users.id))
      .where(eq(invoices.id, invoiceId))
      .limit(1);
    if (!row) return;

    const invoice = row.invoice;
    const linkPath = `/dashboard/invoices/${invoice.id}`;
    const paidAt = (invoice.paidAt ?? new Date()).toISOString();
    const paymentMethod: InvoicePaymentMethod = invoice.paymentMethod ?? 'CASH';
    const content = buildInvoicePaidContent({
      invoiceNumber: invoice.invoiceNumber,
      period: invoice.period,
      total: invoice.total,
      paidAt,
      paymentMethod,
      linkPath,
    });

    await this.notificationsService.notify({
      type: 'INVOICE_PAID',
      title: content.title,
      body: content.body,
      linkPath: content.linkPath,
      entityType: 'INVOICE',
      entityId: invoice.id,
      payload: {
        invoiceNumber: invoice.invoiceNumber,
        period: invoice.period,
        total: invoice.total,
        paidAt,
        paymentMethod,
        linkPath,
      },
      recipients: [
        {
          userId: invoice.parentId,
          name: row.parentName,
          email: row.parentEmail,
          phone: row.parentPhone,
        },
      ],
      dedupeKey: (recipientId) => `invoice-paid:${invoice.id}:${recipientId}`,
      sendEmail: (recipient) => ({
        template: 'invoice-paid',
        data: {
          recipientName: recipient.name,
          invoiceNumber: invoice.invoiceNumber,
          period: invoice.period,
          total: invoice.total,
          paidAt,
          paymentMethod,
          linkPath,
        },
      }),
      sendWhatsApp: true,
    });
  }
}
