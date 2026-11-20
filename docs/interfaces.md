# 《徽BA：城市经理》接口契约（第 1 / 2 / 3 阶段 + 球员属性系统）

本文件记录已落地模块的数据契约。第 1 阶段完成配置层、类型系统、赛程/积分榜与基础比赛模拟；第 2 阶段实现主客场、状态、经济、事件与完整常规赛 UI；第 3 阶段实现季后赛、三项评分结算与平衡脚本；球员属性系统 1/3 迁移核心七维与薪资，2/3 加入子属性、状态与主客场联动，3/3 完成评分联动、平衡验证与完整交付；补充模块新增 2026 名单数据层、匿名化、位置与身体映射。

## 1. 分层与依赖方向

```
src/config/*.json  ──>  src/config/index.ts（加载 + 运行时校验）
                              │
                              ▼
src/engine/types.ts（全局类型）  <──  src/engine/*（纯逻辑，接收注入配置与 RNG）
                              │
                              ▼
src/store/gameStore.ts（Zustand） ──> src/ui/*
                              │
                              └──> src/cli.ts
```

约束：

- 引擎模块不得读取 DOM、不得直接调用 `Math.random`。
- 所有随机调用必须通过 `src/engine/rng.ts` 注入的 `RNG` 实例。
- 所有平衡数值来自 `src/config/*.json`；引擎只实现公式。
- 球员全部为抽象实体，`playerId` 形如 `p_hefei_01`（`{prefix}_{teamId}_{index}`），不含真实姓名。

## 2. 配置加载

`src/config/index.ts` 导出 `league / cities / teams / players / playerAttributes / roster2026 / tactics / economy / evaluation / homeCourt / playerProgress / events / balance` 十三个只读配置对象。`players` 由顶层阵容参数 `players.json` 与角色模板 `playerAttributes.json` 合并而成，以及：

```ts
validateConfig(): string[]
assertValidConfig(): void
```

校验覆盖：城市/球队数量与唯一性、一一对应、外援名额、薪资软上限、战术键完整性、角色人数与外援数、七维属性键与区间、子属性父键/子键/标签/偏移、薪资权重、资格与角色一致性、化学反应配置、节权重之和、结算权重之和。

## 3. 随机数合同（src/engine/rng.ts）

```ts
interface RNG {
  next(): number;                       // [0, 1)
  nextInt(min: number, max: number): number;
  nextRange(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[]; // 不修改入参
  getState(): number;
}

createRng(seed: string | number): RNG
deriveSeed(baseSeed: string | number, suffix: string | number): string
```

实现为 mulberry32；字符串种子经 FNV-1a 转为 32 位整数。相同种子与相同调用顺序必然得到相同结果。

## 4. MatchEnvironment（第 2 阶段扩展入口）

```ts
interface MatchEnvironment {
  teamId: string;
  cityId: string;
  isHome: boolean;
  homeCourtPower: number;
  awayPenalty: number;
  travelCostCoeff: number;
  climateFactor: number;
  homeCourtLevel: string;
  devilTriggerActive: boolean;
  eventContext: GameEventContext;
}

interface GameEventContext {
  eventIds: string[];
  isRivalry: boolean;
  isCriticalGame: boolean;
  homeWinStreak: number;
  attendance: number;
}
```

第 1 阶段实际行为：

- 由 `createMatchEnvironment(team, isHome, eventContext?)` 构造。
- 只使用 `homeCourtPower / awayPenalty` 计算“主队小幅加成 / 客队小幅惩罚”，权重全部来自 `league.simulation.homeCourt`。
- `travelCostCoeff`、`climateFactor`、`devilTriggerActive`、`eventContext` 全部透传但不参与计算，留给第 2 阶段。

第 2 阶段可直接读取 `city.devilTrigger` 与 `eventContext` 判定魔鬼主场，并把结果写入 `devilTriggerActive`；模拟器不需要改签名。

## 5. 比赛模拟器

### 5.1 输入

```ts
interface SimulateMatchInput {
  fixture: Fixture;                 // matchId / round / homeTeamId / awayTeamId
  home: Team;
  away: Team;
  homeEnvironment: MatchEnvironment;
  awayEnvironment: MatchEnvironment;
  league: LeagueConfig;
  tacticsConfig: TacticsConfig;
  playerConfig: PlayerConfig;
  rng: RNG;
}
```

### 5.2 输出

```ts
interface Match {
  matchId: string;
  round: number;
  homeTeamId: string;
  awayTeamId: string;
  quarters: QuarterScore[];          // 长度 = league.simulation.quarters
  homeScore: number;                 // 恒等于 quarters 主队求和
  awayScore: number;                 // 恒等于 quarters 客队求和
  winnerTeamId: string | null;       // 平局为 null
  playerStats: Record<string, PlayerGameStats[]>;
  details: Record<string, TeamSimulationDetail>;
  environment: { home: MatchEnvironment; away: MatchEnvironment };
  tactics: { home: Tactics; away: Tactics };
}

interface PlayerGameStats {
  playerId: string;
  roleType: RoleType;
  points: number;                    // 全队求和 = 球队得分（最大余数法保证）
  rebounds: number;                  // 全队求和 = league.simulation.rebounding.teamRebounds
  assists: number;                   // 全队求和 = league.simulation.rebounding.teamAssists
  usageShare: number;
}

interface TeamSimulationDetail {
  teamId: string;
  offenseEfficiency: number;
  defenseEfficiency: number;
  quarterScores: number[];
  starters: string[];
  foreignUsageImpact: ForeignUsageImpact;
}
```

### 5.3 效率公式（系数全部取自配置）

```text
进攻效率 = offense.base
         + Σ(首发.off × offense.starterAttackWeight × roleOffenseWeight[进攻][角色])
         + 外援硬解(foreignHardSolve)
         + 化学反应(chemistry)
         + 主场修正(homeCourt)
         - 疲劳 × fatigue.offenseWeight
         - 伤病 × injury.offenseWeight
         - 外援过载惩罚(foreignHardSolve.highUsage*)

防守效率 = defense.base
         + Σ(首发.def × defense.starterDefenseWeight × roleDefenseWeight[防守][角色])
         + 平均篮板(reb) × defense.reboundProtectionWeight
         + 战术克制系数 offenseVsDefense[对手进攻][本方防守] × defense.tacticCounterScale
         - 疲劳 × fatigue.defenseWeight
         - 伤病 × injury.defenseWeight

单节得分 = max(minimumScore,
             round(pace × 调整后效率 / efficiencyDivisor × quarterWeights[节]
                   + rng.nextRange(noiseMin, noiseMax)))

调整后效率 = 本方进攻效率
           + (defenseBaseline - 对手防守效率) × defenseSuppressionWeight
```

战术克制只作为防守效率上的加/减修正，不直接决定胜负。

### 5.4 球员数据统计分配

```ts
allocatePlayerStats(input: AllocationInput): AllocationResult

interface AllocationInput {
  team: Team;
  teamScore: number;
  offense: OffensiveTactic;
  tacticsConfig: TacticsConfig;
  league: LeagueConfig;
  impact?: ForeignUsageImpact;       // 可由模拟器复用，避免重复计算
}
```

```text
基础使用率 = role.usageWeight
           × usageTendency[进攻][角色]
           × (staminaBase + sta/100 × staminaScale)
           × (moraleBase + morale/100 × moraleScale)

外援占比 = 外援基础使用率之和 / 全队基础使用率之和
本土系数 = clamp(1 - max(0, 外援占比 - foreignShareThreshold)
                      × foreignOverusePenalty,
                 localMultiplierFloor, 1)
```

第 2 阶段可把 `ForeignUsageImpact.localMultiplier` 接入城市联结与赞助联动：`localMultiplier` 越低，意味着外援挤压本土球权越严重。

## 6. 赛程与积分榜

```ts
generateSchedule(teamIds: string[], rng: RNG): Schedule;      // 15 轮 × 8 场
buildStandings(matches: Match[], teamIds: string[]): StandingRow[];
buildSeasonSchedule(seed, teams): Schedule;
findTeamFixtures(schedule, teamId): Fixture[];
simulateRegularSeason(input: SeasonInput): SeasonResult;
```

排序优先级：胜场 → 同胜场组内相互胜负 → 相互净胜分 → 总净胜分 → 总得分 → teamId。

`SeasonResult` 返回完整 `matches` 与 `schedule`，第 2 阶段可直接在其上挂接事件日志与季后赛种子。

## 7. 事件接口预留（第 2 阶段实现）

```ts
interface GameEventEffect {
  eventId: string;
  targetTeamId: string;
  offenseDelta: number;
  defenseDelta: number;
  moraleDelta: number;
  fanMoodDelta: number;
  cityBondDelta: number;
  metadata?: Record<string, unknown>;
}
```

建议接入点：

1. 赛前：`createMatchEnvironment` 接收 `eventContext`，填入德比、卡位战、连胜、上座率。
2. 赛中：在 `computeTeamEfficiency` 输出后，把 `GameEventEffect[]` 的 `offenseDelta / defenseDelta` 叠加到效率。
3. 赛后：把 `moraleDelta / fanMoodDelta / cityBondDelta` 写回 `Team` 与运营状态。
4. 魔鬼主场：`City.devilTrigger` 的 `fanMoodMin / attendanceMin / condition` 已随配置加载，判定逻辑留到第 2 阶段。

## 8. 经济接口预留（第 2 阶段实现）

配置：`economy.json`（票价、上座率基线、赞助、人员成本、差旅权重、买断费权重）。

```ts
interface EconomySnapshot {
  budget: number;
  salaryUsed: number;
  gateRevenue: number;
  sponsorIncome: number;
  operatingCost: number;
  netCashFlow: number;
}

interface EconomyUpdateResult {
  snapshot: EconomySnapshot;
  fanMoodDelta: number;
  cityBondDelta: number;
  notes: string[];
}
```

建议签名：

```ts
applyEconomyUpdate(
  team: Team,
  match: Match | null,
  economy: EconomyConfig,
  environment: MatchEnvironment,
): EconomyUpdateResult;
```

第 2 阶段应把 `city.travelCostCoeff × economy.cost.travelCostWeight` 计入客场成本，把 `city.marketSize` 与 `eventContext.attendance` 计入门票收入。

## 9. 结算接口预留（第 2 阶段实现）

配置：`evaluation.json`（三项权重、分项指标权重、评级阈值）。

```ts
interface EvaluationInput {
  standings: StandingRow[];
  teamSnapshots: Record<string, EconomySnapshot>;
  fanMood: Record<string, number>;
  cityBond: Record<string, number>;
  playoffResult?: Record<string, number>;
}

interface EvaluationScore {
  teamId: string;
  record: number;
  operationHealth: number;
  cityBond: number;
  total: number;
  grade: string;
}
```

季后赛（三局两胜）与结算评分本阶段不实现；`league.playoffs` 与 `evaluation.json` 已提供全部参数。

## 10. 第 2 阶段新增接口

### 10.1 MatchEnvironment 扩展字段

`buildMatchEnvironment(context, homeCourt)` 始终返回以下字段；它们作为 `MatchEnvironment` 的附加字段存在，旧调用方仍可使用第 1 阶段字段：

```ts
homeCityId: string;
awayCityId: string;
travelDistance: number;
isBackToBack: boolean;
homeCrowdIntensity: number;
devilActive: boolean;
devilReason: string;
devilCooldownRemaining: number;
climateMod: number;
rivalryMod: number;
homeModifier: number;
awayModifier: number;
attendance: number;
travelFatigue: number;
```

- `homeCrowdIntensity = homeCourtPower×0.4 + fanPassion×0.3 + 上座率×0.2 + 主场战绩修正×0.1`，权重来自 `homeCourt.json`。
- 主队/客队效率修正先按公式计算，再按 `caps.maxModifierRate` 限制在 ±12%；魔鬼主场额外加成单独限制在 `caps.devilExtraCap`（≤5 点）。
- 魔鬼主场要求：主场类型为魔鬼、球迷情绪与上座率达标、连胜/关键轮次/德比任一条件成立；冷却中、战绩崩盘或情绪过低时降级。
- 客队年轻/低经验球员的额外波动由 `computeYoungPlayerVolatility` 计算，并注入单节随机范围。

### 10.2 状态系统

```ts
applyPostMatchProgress({
  team, match, stats, isHome, isBackToBack, devilActive, config, rng, devilFatigueCost?,
}): ProgressResult;

updateSentimentAfterMatch(team, match, localShare, config, extraFanMood?, extraCityBond?): SentimentResult;
applySentimentDeltas(team, deltas, config): Team;
decrementInjuries(team: Team): Team;
getAvailablePlayers(team: Team): Player[];
```

- 疲劳按 `PlayerGameStats.minutes` 累积；未出场球员按背靠背/常规休息恢复。
- 伤病概率由基础值、超阈值疲劳、年龄、对抗强度与魔鬼主场系数共同决定，命中后写入 `injuredGamesRemaining`，`getAvailablePlayers` 会过滤缺阵球员。
- 年轻球员按出场、得分与士气成长；老将按年龄曲线衰退。
- `fanMood` 与 `cityBond` 受胜负、主场表现、本土出场占比与事件影响，并限制在 0–100。

### 10.3 经济系统

```ts
calculateAttendance(team, economy, record, environment, override?): number;
settleTeamEconomy({ team, match, environment, economy, league, localShare, record, injuredCount, attendance? }): EconomyUpdateResult;
```

每轮赛后写入 `EconomySnapshot`：`budget / salaryUsed / gateRevenue / sponsorIncome / operatingCost / netCashFlow / travelCost / luxuryTax / attendance / localShare`。调节费按 `max(0, 薪资 - 软上限) × 费率 ÷ 轮数` 分摊。

### 10.4 事件系统

```ts
selectEvent({ values, phase, cooldowns, eventConfig, rng }): GameEventDefinition | null;
applyEventOption({ event, optionId, team, values, config, rng }): EventApplicationResult;
decrementCooldowns(cooldowns): Record<string, number>;
```

- 事件定义在 `events.json`，字段为 `eventId / title / category / phase / trigger / effects / cooldown / options`。
- 每个选项至少影响两个维度；维度包括预算、情绪、联结、士气、疲劳、伤病风险、攻防效率、上座率、本土占比等。
- 赛前事件的 `offense / defense` 作为临时修正注入 `simulateMatch.temporaryModifiers`；其余维度在选项确认时写入球队或赛事上下文。
- 季后赛分红仍留到第 3 阶段。

### 10.5 常规赛状态机（src/store/gameStore.ts）

```ts
setSeed(seed); selectTeam(teamId); startSeason();
setTactic(patch); prepareMatch(); resolveEvent(optionId); advanceRound(); resetSeason();
```

每轮 `prepareMatch` 会为 8 场比赛全部构造环境；赛前事件只作用于玩家球队。确认事件后统一模拟 8 场、结算 16 队状态与财务、更新积分榜，再按是否有赛后事件决定停留在事件卡或显示战报。`advanceRound` 递减伤病场次、事件冷却与魔鬼主场冷却；第 15 轮后进入季后赛阶段。

## 11. 第 3 阶段新增接口

### 11.1 季后赛

```ts
createInitialPlayoffSeries(standings, league): PlayoffSeries[];
createNextRoundSeries(completedSeries, standings, league): PlayoffSeries[];
getPlayoffFixture(series, league): Fixture;
recordPlayoffGame(series, match, league): PlayoffSeries;
getPlayoffRoundForTeam(teamId, allSeries): number;
getPlayoffChampion(allSeries): string | null;
```

- 首轮对阵由 `league.json` 的 `playoffs.pairings` 定义：1-8、2-7、3-6、4-5。
- 主客场由 `playoffs.homePattern` 决定，默认高种子、低种子、高种子。
- 先到 `playoffs.winsNeeded` 胜即晋级；若三场后仍无球队达到胜场门槛，按 `playoffs.tieBreak = 'higherSeed'` 判定。
- 每轮 `prepareMatch` 为该轮所有未结束系列赛各生成一场比赛，赛前事件仍只作用于玩家球队。
- 系列赛晋级时按 `economy.json` 的 `playoffDividend.byRound` 发放分红，写入 `EconomySnapshot.playoffDividend` 与 `TeamSeasonStats.playoffDividend`。

### 11.2 结算评价

```ts
evaluateSeason(input: EvaluationInput): EvaluationScore[];
```

`EvaluationInput` 包含常规赛积分榜、当前球队、财务快照、赛季统计、外援使用率、季后赛轮次、初始预算与配置。三项分数均为 0–100：

```text
战绩分 = 常规赛排名分×rankWeight + 胜率分×winRateWeight + 季后赛轮次分×playoffResultWeight
运营健康 = 预算余额分 + 薪资效率分 + 调节费分 + 伤病管理分（权重来自 evaluation.json）
城市联结 = 球迷情绪 + 本土认同 + 主场收入增长 + 正向事件 + 主场文化（权重来自 evaluation.json）

主场文化原始值 = 魔鬼主场激活次数×devil权重
              + 主场上座增长×attendanceGrowth权重
              + 主场正向事件次数×positiveEvent权重
```

外援使用率超过 `cityMetrics.foreignShareTarget` 会降低本土认同分；薪资超限会通过薪资效率与调节费两项同时压低运营健康分。评级按 `gradeThresholds` 映射为 S/A/B/C/D，不要求夺冠才能 S。

### 11.3 平衡脚本

```bash
npm run balance
```

`scripts/balance.ts` 运行 `balance.json` 指定的 100 个确定性赛季，输出夺冠队外援使用率分布、薪资超限比例、魔鬼主场主队胜率、本土占比与评级相关性、评级分布与平均调节费，并写入 `docs/balance-report.md`。若魔鬼主场胜率超过阈值且 `balance.adjustmentApplied` 为 false，会按比例下调 `homeCourt.json` 的 `devil.bonus` 与 `caps.devilExtraCap`，并标记已调整，避免重复下调。

## 12. 球员属性系统（1/3）

### 12.1 核心七维与角色类型

```ts
type AttributeKey = 'off' | 'def' | 'reb' | 'plm' | 'sta' | 'exp' | 'pot';

interface PlayerAttributes {
  off: number; def: number; reb: number; plm: number;
  sta: number; exp: number; pot: number;
  sub?: Record<string, number>;
}

type Eligibility = 'local' | 'foreign';

type RoleType =
  | 'localCore' | 'localRotation' | 'foreignBig'
  | 'foreignGuard' | 'youngProspect' | 'veteran';

interface Player {
  playerId: string;              // p_{teamId}_{index}
  roleType: RoleType;
  eligibility: Eligibility;
  age: number;
  attributes: PlayerAttributes;
  fatigue: number;
  injury: number;
  morale: number;
  injuredGamesRemaining: number;
  contract: Contract;            // annualSalary / years / buyoutCost
  usageWeight: number;
  chemistryBias: number;         // [-1, 1]
}
```

旧名到新名映射：`attack→off`、`defense→def`、`rebound→reb`、`playmaking→plm`、`stamina→sta`、`experience→exp`、`potential→pot`；角色 `本土核心→localCore`、`本土轮换→localRotation`、`外援内线→foreignBig`、`外援外线→foreignGuard`、`年轻潜力→youngProspect`、`老将→veteran`；资格 `本土/外援 → local/foreign`。

### 12.2 配置源

`src/config/playerAttributes.json` 是角色模板、薪资与市场参数的唯一来源，`config/index.ts` 将其与 `players.json` 合并为 `PlayerConfig` 后注入引擎。主要字段：

- `attributeKeys` / `attributesMin` / `attributesMax`：七维键与取值边界。
- `roleTemplates`：`label / count / age / eligibility / salaryCoeff / usageWeight / fatigue / injury / morale / attributes`，`attributes` 为七维区间。
- `salaryBase` / `salaryWeights` / `foreignPremium` / `cityMarket` / `contract`：薪资映射参数。`salaryWeights.sta = 0` 表示体能不计入薪资。
- `usage` / `chemistry`：`usageWeight` 与 `chemistryBias` 的生成参数。

### 12.3 生成接口

```ts
generatePlayer(input: {
  team: Pick<TeamConfig, 'teamId' | 'initialStrengthRange'>;
  index: number;
  roleType: RoleType;
  config: PlayerConfig;
  marketSize: number;
  rng?: RNG;
  seed?: string | number;
  age?: number;
  overrides?: PlayerOverrides;
}): Player

generateRoster(team: TeamConfig, config: PlayerConfig, rng: RNG, marketSize?: number): Player[]
buildTeams(input: BuildTeamsInput): Team[]
countForeignPlayers(roster: Player[]): number
assertForeignQuota(team, league): void
```

- 属性按模板区间采样，叠加 `(球队强度中点 - strengthBaseline) × strengthInfluence`，裁剪至配置边界；`overrides.attributes` 可覆盖指定维度。
- 每队按 `starterRolePriority` 展开各角色 `count`，当前 12 人、其中外援 2 人，不超过 `foreignQuota`。
- `usageWeight = round(template.usageWeight × (0.5 + (off×0.6 + plm×0.4)/100))`。
- `chemistryBias = clamp(chemistry.baseline + (plm−50)×0.012 + (exp−50)×0.008, −1, 1)`。

### 12.4 薪资映射

```ts
calculatePlayerSalary(input: {
  attributes: PlayerAttributes;
  roleType: RoleType;
  eligibility: Eligibility;
  marketSize: number;
  config: SalaryConfig;
}): number

computeCityMarketFactor(marketSize: number, config: SalaryConfig): number
```

```text
基础薪资 = salaryBase + off×1.2 + def×0.8 + reb×0.7 + plm×0.9 + exp×0.5 + pot×1.0
薪资     = round(基础薪资 × roleTemplates[角色].salaryCoeff
                 × (外援 ? foreignPremium : 1)
                 × clamp(marketSize / cityMarket.baseline, 0.85, 1.2))

years      = rng.nextInt(contract.yearsMin, contract.yearsMax)
buyoutCost = round(薪资 × years × contract.buyoutCoeff)
```

### 12.5 引擎适配点

- `matchSimulator`：进攻/防守/篮板贡献改用 `off / def / reb`；外援过滤改用 `foreign`；化学反应新增首发 `plm` 均值与 `chemistryBias` 均值。
- `playerStatsAllocator`：体能、篮板与组织权重改用 `sta / reb / plm`。
- `homeCourt`：客场经验适应与年轻球员波动改用 `exp`。
- `fatigueInjury`：本土出场占比改用 `local`；成长/衰退键来自 `playerProgress.development.growthKeys / declineKeys`（现为七维短名）。
- `tactics.json`：三张角色权重表的键已迁移为英文 `RoleType`。

## 13. 球员属性系统（2/3）

### 13.1 子属性

配置 `playerAttributes.json.attributeSchema` 定义父键、子键、偏移边界与展示标签。`pot` 没有子属性；`mental` 以 `(plm + exp) / 2` 为父值。

```ts
generateSubAttributes(attributes, rng, config): SubAttributeMap
getSubAttribute(player, key): number
getSubSummary(player, config?): { headline, strengths, weaknesses, mentalNote }
```

生成规则为 `clamp(round(父值 + rng.nextInt(-8, 8)), 0, 100)`，在 `generatePlayer` 内、父属性覆盖之后调用并写入 `Player.attributes.sub`。子属性只用于球探报告、事件条件判定与 UI 摘要，不进入比赛效率、统计分配或薪资公式。

### 13.2 疲劳、伤病、成长与士气

`src/engine/fatigueInjury.ts` 的纯函数与赛后入口：

```ts
computeFatigueGain(player, minutes, intensity, config): number
computeRestRecovery(player, baseRecovery, config): number
computeInjuryRisk(player, fatigue, config, options?): number
computeSeasonGrowth(player, minutes, points, config): number
computeSeasonDecline(player, config): number
computeClimateRecoveryFactor(player, climateFactor, homeCourtConfig): number
applyPostMatchProgress(input: ProgressInput): ProgressResult
```

- 强度 `intensity = intensityBase + 平均得分 × intensityScoreWeight`；疲劳增量 `出场时间 × 强度 / (sta × staScale + staBase)`，休息恢复 `baseRecovery × (recoveryStaBase + sta/max × recoveryStaWeight)`，再乘气候恢复系数。
- 伤病概率 `base × 疲劳系数 × 年龄系数 × clamp(1 − sta/max×0.3 − exp/max×0.2, riskFloor, 1)`，叠加对抗与魔鬼主场系数。
- 成长 `pot × 出场占比 × 士气系数 × 表现系数 × growthScale`，低于 `minutesThreshold` 时乘 `benchGrowthFactor`；老将衰退随 sta 提升而减小。
- 士气增量包含胜负、出场占比、`plm/exp` 化学项，德比周再叠加 `pressure` 子属性与父值偏差项；主场失利时 `updateSentimentAfterMatch` 按全队 `exp` 降低球迷情绪下滑幅度。

`ProgressInput` 在阶段 1 字段基础上新增 `climateFactor / homeCourtConfig / isRivalry / rivalryPressureWeight`，均为可选，保持旧调用兼容。

### 13.3 化学反应与更衣室

```ts
calculateTeamChemistry(team, config): TeamChemistry
computeChemistryModifier(team, config): number
getLockerRoomRisk(team, config): number
```

`TeamChemistry = { rating, plmAverage, foreignUsageShare, biasSum, veteranStability, lockerRoomRisk }`。评级由 `(plm均值 − teamPlmBaseline) × teamPlmWeight + biasSum × biasSumWeight − foreignPenalty × (外援球权占比 − foreignIdeal)²` 裁剪得到。`computeChemistryModifier` 以 `simulationWeight` 接入 `computeTeamEfficiency` 的化学修正项。`lockerRoomRisk` 由老将稳定性降低，并作为可选事件输入 `EventContextValues.lockerRoomRisk` 传入 `selectEvent` 对负面类别事件降权；未传入时不改变行为。

### 13.4 主客场联动

```ts
computeAwayAdaptation(team, config): number
computePlayerVolatility(player, environment, config): number
computeYoungPlayerVolatility(team, environment, config): number
```

- 客场适应度 `((sta均值 × staAdaptationWeight + exp均值 × expAdaptationWeight) − experienceBaseline) × adaptationWeight`，进入差旅公式的减项。
- 魔鬼主场波动 `volatility.base × (1 + 观众强度 × devilMultiplier) × (1 + (1 − exp/100) × inexperienceWeight × 100)`，按球员计算后取可用阵容均值；`exp` 越高波动越低。
- `computeClimateRecoveryFactor` 让 `age ≥ 32` 的老将在气候不适时恢复更慢，`exp` 可部分抵消。

### 13.5 调用顺序

1. `buildTeams` → `generatePlayer` → `generateSubAttributes`。
2. `createMatchEnvironment`（含适应度、观众、气候、德比与魔鬼主场标记）→ `computeTeamEfficiency`（含 `computeChemistryModifier` 与主客场修正）→ `simulateMatch`。
3. `buildEventValues`（含 `chemistry` 与 `lockerRoomRisk`）→ `selectEvent`（负面事件降权）→ `applyEventOption`。
4. `allocatePlayerStats` → `applyPostMatchProgress`（疲劳、伤病、成长、士气、气候、德比）→ `updateSentimentAfterMatch`（经验稳定球迷情绪）→ `applySentimentDeltas`。

## 15. 球员属性系统（3/3）

### 15.1 属性摘要

```ts
computeAttributeSummaries(matches: Match[], teams: Team[]): Record<string, AttributePerformanceSummary>
```

从 `Match.playerStats` 与 `Team.roster` 计算每队的本土出场占比、本土深度出场占比、本土核心 `plm/exp` 与场均得分、外援场均得分+篮板与薪资占比、年轻潜力 `pot × 出场占比`，以及三段展示文本 `localCoreText / foreignHardSolveText / youngGrowthText`。纯函数，供结算与平衡脚本共用。

### 15.2 三项评分联动

`EvaluationInput` 新增可选 `attributeSummaries`。未提供时全部联动量为 0，保持第 3 阶段行为不变。

```text
薪资结构扣分 = max(0, 外援薪资占比 − foreignSalaryShareThreshold)
             × foreignSalaryPenaltyPerExcess
             × (1 + max(0, localDepthMinShare − 本土深度出场占比) × thinDepthPenaltyFactor)
运营健康 = 原四项加权 − 薪资结构扣分

本土贡献加分 = min(localContributionMaxBonus,
    max(0, 本土出场占比 − localMinutesTarget) × localContributionBonusPerShare
  + max(0, 本土核心 plm/exp − localCorePlmExpBaseline) × localCoreBonusScale)
城市成长加分 = min(youngGrowthMaxBonus,
    max(0, 年轻 pot×出场 − youngPotMinutesTarget) × youngGrowthBonusScale)
城市联结 = 原五项加权 + 本土贡献加分 + 城市成长加分
```

`EvaluationScore.breakdown` 新增可选 `attributeSummary / salaryStructurePenalty / localContributionBonus / cityGrowthBonus`，仅用于结算界面展示，不新增隐藏评分项。战绩分不读取属性；主场文化分沿用魔鬼主场激活次数、主场上座增长与正向事件次数。

### 15.3 平衡脚本扩展

```ts
buildAttributeBalanceReport(
  samples: AttributeSeasonSample[],
  balance: BalanceConfig,
  playerConfig?: PlayerAttributesConfig,
): AttributeBalanceReport
```

`AttributeBalanceReport` 包含角色七维均值 `roleAttributeAverages`、外援贡献 `foreignContribution`、三项 `correlations`、`foreignTitleRate`、`foreignPremiumImbalance` 与 `recommendations`。

- 角色分布：六种角色的七维属性均值。
- 外援贡献：场均得分+篮板、薪资占比、单位薪资贡献。
- 相关性：本土 pot 与成长事件触发率、城市联结分与本土出场占比、运营健康分与薪资超限比例。
- 失衡判定：外援主导球队夺冠率超过 `balance.foreignTitleThreshold`（默认 70%）时标记为「属性溢价失衡」，并给出提高 `foreignPremium`、下调外援 off 上限、提高本土 pot 成长权重的建议。
- 成长事件触发率按 `balance.growthEventThreshold` 判定：年轻球员赛季累计 `off/def/reb/plm` 增量达到阈值即计一次。
- 输出：`docs/balance-report.md`、`docs/balance-report-attributes.md`、`.json` 三份。

### 15.4 调用顺序补充

5. 结算阶段：`computeAttributeSummaries(matches, teams)` → `evaluateSeason({ ..., attributeSummaries })` → `FinalResult.scores[].breakdown.attributeSummary` → 结算界面三项摘要。

## 16. 2026 名单数据层（补充模块）

### 16.1 新增类型

```ts
type PlayerPosition = 'guard' | 'forward' | 'center';
type RosterStatus = 'active' | 'adjustedIn' | 'adjustedOut' | 'added' | 'pendingConfirm';

interface PlayerRosterInfo {
  displayName: string;
  anonymousName: string;
  number: number;
  heightCm: number;
  weightKg: number;
  weightAnomaly?: boolean;
  duplicateNumber?: boolean;
  position: PlayerPosition;
  isRegisteredForeign: boolean;
  rosterStatus: RosterStatus;
  rosterVersion: string;
}

interface TeamStaff {
  leader: string;
  headCoach: string;
  assistantCoaches: string[];
  staff: string[];
  doctor: string;
}

interface RosterChangeLog {
  teamId: string;
  version: string;
  inheritedFrom: string | null;
  changes: Array<{
    type: 'replace' | 'add' | 'remove';
    outPlayerName?: string;
    inPlayerName?: string;
    effectiveRound?: number;
  }>;
}
```

`Player.rosterInfo?`、`Team.staff? / rosterVersion? / foreignRegisteredCount? / foreignUsageRate?` 均为可选，保持前两阶段手工构造对象的调用兼容；`buildTeams({ rosterConfig })` 注入名单时保证填充。

### 16.2 playerId 与匿名化

`playerId = {prefix}_{teamId}_{序号}`，不含姓名；版本记录在 `rosterInfo.rosterVersion`。`resolveDisplayName(info, playerId, anonymize)` 为唯一展示入口：开启时返回 `anonymousName`（如「安庆后卫#11」），关闭时返回 `displayName`，无名单数据时返回 `playerId`。默认开启，切换只影响 UI，不写入引擎状态。

### 16.3 导入校验

```ts
validateRoster2026(config, league, bodyMapping, rosterImport): RosterValidationReport
```

`npm run import:roster` 调用该函数并写入 `docs/roster-import-report.md`。校验覆盖：同号 `duplicateNumber`、体重异常 `weightAnomaly`、姓名规范化、跨队同名（允许，但 playerId 必须唯一）、外援注册数 ≤ `foreignQuota`、位置枚举、调整记录一致性、人数区间 `rosterImport.min/max`。异常只报告，不阻断导入。

当前 `roster_2026.json` 由《2026徽BA各参赛队调整后球员名单.docx》导入：16 队、315 人；`changes` 来自各队「本队调整」段落，`adjustedIn` 为替换入队、`added` 为增补，外援按表中「√」注册；淮北未提交调整，`inheritedFrom = initial-public-roster`。当前报告 16 条警告：安庆 #10、池州 #13 同号，六安 14 人体重超过 `anomalyWeightMax` 160kg（原值保留并标记，仅展示不进入公式）。

### 16.4 外援注册口径

`countRegisteredForeign` 读取 `rosterInfo.isRegisteredForeign`；`foreignUsageRate = foreignRegisteredCount / foreignQuota`。校验从「必须用满」改为「注册数 ≤ 上限」，六安可为 0、池州可为 1。`getAvailablePlayers` 过滤 `adjustedOut / pendingConfirm`，赛前技术会议未确认球员不可出场。低外援球队通过本土出场占比在 `evaluateSeason` 的 `localContributionBonus` 与 `economy.sponsor.localShareWeight` 获得隐性补偿；外援硬解按实际 `eligibility` 计算。

### 16.5 位置与身体映射

```ts
checkStarterPositions(starters, config): PositionCheck
positionFitFor(playerPosition, slotPosition, config): number
hasCenterScarcity(team, config): boolean
applyBodyMapping(attributes, info, config): PlayerAttributes
bodyFatigueModifier(info, config): number
bodyInjuryModifier(info, config): number
```

- 位置槽位由 `positionFit.slotOrder` 定义，首发按身高排序分配；同槽 `same`、相邻 `adjacent`、跨级 `mismatch`，系数来自配置。
- 首发缺少后卫/前锋/中锋任一时给出 `warning` 与 `efficiencyModifier`（小个/大个阵容），进入 `computeTeamEfficiency` 的攻防效率。
- 中锋数量低于 `centerScarcityThreshold` 时按 `centerScarcityReboundPenalty / centerScarcityRimPenalty` 扣防守效率。
- 身高相对 `heightBaseline` 影响 `reb` 与 `sub.rimProtect`；体重相对 `weightBaseline` 影响对抗、疲劳与伤病概率。`weightAnomaly` 为真时所有身体映射跳过，仅展示待复核。

### 16.6 调用顺序补充

7. 名单层：`roster_2026.json` → `validateRoster2026`（报告）→ `buildTeams({ rosterConfig })` → `generateRoster`（分配 `rosterInfo`、应用 `applyBodyMapping`）→ `getAvailablePlayers`（过滤未确认）→ `checkStarterPositions` / `computeTeamEfficiency`（位置修正）。

## 17. 比赛体感与反馈可读性（改进 1/3）

### 17.1 新增配置

- `matchPace.json`：`quarters[]`（`efficiencyWeight / volatilityScale / comebackWeight`）、`comeback`、`garbageTime`、`clutch`、`fouls`，全部系数来自配置，无硬编码。
- `briefingTemplates.json`：`quarterLine / quarter / devil / clutch / garbage / fatigue / injury / mvp / result` 模板与 `min/maxSentences`。
- `evaluationComments.json`：三项评语的 `high/mid/low` 模板与 `thresholds`，支持 `{foreignSalaryRatio}`、`{luxuryTaxCount}` 等变量。

### 17.2 引擎接口

```ts
getQuarterPace(config, quarterIndex): QuarterPace
computeComebackProbability(deficit, averageExp, averageClutch, config): number
computeComebackScoreBonus(deficit, roster, config, rng): number
isGarbageTime(scoreDiff, remainingSeconds, config): boolean
resolveKeyPossessions(input): { events: ClutchEvent[]; modifiers: Record<string, number> }
applyGarbageTimeProgress(changes, garbage): void
computePlayerFouls(roster, config, rng): Record<string, number>
generateMatchBriefing(match, teams, config): string[]
appendSettlementBriefing(briefing, context, config): string[]
buildSeasonTimeline(input): SeasonTimelineEntry[]
```

`SimulateMatchInput` 新增可选 `matchPaceConfig / briefingTemplatesConfig`，`AllocationInput` 新增 `garbageTime / clutchModifiers / matchPaceConfig / fouls`；旧调用不传时行为与改进前一致。

### 17.3 新增数据结构

```ts
interface ClutchEvent {
  teamId: string; playerId: string; remainingSeconds: number;
  scoreDiff: number; modifier: number; narrative: string;
}

interface GarbageTimeInfo {
  triggered: boolean; scoreDiff: number; remainingSeconds: number;
  affectedPlayerIds: string[]; benchPlayerIds: string[]; youngPlayerIds: string[];
  starterFatigueReduction: number; youngGrowthFactor: number;
}

type SeasonTimelineType =
  | 'rosterChange' | 'devilActivation' | 'injuryWave'
  | 'eventChoice' | 'playoffGame' | 'garbageTime';

interface SeasonTimelineEntry {
  round: number;
  type: SeasonTimelineType;
  description: string;
  impact: string;
}
```

`PlayerGameStats` 增加可选 `fouls / freeThrows`；`TeamSimulationDetail` 增加 `paceWeights / quarterVolatility / garbageTime / clutchEvents / clutchModifier / mvpPlayerId`；`Match` 增加 `briefing / keyPossessions / garbageTime`；`EvaluationScore.comments` 与 `FinalResult.timeline` 均为可选字段。

### 17.4 调用顺序与约束

1. 比赛：`computeTeamEfficiency` → `computeQuarterScores`（节奏权重/波动/末节反扑）→ 垃圾时间判定 → `resolveKeyPossessions`（rng 可复现、±3%/±5% 限幅）→ `computePlayerFouls` → `allocatePlayerStats`（替补时间、犯规罚时、罚球）。
2. 结算：`applyPostMatchProgress` → `applyGarbageTimeProgress` → `appendSettlementBriefing`；`buildFinalResult` → `evaluateSeason`（`commentsConfig`）→ `buildSeasonTimeline` → `FinalResult.timeline`。
3. 关键回合仅用 `playerId / teamId` 与抽象属性，不引入球员真实姓名；同种子重复调用 `resolveKeyPossessions` 结果一致。

## 19. 运营深度与叙事张力（改进 2/3）

### 19.1 新增配置

`facilities.json`、`fanOperations.json`、`mediaRelations.json`、`contracts.json`、`narrativeChains.json`；`events.json` 新增 `chainId / chainNext / cityNarrative / personalStory` 字段，事件总数扩展至 45。事件数量校验上限由 30 调整为 60。

### 19.2 引擎接口

```ts
computeEconomyFactors(input): EconomyFactors
buildEconomyAttribution(input, previous?): EconomyAttributionItem[]
getFacilityEffects(levels, config): FacilityEffects
upgradeFacility(team, type, config, cooldown): FacilityUpgradeResult
runFanOperation(team, operationId, config, cooldowns, uses): FanOperationResult
applyMediaChoice(team, opponent, optionId, config): MediaResult | null
computeRenewalAsk(player, averagePoints, cityBond, config): number
negotiateRenewal(player, askingSalary, choice, config, rng): RenewalResult
checkRoleCommitment(player, minutes, commitment, config): CommitmentCheck | null
buyoutPlayer(team, playerId, config): BuyoutResult
setNarrativeFlag(team, flag): Team
isChainDue(chain, setRound, currentRound): boolean
selectCityNarrative(cityId, config): string[]
selectPersonalStory(player, round, config, rng): PersonalStoryConfig | null
applyPersonalStoryOption(player, team, story, optionId): { player; team; message }
```

`EconomyInput.facilityAttendanceBonus`、`ProgressInput.facilityEffects` 为可选字段，不传时保持旧行为；`Team` 新增可选 `facilities / eventFlags / roleCommitments / renewalOffers`。

### 19.3 数据结构

```ts
interface EconomyAttributionItem {
  category: 'gateRevenue' | 'sponsorIncome' | 'travelCost' | 'luxuryTax' | 'netCashFlow';
  delta: number;
  reason: string;
  factors: [{ name: string; value: number }];
}

type FacilityType = 'training' | 'medical' | 'atmosphere';
interface FacilityEffects {
  fatigueMultiplier: number; growthMultiplier: number;
  injuryMultiplier: number; recoveryMultiplier: number;
  attendanceBonus: number; devilThresholdReduction: number;
}

interface RoleCommitment { playerId: string; minMinutes: number; promisedRound: number }
interface RenewalOffer {
  playerId: string; askingSalary: number; round: number;
  status: 'pending' | 'accepted' | 'pressed' | 'deferred' | 'failed';
}
```

隐藏 flag 存于 `Team.eventFlags: Record<string, boolean>`；事件链调度存于 `GameState.chainSchedules: Record<string, number>`（flag → 设置轮次），到期后自动生成下一环 `PendingEvent` 并标记 `-999`。

### 19.4 事件链与叙事线清单

- 事件链（6 条，`narrativeChains.chains`）：`sponsor_promise → local_shot_demand`（4 轮）、`veteran_mentor → veteran_legacy`（5）、`youth_promise → youth_breakthrough`（3）、`foreign_trade → foreign_agent_followup`（5）、`community_promise → community_return`（4）、`facility_promise → facility_payoff`（5）。
- 城市叙事线（`cityNarratives`）：淮北魔鬼主场保卫战、六安全本土信仰、合肥省会期望压力、芜湖江城远征记忆，各 3 个事件；对应城市主场轮次由 `selectEvent` 优先入选。
- 个人故事（`personalStories`）：家庭原因缺阵、其他球队挖角、状态低谷倾诉；按轮次、士气区间与出场时间筛选后加权抽取。
- 续约窗口在第 8 轮后开启，核心潜力阈值与要价公式见 `contracts.json`；本土角色承诺默认 25 分钟，违约扣士气 5 点。

## 20. 验收命令

```bash
npm install
npm run dev        # 选队 → 常规赛 → 季后赛 → 结算 → 重新开始
npm test           # 全部 140 项测试通过（含 UI 设计规范 14 项）
npm run build      # 类型检查 + 生产构建
npm run balance    # 100 赛季统计：基础 + 属性报告（Markdown + JSON）
npm run import:roster  # 名单导入校验并生成 docs/roster-import-report.md
npm run simulate -- --team hefei --seed demo --season
```

## 21. 第三阶段接口（AI / 难度 / 内容管线 / 存档）

### 21.1 新增配置与派生值

| 文件 | 作用 |
| --- | --- |
| `src/config/difficulty.json` | 简单/普通/困难三档倍率：薪资软上限、外援溢价、AI 强度、负面事件权重、初始预算 |
| `src/config/ai.json` | 四类 AI 策略系数、德比修正、针对玩家阈值、外援市场参数 |
| `src/config/situations.json` | 处境标签 → 初始情绪/联结增量、事件权重、默认目标提示 |
| `src/config/seasonGoals.json` | 赛季目标定义：metric、comparator、target、reward（预算 + 评级加成） |
| `src/config/eventTemplates.json` | 12 个事件模板；events.json 中 12 个事件以 `templateId + params` 填充数值 |

派生规则（不改动 16 城原始数值）：

- `effectiveSalaryCap = round(league.salarySoftCap × salarySoftCapMultiplier)`
- `effectiveForeignPremium = players.foreignPremium × foreignPremiumMultiplier`
- `effectiveInitialBudget = round(team.initialBudget × initialBudgetMultiplier)`
- `effectiveFanMood = clamp(initialFanMood + situation.fanMoodDelta, 0, 100)`，城市联结同理
- 事件权重：`weight × (category ∈ {舆论, 阵容, 伤病} ? negativeEventWeight : 1)`

### 21.2 AI 策略与竞争

```ts
type AIStrategy = 'aggressive' | 'steady' | 'local' | 'balanced';

interface MidseasonPlan {
  teamId: string; strategy: AIStrategy; wantsForeign: boolean;
  maxBid: number; reserveSpace: number; acceptLuxuryTax: boolean;
  youngFocus: boolean; localShareTarget: number; note: string;
}

interface ForeignMarketTarget {
  targetId: string; label: string; roleType: RoleType;
  eligibility: 'foreign'; attributes: PlayerAttributes;
  basePrice: number; requestedSalary: number;
}

interface ForeignBid {
  teamId: string; targetId: string; amount: number;
  affordable: boolean; strategy: AIStrategy;
}

interface ForeignMarket {
  round: number; targets: ForeignMarketTarget[]; bids: ForeignBid[];
  resolved: boolean;
  results: Array<{ targetId: string; winnerTeamId: string | null; amount: number; note: string }>;
}

interface TargetingAdjustment {
  active: boolean; marker: string; tactics: Tactics | null;
  offenseModifier: number; defenseModifier: number;
  physicalityBonus: number; notes: string[];
}

interface DerbyAdjustment {
  active: boolean; moraleBonus: number; physicalityBonus: number;
  efficiencyModifier: number; note: string;
}
```

- `decideMidseasonPlan`：按策略读取战绩/薪资占用，决定是否追外援、出价上限与保留薪资空间。
- `createForeignMarket`：以种子派生 RNG 生成 3 名抽象外援目标与 AI 报价；报价高于薪资空间或已满外援名额即标记 `affordable:false`。
- `placeBid`：玩家报价；同队同目标覆盖旧报价。
- `resolveMarket`：每名目标取 `affordable` 报价中最高者（同价按 teamId 字典序），生成抽象球员并扣减预算/更新薪资占用。
- `getTargetingAdjustment`：玩家连胜达到 `ai.targeting.winStreakThreshold` 后，按 `offenseVsDefense` 选克制战术，输出 `marker` 供赛前报告展示；外援受伤时按概率追加轻量对抗修正。
- `getDerbyAdjustment`：读取 `cities.json.rivalryTags`，AI 获得士气、对抗与效率修正；效率修正不超过 `homeCourt.caps` 推导的上限。

### 21.3 赛季目标与存档

```ts
interface GoalResult {
  goalId: string; label: string; description: string;
  completed: boolean; actual: number; target: number;
  comparator: 'gte' | 'lte'; budgetReward: number; gradeBonus: number;
}

interface SaveFile {
  format: 'hui-ba-save';
  version: number;          // 当前为 1
  savedAt: string;          // ISO 时间；测试可注入固定值
  seed: string;             // 随机种子，导入后继续模拟保持一致
  difficulty: 'easy' | 'normal' | 'hard';
  state: Record<string, unknown>; // GameState 的全部可序列化字段
}

interface ReplayEntry {
  round: number; label: string; detail: string; snapshot: string;
  type: SeasonTimelineType;
}
```

- `state` 必须包含：`seed / currentRound / teams / finances / eventLog / standings / matches / cooldowns / foreignMarket / replayLog / aiState`；其余字段（`schedule / prepared / finalResult / goalResults / chainSchedules` 等）在导出时一并写入。
- `npm run validate` 对全部配置做字段完整性、数值范围、跨文件引用校验；启动入口自动调用 `assertValidAllConfig()`。
- 存档 UI：赛季页「存档复盘」页签支持 JSON 导出/导入（同时写入 localStorage），并逐步查看关键决策复盘时间线。
- `scripts/balance.ts` 额外输出 `docs/balance-report-improved.md`：评级分布直方图、薪资超限比例、魔鬼主场胜率、本土占比×评级散点、AI 策略胜率与调参建议。

## 22. 补充第一阶段接口（新手引导与信息可读性）

### 22.1 新增配置

| 文件 | 作用 |
| --- | --- |
| `src/config/tutorial.json` | 教学种子、固定双方/战术/事件、5 个步骤、全部步骤文案与按钮文案 |
| `src/config/glossary.json` | 12 条术语：定义、别名、影响系统、相关配置字段、词典页文案 |
| `src/config/recommendation.json` | 三档推荐标签、新手推荐资格阈值、推荐理由标题 |
| `src/config/visualization.json` | 图表尺寸、配色、远途/强度阈值、属性标签与页面文案 |

`teams.json` 增加 `recommendedFor`（beginner / advanced / hardcore）与 `recommendationReason`。校验器会检查新手推荐球队的预算、强度区间与主场类型是否满足 `recommendation.beginnerCriteria`。

### 22.2 教学关卡

```ts
interface TutorialSession {
  config: TutorialConfig;
  home: Team; away: Team;
  fixture: Fixture;
  environments: MatchEnvironmentPair;
  event: EventConfig[number] | undefined;
  match: Match;
  economy: EconomySnapshot;
  attributions: EconomyAttributionItem[];
  starters: { home: Player[]; away: Player[] };
  positionCheck: PositionCheck;
}

function createTutorialSession(input?: TutorialSessionInput): TutorialSession;
function getTutorialSteps(config?: TutorialConfig): TutorialStepConfig[];
function getTutorialStep(index: number, config?: TutorialConfig): TutorialStepConfig | undefined;
function buildCounterHint(offense: string, defense: string, tacticsConfig: TacticsConfig, template: string): string;
```

- 步骤固定顺序：`lineup → tactics → scout → simulation → review`；文案全部来自 `tutorial.json.labels`。
- `GameState.tutorialCompleted` 与 `tutorialActive` 随存档写入/恢复；首次进入选队页显示教学入口，设置页可重玩。
- 教学比赛用 `createRng(deriveSeed(config.seed, 'tutorial-match'))`，双方阵容由 `buildTeams` 固定种子生成，事件取 `events.json` 中 `config.eventId`，不做随机抽取。

### 22.3 术语词典与图表数据

```ts
type TermCard = Pick<GlossaryTerm, 'termId' | 'term' | 'definition' | 'systems' | 'configFields'>;
function searchGlossary(query: string): GlossaryTerm[];
function findTermById(termId: string): GlossaryTerm | undefined;
function buildTermCard(term: GlossaryTerm): TermCard;

interface RadarPoint { key: AttributeKey; label: string; value: number; }
function buildRadarSeries(player: Player): RadarPoint[];
function buildRankingTrend(history: Record<string, RankingTrendPoint[]>, teamId: string): RankingTrendPoint[];
function buildFinanceTrend(history: Record<string, FinanceTrendPoint[]>, teamId: string): FinanceTrendPoint[];
function buildCalendarEntries(input: {
  schedule: Schedule; teams: Team[]; selectedTeamId: string;
}): CalendarEntry[];
function getTravelTier(coefficient: number): 'short' | 'medium' | 'long';
```

- `GlossaryProvider` 记录术语首次展示（`localStorage: hui-ba-glossary:seen:v1`），`Term` 组件首次出现加下划线，点击弹出定义/系统/配置字段卡片。
- 新增存档字段：`rankingHistory: Record<teamId, RankingTrendPoint[]>`、`financeHistory: Record<teamId, FinanceTrendPoint[]>`。每轮 `resolveEvent` 在后赛结算时追加排名与四项财务值，重复结算按轮次去重。
- `CalendarEntry` 从 `schedule.ts` 的 `Fixture` 派生，`isRivalry` 复用 `isRivalryMatch`，`travelFatigue` 复用 `buildMatchEnvironment`，不新增隐藏项。
- SVG 图表为轻量实现：`RadarChart` / `TrendChart` / `HeatmapGrid`，所有颜色、阈值与文案读取 `visualization.json`。

## 23. 补充第二阶段接口（氛围、叙事与重玩）

### 23.1 新增配置

| 文件 | 作用 |
| --- | --- |
| `src/config/commentary.json` | 每节 4–6 条、末节额外 1–2 条；7 类解说词库与 UI 文案 |
| `src/config/audio.json` | 5 个音效占位事件、强度参数与开关文案 |
| `src/config/relationships.json` | 关系数量/权重、化学与更衣室风险系数、3 个更衣室事件 |
| `src/config/achievements.json` | 18 个成就定义、6 项纪录字段与纪录墙 UI 文案 |
| `src/config/shareCard.json` | SVG 卡片尺寸、配色、6 行模板与变量默认值 |
| `cities.json.cultureEasterEggs` | 16 城各 1–2 条文化彩蛋（数值字段未改动） |

### 23.2 文字直播与音效占位

```ts
function generateCommentary(input: {
  match: Match; home: Team; away: Team; config: CommentaryConfig;
  audio: AudioConfig; seed: string; homeCrowdIntensity?: number; devilActive?: boolean;
}): CommentaryEntry[];
function generateAudioCues(entries: CommentaryEntry[], config: AudioConfig,
  homeCrowdIntensity?: number, devilActive?: boolean): AudioCueEvent[];
function filterAudioCues(cues: AudioCueEvent[], enabled: boolean): AudioCueEvent[];
```

- `simulateMatch` 新增可选参数 `commentaryConfig / audioConfig / commentarySeed`；生成的 `Match.commentary` 与 `Match.audioCues` 随存档写入，可在赛后「文字直播回放」按节查看、逐条推进或跳过。
- 音效强度 = `baseIntensity + homeCrowdIntensity × audio.crowdWeight + (devilActive ? audio.devilBonus : 0)`，上限 1；`audioEnabled=false` 时 `filterAudioCues` 返回空数组，UI 不显示触发标记。

### 23.3 关系网、成就与彩蛋

```ts
function generateRelationships(team: Team, config: RelationshipConfig, seed: string): Record<string, RelationshipLink[]>;
function relationshipChemistryModifier(links: Record<string, RelationshipLink[]> | undefined, config: RelationshipConfig): number;
function relationshipRiskAdjuster(links: Record<string, RelationshipLink[]> | undefined, config: RelationshipConfig): number;
function propagateMorale(team: Team, config: RelationshipConfig, seed: string): Team;
function selectLockerRoomEvent(input: {
  team: Team; values: EventContextValues; config: RelationshipConfig; rng: RNG;
}): GameEventDefinition | null;

function evaluateAchievements(input: AchievementInput): UnlockedAchievement[];
function updateRecords(current: SeasonRecords, metrics: Record<string, number>,
  finalResult: FinalResult | null, teamId: string): SeasonRecords;
function loadRecords(): SeasonRecords;
function saveRecords(records: SeasonRecords): boolean;
function buildShareCardSvg(input: ShareCardInput): string;
function selectEasterEgg(city: City, flags: EasterEggFlags): string | null;
```

- `Team.relationships` 由 `playerGenerator` 按 `(seed, teamId)` 派生；`chemistry.ts` 将友好/紧张关系折算为 `rating` 与 `lockerRoomRisk` 修正，不新增比赛公式项。
- `GameState` 新增 `audioEnabled / achievements / records / easterEggs`；成就在赛季结算时统一判定，纪录写入 `localStorage: hui-ba-city-manager:records:v1` 并进入存档，可跨赛季累积。
- 彩蛋条件优先级：`goalComplete → rivalryWin → devilActive → homeStreak`；命中后写入 `Match.easterEgg` 与 `GameState.easterEggs[matchId]`，仅叙事、不修改数值。

## 24. 补充第三阶段接口（工程健壮性与运营工具）

### 24.1 新增配置

| 文件 | 作用 |
| --- | --- |
| `src/config/engineering.json` | 批量模拟、性能基准阈值、覆盖率阈值、调参参数定义 |
| `src/config/accessibility.json` | 高对比度/色盲友好配色、字号、断点、aria 标签、设置页文案 |
| `src/config/csvExport.json` | 5 组 CSV 数据集的列定义与文件命名规则 |

### 24.2 性能与批量模拟

```ts
interface EfficiencyCache {
  get(context: EfficiencyContext): TeamEfficiency | undefined;
  set(context: EfficiencyContext, value: TeamEfficiency): void;
  clear(): void;
  readonly size: number;
}
function createEfficiencyCache(): EfficiencyCache;
function buildEfficiencyCacheKey(context: EfficiencyContext): string;

interface BatchSeasonResult {
  index: number; seed: string; championTeamId: string | null;
  championStrategy: string | null; scores: Array<{ teamId: string; grade: string; total: number }>;
  completedRounds: number;
}
interface BatchSummary {
  seasons: number; results: BatchSeasonResult[]; averageTotal: number;
  gradeCounts: Record<string, number>; strategyCounts: Record<string, number>; elapsedMs: number;
}
function simulateBatchSeasons(input: {
  seasons?: number; seed: string; teamId?: string; chunkSize?: number;
  onProgress?: (done: number, total: number) => void;
}): Promise<BatchSummary>;
function compareTuning(input: {
  seed: string; seasons?: number; teamId?: string;
  baseline: Record<string, number>; candidate: Record<string, number>;
}): Promise<{ baseline: BatchSummary; candidate: BatchSummary; restored: boolean }>;
```

- `SimulateMatchInput.efficiencyCache` 为可选参数；缓存键序列化阵容/战术/环境/修正，命中后跳过 `computeTeamEfficiency`。
- 批量模拟按 `engineering.batch.chunkSize` 分片，每片 `setTimeout(0)` 让出主线程；`compareTuning` 在 `finally` 中恢复原始参数。
- `npm run benchmark` 输出 `docs/benchmark-report.md`：单场冷/热耗时、批量耗时、堆内存变化与阈值判定。

### 24.3 调参、存档槽与导出

```ts
function snapshotTuning(): Record<string, number>;
function applyTuning(values: Record<string, number>): Record<string, { from: number; to: number }>;
function exportTuningDiff(baseline: Record<string, number>, current: Record<string, number>): string;

function slotKey(slot: number): string; // hui-ba-city-manager:slot:{1|2|3}
function migrateSave(raw: unknown): { save: SaveFile | null; warnings: string[]; compatible: boolean };
function saveToSlot(slot: number, save: SaveFile): boolean;
function loadFromSlot(slot: number): MigrationResult;
function listSlots(): Array<{ slot: number; save: SaveFile | null; warnings: string[] }>;

function buildCsvBundle(state: unknown, config?: CsvExportConfig): CsvFile[];
function toCsv(datasetKey: string, rows: Array<Record<string, unknown>>, config: CsvExportConfig): string;
function downloadCsv(file: CsvFile): void;
```

- `GameState` 新增 `activeSlot / autoSaveEnabled / lastAutoSaveAt`。每轮 `resolveEvent` 结算和 `advanceRound` 后自动写入当前槽；手动「另存当前槽」与「读取当前槽」在存档页提供。
- 存档版本当前仍为 `1`；`migrateSave` 支持旧版（缺少 `version` 或 `version < 1`）补齐字段并升级，版本高于当前返回 `compatible:false` 与提示文案。`importSave` 走迁移入口。
- CSV 列定义见 `docs/data-export.md`；导出文件名包含赛季标识与种子（时间戳由 `savedAt/seed` 提供，避免单测不稳定）。

### 24.4 无障碍与 CI

```ts
interface AccessibilityPrefs { highContrast: boolean; colorBlind: boolean; fontSize: 'small' | 'medium' | 'large' }
function loadAccessibilityPrefs(): AccessibilityPrefs;
function saveAccessibilityPrefs(prefs: AccessibilityPrefs): boolean;
function applyAccessibility(prefs: AccessibilityPrefs): void; // 写入 documentElement 的 data-* 与 CSS 变量
```

- 核心操作均使用原生 `button/select/input`，支持 Tab / Shift+Tab / Enter；选队、开赛、事件选择按钮带配置中的 `aria-label`。
- `npm run test:coverage`：v8 覆盖率报告写入 `coverage/`，阈值 `engine ≥85%`、`validator ≥90%`、`evaluation ≥90%`。
- `npm run test:e2e`：jsdom + React `act` 轻量 E2E，覆盖完整流程、存档往返、教学与分享卡片。`npm run ci` 顺序执行校验、覆盖率、E2E 与构建；`.github/workflows/ci.yml` 同步。

## 25. UI 设计与实现规范接口

### 25.1 新增配置

| 文件 | 作用 |
| --- | --- |
| `src/config/theme.json` | 底色预设、颜色/字体/间距/圆角/阴影/布局/动效 token、属性阈值、导航与全部 UI 文案 |
| `cities.json.themeColor` | 每城 `#RRGGBB` 主色（按地区文化推定，仅 UI 小面积点缀，不改变数值） |

### 25.2 主题引擎

```ts
function getTheme(): ThemeConfig;
function themeCssVars(config?: ThemeConfig): Record<string, string>;
function applyTheme(config?: ThemeConfig, animationsEnabled?: boolean): void;
function themeCopy(key: string, values?: Record<string, string | number>, config?: ThemeConfig): string;
function cityAccent(city?: City): string;
function attributeTone(value: number, config?: ThemeConfig): 'low' | 'mid' | 'high';
```

- `themeCssVars` 将配置展开为 `--t-color-* / --t-font-* / --t-space-* / --t-radius-* / --t-shadow-* / --t-layout-* / --t-motion-*` 等 CSS 变量，`applyTheme` 在 `documentElement` 上注入并设置 `data-theme` / `data-animations`。
- `styles.css` 只引用 `var(--t-*)` 与无障碍 `var(--a11y-*)`，不再写死颜色、字体、间距、圆角或阴影。
- 三档字号与高对比度/色盲友好仍由 `accessibility.json` 与 `applyAccessibility` 提供；`data-animations='false'` 时禁用所有动效。

### 25.3 新增 UI 组件

`src/ui/Shell.tsx` 提供：

- `AppFrame` / `TopStatusBar` / `SideNav`：常驻顶部状态栏、待处理角标、左侧导航与窄屏折叠。
- `ThemeRoot`：把主题 token 注入根节点。
- `SetupDetail` / `CityRadar`：选队页右侧详情与城市主场画像。
- `HalfCourt` / `AttributeBar`：半场首发点位与配置阈值的三色属性条。
- `TacticCards` / `QuarterBars` / `AttributionList`：三选一战术卡与克制提示、四节堆叠柱、财务归因因子。
- `EventOverlay` / `FinalScoreCards`：事件浮层（稍后处理保留待办）与结算三项评分卡。

所有可见文案通过 `theme.copy` 与 `themeCopy` 变量占位生成；术语解释沿用 `GlossaryProvider`。
