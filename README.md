# 内推悬赏与招聘推荐奖励后端服务

企业级员工内推悬赏金发放与推荐追踪系统后端服务。

## 技术栈

- **框架**: Node.js + Express + TypeScript
- **ORM**: Prisma
- **数据库**: PostgreSQL
- **日志**: Pino
- **校验**: Zod
- **认证占位**: JWT

## 项目工程组织

```
src/
├── config/                      # 全局配置（环境变量、Zod校验）
│   └── index.ts
├── routes/                      # 路由聚合层
│   └── index.ts
├── shared/                      # 共享基础设施
│   ├── db/prisma.ts             # Prisma 客户端单例
│   ├── errors/AppError.ts       # 统一异常体系
│   ├── middleware/errorHandler.ts
│   ├── types/enums.ts           # 核心枚举
│   └── utils/                   # 日志、响应封装
├── modules/                     # 业务模块（按领域划分）
│   ├── position/                # 职位内推模块
│   │   ├── dto/
│   │   ├── services/
│   │   ├── controllers/
│   │   └── routes/
│   ├── referral/                # 推荐流程模块
│   ├── reward/                  # 奖励规则引擎模块
│   ├── anticheat/               # 反作弊模块
│   ├── payout/                  # 结算发放模块
│   ├── analytics/               # 统计报表模块
│   └── integration/             # 开放接口层（ATS/Webhook）
└── index.ts                     # 应用入口
```

## 快速启动

```bash
# 1. 安装依赖
npm install

# 2. 配置环境变量
cp .env.example .env
# 修改 DATABASE_URL 等配置

# 3. 初始化数据库
npm run prisma:migrate
npm run prisma:generate

# 4. 启动开发服务器
npm run dev
```

---

## 核心设计说明

### 1. 奖励规则的可配置结构与阶段触发

**数据模型结构**（见 `prisma/schema.prisma`）：

```
RewardRule（奖励规则）
├── RewardStageRule[]  阶段奖励配置
│   ├── stage          触发阶段（RESUME_PASSED / INTERVIEW_PASSED / HIRED / PROBATION_PASSED）
│   ├── amount         固定金额
│   ├── percentage     基础赏金百分比（与 amount 二选一）
│   └── isEnabled      是否启用
├── TieredReward[]     阶梯奖励配置
│   ├── minCount / maxCount  累计推荐成功人数区间
│   ├── multiplier           金额乘数（如 1.2 表示 ×120%）
│   └── bonusAmount          额外一次性奖金
├── samePositionCap    同岗位累计奖励上限
├── samePeriodCap      同周期奖励上限 + periodDays
├── freezeDays         奖励冻结天数
└── taxRate            个税占位比例（默认 20%）
```

**阶段触发流程**（见 `modules/reward/services/reward-engine.service.ts`）：

1. 推荐流程流转阶段时，`referralService.updateStage()` 自动调用 `rewardEngineService.triggerStageReward()`
2. 引擎通过 `STAGE_REWARD_TRIGGERS` 白名单判断该阶段是否应奖励
3. 查询该职位绑定的规则（`rewardRuleService.getRuleForPosition()`），未绑定则用默认规则
4. 计算阶梯奖励：累计成功推荐数匹配 TieredReward 区间 → 获得 multiplier 和 bonusAmount
5. 金额计算公式：
   ```
   baseAmount = stageRule.amount 或 (position.baseRewardAmount × stageRule.percentage)
   grossAmount = baseAmount × tierMultiplier + tierBonus
   taxAmount = grossAmount × taxRate
   netAmount = grossAmount - taxAmount
   ```
6. 检查同岗位奖励上限（累计 + 本次 ≤ samePositionCap）
7. 幂等校验后生成 Reward 记录，根据 freezeDays 设置 FROZEN 状态和 frozenUntil

---

### 2. 重复简历合并策略

**发现阶段**（`anticheat.service.ts → findDuplicates`）：

采用多字段加权相似度算法：

| 字段 | 权重 | 匹配方式 |
|------|------|----------|
| 邮箱 | 0.4 | 忽略大小写完全匹配 |
| 手机号 | 0.3 | 规范化后完全匹配（去除空格、+、-、括号） |
| 姓名 | 0.2 | Jaccard 字符集相似度 ≥ 0.9 |
| 身份证 | 0.1 | 完全匹配 |

默认相似度阈值 0.7，可通过接口参数 `threshold` 调整。

**合并流程**：

1. 推荐提交时自动触发 `runAllChecks()`，若发现重复候选，则标记 `isDuplicate=true` 和 `AntiCheatFlag.DUPLICATE_RESUME`
2. HR 通过 `POST /api/anticheat/merge` 指定 primaryId + duplicateIds，系统：
   - 创建 `ResumeMergeRecord`（记录 matchedFields、similarityScore）
   - 将 duplicateIds 的 Referral 记录标记 `duplicateOfId=primaryId`
3. 奖励仅向主推荐（primary）发放，重复推荐跳过奖励生成
4. HR 可通过 `/merge/:recordId/resolve` 决定 MERGED / KEPT_SEPARATE

---

### 3. 发放幂等保证

**三级幂等机制**：

| 层级 | 实现位置 | 说明 |
|------|----------|------|
| 数据库唯一约束 | `Reward.idempotencyKey UNIQUE` + `(referralId, stage) @@unique` | 同一推荐同一阶段只能有一条奖励 |
| 业务侧校验 | `reward-engine.service.ts` 中先查 existingReward | 事务前预先检查避免冲突 |
| 批量发放幂等 | `PayoutBatch.transactionId` + 批次状态机（PENDING→PAID 不可逆） | 确认发放时更新批次状态为 PAID，重复调用抛 `BATCH_ALREADY_PAID` |

**幂等 Key 格式**：
```
idempotencyKey = "reward-{referralId}-{stage}"
```

**发放状态流转**（不可逆）：
```
FROZEN ──解冻──▶ PENDING ──批量发放──▶ PAID
   │                │                       │
   └────────────────┴────申诉──────────▶ APPEALING
                       │
                       └────取消────────▶ CANCELLED
```

---

### 4. 反作弊三重防线

1. **自我推荐检测**：推荐人邮箱/手机号规范化后与候选人比对
2. **重复简历检测**：多字段加权相似度（见上文）
3. **离职回流冷却期**：匹配 `EmployeeHistory`，检查 lastWorkDate 至今是否小于 position.cooldownDays（默认 180 天）

---

### 5. API 总览

| 模块 | 前缀 | 核心接口 |
|------|------|----------|
| 健康检查 | `/api` | `GET /health` |
| 职位内推 | `/api/positions` | CRUD、分页列表、状态变更 |
| 推荐流程 | `/api/referrals` | 提交、阶段流转、HR分配 |
| 奖励规则 | `/api/reward-rules` | 规则 CRUD、默认规则、阶段奖励预览 |
| 反作弊 | `/api/anticheat` | 全量检测、查重、标记处理、简历合并 |
| 结算发放 | `/api/payout` | 奖励列表、批次发放、申诉、汇总 |
| 统计报表 | `/api/analytics` | 总览、转化率漏斗、部门/职位排行、成本分析 |
| 开放接口 | `/api/integration` | Webhook 管理、ATS 同步、投递重试 |

---

### 6. 可扩展的 Webhook 事件

已内置事件类型：

- `referral.submitted` - 推荐提交
- `referral.stage_changed` - 阶段变更
- `referral.rejected` - 推荐拒绝
- `reward.created` - 奖励生成
- `reward.paid` - 奖励发放
- `reward.appealed` - 奖励申诉
- `payout.batch_created` - 发放批次创建
- `payout.batch_confirmed` - 发放确认
- `anticheat.flagged` - 反作弊标记

签名算法：`HMAC-SHA256(secret, JSON(payload))`，请求头 `X-Webhook-Signature`。

---

## 模块分层约定

每个业务模块统一四层结构：

- **dto/** - Zod 校验 Schema + 输入输出类型
- **services/** - 纯业务逻辑，依赖 Prisma 与其他模块 Service
- **controllers/** - HTTP 层，负责参数解析、调用 Service、响应封装
- **routes/** - Express Router 定义

跨模块调用通过 Service 单例直接调用（如 ReferralService → RewardEngineService），避免循环依赖。
