import { prisma } from '../../../shared/db/prisma';
import { logger } from '../../../shared/utils/logger';
import { NotFoundError, BadRequestError, ConflictError } from '../../../shared/errors/AppError';
import { ReferralStatus } from '../../../shared/types/enums';
import type { CreatePositionInput, UpdatePositionInput, ListPositionInput } from './dto/position.dto';

export class PositionService {
  async createPosition(input: CreatePositionInput & { publishedBy: string }) {
    if (input.validUntil <= input.validFrom) {
      throw new BadRequestError('有效期结束时间必须晚于开始时间');
    }
    if (input.maxRewardAmount < input.baseRewardAmount) {
      throw new BadRequestError('最高赏金不能低于基础赏金');
    }

    const existing = await prisma.referralPosition.findUnique({
      where: { positionCode: input.positionCode },
    });
    if (existing) {
      throw new ConflictError('职位编码已存在', 'POSITION_CODE_EXISTS');
    }

    const position = await prisma.referralPosition.create({
      data: {
        ...input,
        publishedBy: input.publishedBy,
        status: ReferralStatus.ACTIVE,
      },
      include: {
        rewardRule: true,
      },
    });

    await prisma.positionStats.create({
      data: { positionId: position.id },
    });

    logger.info({ positionId: position.id, title: position.title }, '职位创建成功');
    return position;
  }

  async getPosition(id: string) {
    const position = await prisma.referralPosition.findUnique({
      where: { id },
      include: {
        rewardRule: {
          include: {
            rules: true,
            tieredRewards: true,
          },
        },
        positionStats: true,
        _count: {
          select: { referrals: true },
        },
      },
    });

    if (!position) {
      throw new NotFoundError('职位不存在');
    }
    return position;
  }

  async listPositions(input: ListPositionInput) {
    const { page, pageSize, status, department, isUrgent, keyword, sortBy, sortOrder } = input;
    const skip = (page - 1) * pageSize;

    const where: Record<string, unknown> = {};
    if (status) where.status = status;
    if (department) where.department = department;
    if (isUrgent !== undefined) where.isUrgent = isUrgent;
    if (keyword) {
      where.OR = [
        { title: { contains: keyword, mode: 'insensitive' } },
        { positionCode: { contains: keyword, mode: 'insensitive' } },
        { department: { contains: keyword, mode: 'insensitive' } },
      ];
    }

    const [positions, total] = await Promise.all([
      prisma.referralPosition.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: { [sortBy]: sortOrder },
        include: {
          rewardRule: { select: { id: true, name: true } },
          positionStats: true,
          _count: { select: { referrals: true } },
        },
      }),
      prisma.referralPosition.count({ where }),
    ]);

    return { positions, total, page, pageSize };
  }

  async updatePosition(id: string, input: UpdatePositionInput) {
    const existing = await prisma.referralPosition.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('职位不存在');
    }

    if (input.validFrom && input.validUntil) {
      if (input.validUntil <= input.validFrom) {
        throw new BadRequestError('有效期结束时间必须晚于开始时间');
      }
    } else if (input.validFrom && existing.validUntil) {
      if (existing.validUntil <= input.validFrom) {
        throw new BadRequestError('有效期结束时间必须晚于开始时间');
      }
    } else if (input.validUntil && existing.validFrom) {
      if (input.validUntil <= existing.validFrom) {
        throw new BadRequestError('有效期结束时间必须晚于开始时间');
      }
    }

    const updated = await prisma.referralPosition.update({
      where: { id },
      data: input,
      include: { rewardRule: true },
    });

    logger.info({ positionId: id }, '职位更新成功');
    return updated;
  }

  async updateStatus(id: string, status: ReferralStatus) {
    const existing = await prisma.referralPosition.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('职位不存在');
    }

    if (status === ReferralStatus.FILLED && existing.filledCount < existing.totalQuota) {
      throw new BadRequestError('尚未招满，无法标记为已招满');
    }

    return prisma.referralPosition.update({
      where: { id },
      data: { status },
    });
  }

  async incrementFilledCount(id: string) {
    const position = await prisma.referralPosition.findUnique({ where: { id } });
    if (!position) {
      throw new NotFoundError('职位不存在');
    }
    if (position.filledCount >= position.totalQuota) {
      throw new BadRequestError('已达到最大名额');
    }

    const updated = await prisma.referralPosition.update({
      where: { id },
      data: {
        filledCount: { increment: 1 },
        status:
          position.filledCount + 1 >= position.totalQuota
            ? ReferralStatus.FILLED
            : position.status,
      },
    });
    return updated;
  }

  async deletePosition(id: string) {
    const existing = await prisma.referralPosition.findUnique({
      where: { id },
      include: { _count: { select: { referrals: true } } },
    });
    if (!existing) {
      throw new NotFoundError('职位不存在');
    }
    if (existing._count.referrals > 0) {
      throw new ConflictError('该职位下已有推荐记录，无法删除', 'POSITION_HAS_REFERRALS');
    }

    await prisma.positionStats.deleteMany({ where: { positionId: id } });
    await prisma.referralPosition.delete({ where: { id } });
    logger.info({ positionId: id }, '职位删除成功');
  }
}

export const positionService = new PositionService();
