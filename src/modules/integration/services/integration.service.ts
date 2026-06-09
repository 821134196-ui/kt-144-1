import { createHmac } from 'crypto';
import { addMinutes } from 'date-fns';
import axios, { AxiosError } from 'axios';
import { prisma } from '../../../shared/db/prisma';
import { logger } from '../../../shared/utils/logger';
import { config } from '../../../config';
import { NotFoundError, BadRequestError } from '../../../shared/errors/AppError';
import type {
  CreateWebhookEndpointInput,
  UpdateWebhookEndpointInput,
  AtsSyncPositionInput,
  AtsSyncCandidateInput,
  WebhookEvent,
} from './dto/integration.dto';
import { ReferralStage } from '../../../shared/types/enums';

const ATS_STAGE_MAPPING: Record<string, ReferralStage> = {
  applied: ReferralStage.SUBMITTED,
  screening: ReferralStage.SCREENING,
  shortlisted: ReferralStage.RESUME_PASSED,
  interview: ReferralStage.INTERVIEW_SCHEDULED,
  interview_passed: ReferralStage.INTERVIEW_PASSED,
  offer: ReferralStage.OFFER_SENT,
  hired: ReferralStage.HIRED,
  onboarding: ReferralStage.HIRED,
  rejected: ReferralStage.REJECTED,
  withdrawn: ReferralStage.WITHDRAWN,
};

export class IntegrationService {
  async createWebhookEndpoint(input: CreateWebhookEndpointInput) {
    return prisma.webhookEndpoint.create({ data: input });
  }

  async listWebhookEndpoints() {
    return prisma.webhookEndpoint.findMany({ orderBy: { createdAt: 'desc' } });
  }

  async getWebhookEndpoint(id: string) {
    const ep = await prisma.webhookEndpoint.findUnique({ where: { id } });
    if (!ep) throw new NotFoundError('Webhook端点不存在');
    return ep;
  }

  async updateWebhookEndpoint(id: string, input: UpdateWebhookEndpointInput) {
    const existing = await prisma.webhookEndpoint.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Webhook端点不存在');
    return prisma.webhookEndpoint.update({ where: { id }, data: input });
  }

  async deleteWebhookEndpoint(id: string) {
    const existing = await prisma.webhookEndpoint.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Webhook端点不存在');
    await prisma.webhookEndpoint.delete({ where: { id } });
  }

  private signPayload(secret: string, payload: string): string {
    return createHmac('sha256', secret).update(payload).digest('hex');
  }

  async dispatchWebhook(event: WebhookEvent, payload: Record<string, unknown>) {
    const endpoints = await prisma.webhookEndpoint.findMany({
      where: { isActive: true, events: { has: event } },
    });

    if (endpoints.length === 0) return;

    const timestamp = Date.now();
    const payloadWithMeta = {
      event,
      timestamp,
      data: payload,
    };
    const payloadStr = JSON.stringify(payloadWithMeta);

    for (const ep of endpoints) {
      const signature = this.signPayload(ep.secret, payloadStr);
      try {
        await prisma.webhookDelivery.create({
          data: {
            endpointId: ep.id,
            event,
            payload: payloadWithMeta,
            status: 'PENDING',
            attempts: 0,
            nextAttemptAt: new Date(),
          },
        });

        axios.post(ep.url, payloadWithMeta, {
          headers: {
            'Content-Type': 'application/json',
            'X-Webhook-Signature': signature,
            'X-Webhook-Timestamp': String(timestamp),
            'X-Webhook-Event': event,
          },
          timeout: 5000,
        }).then(async (response) => {
          await prisma.webhookDelivery.updateMany({
            where: { endpointId: ep.id, event, status: 'PENDING' },
            data: {
              status: 'DELIVERED',
              attempts: { increment: 1 },
              lastAttemptAt: new Date(),
              responseBody: JSON.stringify({ status: response.status }),
            },
          });
          logger.info({ endpointId: ep.id, event }, 'Webhook投递成功');
        }).catch(async (err: AxiosError) => {
          await prisma.webhookDelivery.updateMany({
            where: { endpointId: ep.id, event, status: 'PENDING' },
            data: {
              status: 'FAILED',
              attempts: { increment: 1 },
              lastAttemptAt: new Date(),
              nextAttemptAt: addMinutes(new Date(), 5),
              responseBody: err.message,
            },
          });
          logger.warn({ endpointId: ep.id, event, err: err.message }, 'Webhook投递失败');
        });
      } catch (err) {
        logger.error({ err, endpointId: ep.id, event }, 'Webhook调度异常');
      }
    }
  }

  async retryFailedDeliveries() {
    const now = new Date();
    const failed = await prisma.webhookDelivery.findMany({
      where: { status: 'FAILED', nextAttemptAt: { lte: now }, attempts: { lt: 5 } },
      take: 50,
    });

    for (const delivery of failed) {
      const ep = await prisma.webhookEndpoint.findUnique({
        where: { id: delivery.endpointId },
      });
      if (!ep) continue;

      const payloadStr = JSON.stringify(delivery.payload);
      const signature = this.signPayload(ep.secret, payloadStr);

      try {
        const response = await axios.post(ep.url, delivery.payload as Record<string, unknown>, {
          headers: {
            'Content-Type': 'application/json',
            'X-Webhook-Signature': signature,
            'X-Webhook-Timestamp': String(Date.now()),
          },
          timeout: 5000,
        });
        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            status: 'DELIVERED',
            attempts: { increment: 1 },
            lastAttemptAt: new Date(),
            responseBody: JSON.stringify({ status: response.status }),
          },
        });
      } catch (err) {
        const nextAttempt = addMinutes(now, Math.pow(2, delivery.attempts) * 5);
        await prisma.webhookDelivery.update({
          where: { id: delivery.id },
          data: {
            attempts: { increment: 1 },
            lastAttemptAt: new Date(),
            nextAttemptAt: delivery.attempts >= 4 ? null : nextAttempt,
            status: delivery.attempts >= 4 ? 'DEAD' : 'FAILED',
            responseBody: (err as Error).message,
          },
        });
      }
    }

    return { retried: failed.length };
  }

  async verifyWebhookSignature(
    signatureHeader: string,
    timestampHeader: string,
    body: string,
    secret?: string,
  ): Promise<boolean> {
    const timestamp = Number(timestampHeader);
    if (isNaN(timestamp)) return false;
    if (Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) return false;

    const expectedSignature = this.signPayload(secret || config.WEBHOOK_SECRET, body);
    return signatureHeader === expectedSignature;
  }

  async syncAtsPosition(input: AtsSyncPositionInput & { syncedBy: string }) {
    logger.info({ externalId: input.externalId, title: input.title }, 'ATS职位同步（占位）');

    const existing = await prisma.referralPosition.findFirst({
      where: { positionCode: `ATS-${input.externalId}` },
    });

    if (existing) {
      return prisma.referralPosition.update({
        where: { id: existing.id },
        data: {
          title: input.title,
          department: input.department,
          description: input.description,
          baseRewardAmount: input.baseRewardAmount,
          maxRewardAmount: input.baseRewardAmount * 1.5,
          totalQuota: input.totalQuota,
        },
      });
    }

    return prisma.referralPosition.create({
      data: {
        positionCode: `ATS-${input.externalId}`,
        title: input.title,
        department: input.department,
        description: input.description,
        baseRewardAmount: input.baseRewardAmount,
        maxRewardAmount: input.baseRewardAmount * 1.5,
        totalQuota: input.totalQuota,
        validFrom: new Date(),
        validUntil: addMinutes(new Date(), input.validDays * 24 * 60),
        publishedBy: input.syncedBy,
        tags: ['ATS同步'],
      },
    });
  }

  async syncAtsCandidate(input: AtsSyncCandidateInput & { syncedBy: string }) {
    logger.info({ externalId: input.externalId }, 'ATS候选人同步（占位）');

    const position = await prisma.referralPosition.findFirst({
      where: { positionCode: `ATS-${input.positionExternalId}` },
    });
    if (!position) {
      throw new BadRequestError('未找到对应的职位，请先同步职位');
    }

    let referrerId = input.syncedBy;
    if (input.referrerEmployeeId) {
      const referrer = await prisma.user.findFirst({
        where: { employeeId: input.referrerEmployeeId },
      });
      if (referrer) referrerId = referrer.id;
    }

    const stage = input.stage ? ATS_STAGE_MAPPING[input.stage] : ReferralStage.SUBMITTED;

    const { nanoid } = await import('nanoid');
    const referralCode = `REF-${nanoid(10).toUpperCase()}`;

    const referral = await prisma.referral.create({
      data: {
        referralCode,
        positionId: position.id,
        referrerId,
        candidateName: input.candidateName,
        candidateEmail: input.candidateEmail,
        candidatePhone: input.candidatePhone,
        resumeUrl: input.resumeUrl,
        currentStage: stage || ReferralStage.SUBMITTED,
        antiCheatFlags: [],
      },
    });

    if (stage) {
      await prisma.stageHistory.create({
        data: {
          referralId: referral.id,
          toStage: stage,
          operatorId: input.syncedBy,
          remark: 'ATS同步',
        },
      });
    }

    return referral;
  }
}

export const integrationService = new IntegrationService();
