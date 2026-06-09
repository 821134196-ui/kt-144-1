import { prisma } from '../../../shared/db/prisma';
import { ReferralStage, RewardStatus } from '../../../shared/types/enums';
import type {
  ConversionStatsInput,
  DepartmentRankingInput,
  PositionRankingInput,
  CostAnalysisInput,
} from './dto/analytics.dto';

export interface ConversionFunnel {
  stage: ReferralStage;
  count: number;
  conversionRate: number;
}

export interface DepartmentRanking {
  department: string;
  referralCount: number;
  interviewCount: number;
  hireCount: number;
  hireRate: number;
  totalReward: number;
}

export interface PositionRanking {
  positionId: string;
  title: string;
  department: string;
  referralCount: number;
  interviewCount: number;
  hireCount: number;
  viewCount: number;
  totalRewardPaid: number;
}

export interface CostAnalysisItem {
  groupKey: string;
  totalReward: number;
  totalTax: number;
  totalGross: number;
  rewardCount: number;
  avgReward: number;
  hireCount: number;
  costPerHire: number;
}

export class AnalyticsService {
  async getConversionFunnel(input: ConversionStatsInput = {}) {
    const where = this.buildDateFilter(input.startDate, input.endDate, 'referrals');

    const stages: ReferralStage[] = [
      ReferralStage.SUBMITTED,
      ReferralStage.SCREENING,
      ReferralStage.RESUME_PASSED,
      ReferralStage.INTERVIEW_SCHEDULED,
      ReferralStage.INTERVIEW_PASSED,
      ReferralStage.OFFER_SENT,
      ReferralStage.HIRED,
      ReferralStage.PROBATION_PASSED,
    ];

    const stageCounts: Record<string, number> = {};
    for (const stage of stages) {
      stageCounts[stage] = await prisma.referral.count({
        where: {
          ...(where as Record<string, unknown>),
          stageHistory: {
            some: { toStage: stage },
          },
          ...(input.department
            ? { position: { department: input.department } }
            : {}),
        },
      });
    }

    const submittedCount = stageCounts[ReferralStage.SUBMITTED] || 0;

    const funnel: ConversionFunnel[] = stages.map((stage, idx) => {
      const count = stageCounts[stage] || 0;
      const prevCount =
        idx === 0 ? count : stageCounts[stages[idx - 1]] || count || 1;
      const conversionRate = prevCount > 0 ? count / prevCount : 0;

      return {
        stage,
        count,
        conversionRate: Number(conversionRate.toFixed(4)),
      };
    });

    const overallConversion =
      submittedCount > 0
        ? (stageCounts[ReferralStage.HIRED] || 0) / submittedCount
        : 0;

    return {
      funnel,
      overallConversion: Number(overallConversion.toFixed(4)),
      totalSubmitted: submittedCount,
      totalHired: stageCounts[ReferralStage.HIRED] || 0,
    };
  }

  async getDepartmentRanking(input: DepartmentRankingInput = {}) {
    const { limit = 20 } = input;
    const where = this.buildDateFilter(input.startDate, input.endDate, 'referrals');

    const raw = await prisma.referral.groupBy({
      by: [],
      where: where as Record<string, unknown>,
    });

    const users = await prisma.user.findMany({
      include: {
        referralsMade: {
          include: {
            position: true,
            rewards: true,
          },
        },
      },
    });

    const deptMap = new Map<
      string,
      {
        referralCount: number;
        interviewCount: number;
        hireCount: number;
        totalReward: number;
      }
    >();

    for (const user of users) {
      const dept = user.department || '未分配';
      if (!deptMap.has(dept)) {
        deptMap.set(dept, {
          referralCount: 0,
          interviewCount: 0,
          hireCount: 0,
          totalReward: 0,
        });
      }
      const stats = deptMap.get(dept)!;
      stats.referralCount += user.referralsMade.length;

      for (const ref of user.referralsMade) {
        if (
          [
            ReferralStage.INTERVIEW_SCHEDULED,
            ReferralStage.INTERVIEW_PASSED,
            ReferralStage.HIRED,
            ReferralStage.PROBATION_PASSED,
          ].includes(ref.currentStage)
        ) {
          stats.interviewCount++;
        }
        if (
          [ReferralStage.HIRED, ReferralStage.PROBATION_PASSED].includes(
            ref.currentStage,
          )
        ) {
          stats.hireCount++;
        }
        for (const r of ref.rewards) {
          if (r.status !== RewardStatus.CANCELLED) {
            stats.totalReward += Number(r.netAmount);
          }
        }
      }
    }

    const ranking: DepartmentRanking[] = Array.from(deptMap.entries())
      .map(([department, stats]) => ({
        department,
        referralCount: stats.referralCount,
        interviewCount: stats.interviewCount,
        hireCount: stats.hireCount,
        hireRate:
          stats.referralCount > 0
            ? Number((stats.hireCount / stats.referralCount).toFixed(4))
            : 0,
        totalReward: Number(stats.totalReward.toFixed(2)),
      }))
      .sort((a, b) => b.hireCount - a.hireCount)
      .slice(0, limit);

    return { ranking, total: ranking.length };
  }

  async getPositionRanking(input: PositionRankingInput = {}) {
    const { limit = 20 } = input;

    const positions = await prisma.referralPosition.findMany({
      include: {
        positionStats: true,
        _count: { select: { referrals: true } },
        referrals: {
          include: { rewards: true },
        },
      },
      orderBy: [{ isUrgent: 'desc' }, { priority: 'desc' }],
      take: limit,
    });

    const ranking: PositionRanking[] = positions.map((p) => {
      const interviewCount = p.referrals.filter((r) =>
        [
          ReferralStage.INTERVIEW_SCHEDULED,
          ReferralStage.INTERVIEW_PASSED,
          ReferralStage.HIRED,
          ReferralStage.PROBATION_PASSED,
        ].includes(r.currentStage),
      ).length;
      const hireCount = p.referrals.filter((r) =>
        [ReferralStage.HIRED, ReferralStage.PROBATION_PASSED].includes(
          r.currentStage,
        ),
      ).length;
      const totalRewardPaid = p.referrals.reduce((sum, r) => {
        return (
          sum +
          r.rewards
            .filter((rw) => rw.status === RewardStatus.PAID)
            .reduce((s, rw) => s + Number(rw.netAmount), 0)
        );
      }, 0);

      return {
        positionId: p.id,
        title: p.title,
        department: p.department,
        referralCount: p._count.referrals,
        interviewCount,
        hireCount,
        viewCount: p.positionStats?.viewCount || 0,
        totalRewardPaid: Number(totalRewardPaid.toFixed(2)),
      };
    });

    ranking.sort((a, b) => b.referralCount - a.referralCount);

    return { ranking, total: ranking.length };
  }

  async getCostAnalysis(input: CostAnalysisInput = {}) {
    const { groupBy = 'department' } = input;

    const rewards = await prisma.reward.findMany({
      where: {
        status: {
          in: [RewardStatus.FROZEN, RewardStatus.PENDING, RewardStatus.PAID, RewardStatus.APPEALING],
        },
      },
      include: {
        referral: {
          include: { position: true, referrer: true },
        },
      },
    });

    const groupMap = new Map<
      string,
      {
        totalReward: number;
        totalTax: number;
        totalGross: number;
        rewardCount: number;
        hireReferralIds: Set<string>;
      }
    >();

    for (const reward of rewards) {
      let key = '未知';
      if (groupBy === 'department') {
        key = reward.referral.referrer.department || '未分配';
      } else if (groupBy === 'position') {
        key = reward.referral.position.title;
      } else if (groupBy === 'month') {
        const d = reward.createdAt;
        key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      }

      if (!groupMap.has(key)) {
        groupMap.set(key, {
          totalReward: 0,
          totalTax: 0,
          totalGross: 0,
          rewardCount: 0,
          hireReferralIds: new Set(),
        });
      }
      const entry = groupMap.get(key)!;
      entry.totalReward += Number(reward.netAmount);
      entry.totalTax += Number(reward.taxAmount);
      entry.totalGross += Number(reward.grossAmount);
      entry.rewardCount++;

      if (
        [ReferralStage.HIRED, ReferralStage.PROBATION_PASSED].includes(
          reward.referral.currentStage,
        )
      ) {
        entry.hireReferralIds.add(reward.referralId);
      }
    }

    const analysis: CostAnalysisItem[] = Array.from(groupMap.entries()).map(
      ([key, entry]) => {
        const hireCount = entry.hireReferralIds.size;
        return {
          groupKey: key,
          totalReward: Number(entry.totalReward.toFixed(2)),
          totalTax: Number(entry.totalTax.toFixed(2)),
          totalGross: Number(entry.totalGross.toFixed(2)),
          rewardCount: entry.rewardCount,
          avgReward:
            entry.rewardCount > 0
              ? Number((entry.totalReward / entry.rewardCount).toFixed(2))
              : 0,
          hireCount,
          costPerHire:
            hireCount > 0
              ? Number((entry.totalReward / hireCount).toFixed(2))
              : 0,
        };
      },
    );

    analysis.sort((a, b) => b.totalReward - a.totalReward);

    const totals = analysis.reduce(
      (acc, item) => ({
        totalReward: acc.totalReward + item.totalReward,
        totalTax: acc.totalTax + item.totalTax,
        totalGross: acc.totalGross + item.totalGross,
        totalRewardCount: acc.totalRewardCount + item.rewardCount,
        totalHires: acc.totalHires + item.hireCount,
      }),
      { totalReward: 0, totalTax: 0, totalGross: 0, totalRewardCount: 0, totalHires: 0 },
    );

    return {
      analysis,
      summary: {
        ...totals,
        avgRewardPerHire:
          totals.totalHires > 0
            ? Number((totals.totalReward / totals.totalHires).toFixed(2))
            : 0,
      },
    };
  }

  async getOverviewStats() {
    const [
      totalPositions,
      activePositions,
      totalReferrals,
      totalHired,
      totalRewardsPaid,
    ] = await Promise.all([
      prisma.referralPosition.count(),
      prisma.referralPosition.count({ where: { status: 'ACTIVE' } }),
      prisma.referral.count(),
      prisma.referral.count({
        where: {
          currentStage: { in: [ReferralStage.HIRED, ReferralStage.PROBATION_PASSED] },
        },
      }),
      prisma.reward.aggregate({
        where: { status: RewardStatus.PAID },
        _sum: { netAmount: true },
      }),
    ]);

    return {
      totalPositions,
      activePositions,
      totalReferrals,
      totalHired,
      totalRewardsPaid: Number(totalRewardsPaid._sum.netAmount || 0).toFixed(2),
      conversionRate:
        totalReferrals > 0
          ? Number((totalHired / totalReferrals).toFixed(4))
          : 0,
    };
  }

  private buildDateFilter(
    startDate?: Date,
    endDate?: Date,
    _modelType?: string,
  ): Record<string, unknown> {
    const where: Record<string, unknown> = {};
    if (startDate || endDate) {
      where.createdAt = {};
      if (startDate) (where.createdAt as Record<string, unknown>).gte = startDate;
      if (endDate) (where.createdAt as Record<string, unknown>).lte = endDate;
    }
    return where;
  }
}

export const analyticsService = new AnalyticsService();
