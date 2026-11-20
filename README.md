# 徽BA：城市经理

TypeScript + React + Vite 实现的单机篮球经理游戏。玩家选择一支安徽城市球队，完成 15 轮单循环常规赛、8 队三局两胜季后赛，最后按战绩、运营健康、城市联结三项评分获得 S/A/B/C/D 评级。所有球员均为抽象实体，不含真实姓名；所有平衡数值来自 `src/config/*.json`，模拟引擎与 UI 分离，随机过程可通过种子复现。

## 快速开始

```bash
npm install
npm run dev
```

开发服务器默认运行在 `http://127.0.0.1:5173/`。

其他命令：

```bash
npm test           # 运行全部 140 项测试（含 UI 设计规范 14 项）
npm run test:coverage  # v8 覆盖率报告，阈值 engine≥85% / validator≥90%
npm run test:e2e   # 轻量 E2E（jsdom）：完整流程 / 存档 / 教学 / 分享卡片
npm run benchmark  # 单场与批量模拟性能基准，输出 docs/benchmark-report.md
npm run ci         # 校验 + 覆盖率 + E2E + 构建
npm run build      # 类型检查 + 生产构建
npm run preview    # 预览生产构建
npm run validate   # 配置热校验：字段完整性、数值范围、跨文件引用
npm run simulate -- --team hefei --seed demo --season
npm run balance    # 100 赛季平衡模拟，输出基础/属性/改进版三份报告（Markdown + JSON）
npm run import:roster  # 校验 roster_2026.json 并输出 docs/roster-import-report.md
```

## 完整游戏流程

1. 选择球队：查看主场类型、市场体量、预算、薪资与阵容特点。
2. 常规赛：15 轮，每轮 8 场；玩家可在赛前调整进攻重心与防守策略，查看球探报告。
3. 事件卡：赛前/赛后事件每个选项至少影响两个维度，选择后写入球队状态或临时攻防修正。
4. 战报：四节比分、球员数据、关键回合、疲劳与伤病变化。
5. 季后赛：前 8 名按 1-8 / 2-7 / 3-6 / 4-5 对阵，三局两胜，逐轮晋级。
6. 结算：展示三项评分、综合评级、全联盟评级与简短评语，可重新开始新赛季。

## 项目结构

```text
src/
  config/          配置 JSON 与统一校验
    league.json          联赛、赛程、季后赛结构
    cities.json          16 城原始配置（数值未改动）
    teams.json           16 支球队初始状态
    players.json         球员顶层参数（七维键、英文角色优先级）
    playerAttributes.json 核心七维角色模板、薪资权重、位置适配与身体映射
    roster_2026.json     16 队 2026 展示层名单（真实姓名仅在此文件与展示层）
    tactics.json         攻防三角克制与使用率倾向
    economy.json         门票、赞助、成本、季后赛分红
    evaluation.json      三项评分权重、评级阈值、评语
    homeCourt.json       主客场、魔鬼主场、差旅、波动参数
    playerProgress.json  疲劳、伤病、成长、情绪参数
    events.json          24 个事件（12 个由模板 + 参数生成）
    eventTemplates.json  12 个事件模板
    difficulty.json      简单/普通/困难三档倍率
    ai.json              AI 策略、德比修正、针对玩家与外援市场系数
    situations.json      球队运营处境标签
    seasonGoals.json     赛季目标与奖励
    tutorial.json        教学比赛步骤与文案
    glossary.json        术语词典条目
    recommendation.json  推荐球队标签与新手资格阈值
    visualization.json   图表配色、阈值与页面文案
    commentary.json      逐节解说词库与回放文案
    audio.json           音效占位事件与强度参数
    relationships.json   关系网系数与更衣室事件
    achievements.json    成就定义与纪录墙字段
    shareCard.json       SVG 分享卡片模板
    engineering.json     批量模拟、基准、覆盖率与调参阈值
    accessibility.json   高对比度/色盲配色、字号、aria 标签
    csvExport.json       5 组 CSV 列定义
    theme.json           视觉基调、布局、动效与全部界面文案 token
    balance.json         平衡脚本阈值
    matchPace.json       四节节奏、反扑、垃圾时间、关键回合与犯规罚球参数
    briefingTemplates.json 赛后叙事简报模板
    evaluationComments.json 三项评分评语模板
    facilities.json  三类设施等级、成本与效果系数
    fanOperations.json 球迷主动操作、冷却与边际递减
    mediaRelations.json 赛前发布会三选项效果
    contracts.json   续约、承诺与买断参数
    narrativeChains.json 事件链、城市叙事线与个人故事线
  engine/          纯逻辑引擎
    rng.ts / types.ts / schedule.ts / standings.ts
    playerGenerator.ts / salary.ts / subAttributes.ts / chemistry.ts / roster.ts
    attributeEvaluation.ts / balanceAttributes.ts
    rosterData.ts / positionRules.ts / bodyMapping.ts
    matchSimulator.ts / playerStatsAllocator.ts / matchPace.ts
    briefing.ts / seasonTimeline.ts
    economyAttribution.ts / facilities.ts / fanOperations.ts
    mediaRelations.ts / contracts.ts / narratives.ts
    homeCourt.ts / fatigueInjury.ts / economy.ts / events.ts
    playoffs.ts / evaluation.ts / season.ts
    difficulty.ts / aiManager.ts / goals.ts / eventGenerator.ts
    balanceImproved.ts / saveManager.ts / tutorial.ts / glossary.ts / visualization.ts
    commentary.ts / relationships.ts / achievements.ts / shareCard.ts / easterEggs.ts
    matchCache.ts / batchSimulation.ts / tuning.ts / saveSlots.ts / csvExport.ts / accessibility.ts
    validator 在 config/ 下
  store/           Zustand 赛季状态机
  ui/              React 页面（App / Shell / TutorialScreen / Glossary / Charts / EnhancedPanels / Phase2Panels / TuningPanel）
  tests/           十四组测试（共 140 项，含 UI 设计规范 14 项）
tests/e2e/        jsdom 轻量 E2E（4 项完整流程）
.github/workflows/ci.yml  CI：校验 → 覆盖率 → E2E → 构建
  cli.ts           命令行单场/常规赛验证
scripts/
  balance.ts       100 赛季平衡脚本（基础 + 属性 + 改进版三份报告）
  benchmark.ts     单场/批量性能基准脚本
  validate.ts      配置热校验入口
  importRoster.ts  名单导入校验脚本
docs/
  interfaces.md    接口契约
  data-export.md   CSV 导出列定义
  benchmark-report.md  性能基准报告
  balance-report.md 平衡报告
  balance-report-improved.md  改进版分布图与策略胜率报告
  balance-report-attributes.md / .json  属性平衡报告
  roster-import-report.md  名单导入校验报告
```

## 配置说明

修改配置后建议先运行 `npm test` 与 `npm run balance` 验证。

- **cities.json**：16 城的市场体量、球迷热情、主场威压、差旅成本、气候、文化与德比标签。第 1–3 阶段未改动原始数值，是主客场与经济的来源。
- **homeCourt.json**：调整 `crowd` 权重、`travel` 疲劳/成本、`devil` 触发与冷却、`caps.maxModifierRate`（总修正上限 8%–12%）和 `caps.devilExtraCap`。若平衡脚本判定魔鬼主场过强，会按比例下调 `devil.bonus` 与 `caps.devilExtraCap`。
- **events.json**：每个事件需包含 `eventId / title / category / phase / trigger / effects / cooldown / options`；每个选项至少影响两个维度。权重 `trigger.weight` 控制随机出现概率，`cooldown` 控制冷却轮次。
- **economy.json**：门票价格系数、上座率权重、赞助权重、薪资调节费费率、差旅成本与 `playoffDividend.byRound`。
- **evaluation.json**：三项总权重、战绩分子项、运营/城市分项、`attributeMetrics`（薪资结构扣分、本土贡献与城市成长加分阈值）、`gradeThresholds`、`gradeComments`。调整权重即可改变 S/A/B/C/D 分布。
- **playerAttributes.json**：核心七维属性键、`attributeSchema.sub` 子属性、角色模板、`salaryBase / salaryWeights`、`foreignPremium`、`cityMarket`、`contract`、`chemistry`、`usage`；`positionFit` 控制位置槽位、适配系数与中锋稀缺惩罚，`bodyMapping` 控制身高体重映射及异常阈值，`rosterImport` 控制名单人数区间。
- **playerProgress.json**：`fatigue / injury / development / sentiment` 系数；`development.growthScale / benchGrowthFactor / declineStaWeight` 控制赛季内成长与老将衰退。
- **league.json**：轮次、季后赛名额、三局两胜胜场、主客场顺序、首轮对阵、平局 tie-break；`simulation.starterSelection.attributeWeights` 已改用七维短名。
- **balance.json**：赛季数、魔鬼主场阈值与下调系数、`foreignTitleThreshold`（外援夺冠率失衡阈值）、`foreignDominantShare`（外援主导球权线）、`growthEventThreshold`（成长事件属性增量阈值）。
- **matchPace.json**：四节效率权重 0.95/1.0/1.05/1.0 与波动 0.8/1.0/1.1/1.3；`comeback`（末节落后 10 分内反扑加成、20 分以上衰减，`exp`/`clutch` 决定概率）、`garbageTime`（分差 ≥20 且剩余 ≤6 分钟触发，主力出场下降、替补增加、年轻成长与主力疲劳系数）、`clutch`（最后 3 分钟分差 ≤5 时 1–2 次判定，单次 ≤±3%、累计 ≤±5%，叙事模板）、`fouls`（内线犯规累积、def 减免、5 次阈值、罚球与出场惩罚）。
- **briefingTemplates.json**：赛后 3–5 句简报模板，覆盖四节比分、魔鬼主场、关键回合、垃圾时间、疲劳伤病与 MVP。
- **evaluationComments.json**：三项评分的高/中/低评语模板，变量含 `foreignSalaryRatio`、`luxuryTaxCount`、`localShare`、`devilActivations` 等具体原因。
- **facilities.json**：训练/医疗/主场氛围设施各 0–3 级，成本与疲劳、成长、伤病、恢复、上座率、魔鬼主场门槛系数；每 5 轮可升一次。
- **fanOperations.json**：主场活动、球迷开放日、社区公益的成本、冷却 3 轮与连续使用效果减半系数。
- **mediaRelations.json**：低调/强硬/幽默三选项，对己方士气、对手士气与球迷情绪各有一正一负。
- **contracts.json**：第 8 轮续约窗口、要价公式权重、压价失败概率、角色承诺 25 分钟门槛与买断舆论惩罚。
- **narrativeChains.json**：6 条事件链（延迟 3–5 轮）、4 座城市叙事线（每城 3 环）、3 条球员个人故事。
- **difficulty.json / ai.json / situations.json / seasonGoals.json / eventTemplates.json**：难度倍率、AI 策略与德比/针对系数、处境标签、赛季目标奖励、事件模板。启动与 `npm run validate` 会对全部配置做字段/范围/引用校验；`teams.json` 的 `aiStrategy / situationTag / seasonGoals` 必须与这些配置一致。
- **tutorial.json / glossary.json / recommendation.json / visualization.json**：教学步骤与文案、词典条目、推荐标签与新手资格阈值、图表配色和阈值。`teams.json` 的 `recommendedFor / recommendationReason` 与新手资格由校验器交叉检查。
- **commentary.json / audio.json / relationships.json / achievements.json / shareCard.json**：逐节解说、音效占位、关系网与更衣室事件、成就纪录、分享卡片。16 城新增 `cultureEasterEggs` 叙事字段，数值未改动。

## 100 赛季平衡结果摘要

完整属性体系下的最近一次 100 赛季模拟结果（详见 `docs/balance-report.md`）：

- 夺冠队外援使用率：均值 0.24，P25 0.18，中位数 0.20，P75 0.32。
- 薪资超限球队比例：0.00%。
- 魔鬼主场样本 1431 场，主队胜率 90.29%（阈值 75%；历史调整已执行，本次未重复下调。首次已将 `devil.bonus` 从 3.5 下调至 2.98，`caps.devilExtraCap` 从 5 下调至 4.25）。
- 本土出场占比与综合评级相关性：0.13。
- 评级分布：S 4 / A 187 / B 282 / C 300 / D 827。
- 平均调节费（每队每赛季）：0.00。

属性维度统计（详见 `docs/balance-report-attributes.md` 与 `.json`）：

- 角色均值：本土核心 off 82.00 / plm 72.92；外援外线 off 86.46；外援内线 reb 86.50；年轻潜力 pot 85.40；老将 exp 87.98。
- 外援场均得分+篮板 4.32，薪资占比 36.04%，单位薪资贡献 0.12。
- 本土 pot 与成长事件触发率相关性 0.00（当前样本下触发率无显著方差）；城市联结分与本土出场占比相关性 0.36；运营健康分与薪资超限比例相关性 0.00（本样本无薪资超限）。
- 外援主导球队夺冠率 0.00%，未超过 70% 失衡阈值，无需调参。

下调记录已写入 `docs/balance-report.md`，并通过 `balance.json` 的 `adjustmentApplied` 标记避免重复下调。

## 球员属性系统（1/3）

球员属性已统一为七维：`off` 进攻、`def` 防守、`reb` 篮板、`plm` 组织、`sta` 体能、`exp` 经验、`pot` 潜力。角色类型改为英文枚举 `localCore / localRotation / foreignBig / foreignGuard / youngProspect / veteran`，资格为 `local / foreign`，`playerId` 采用 `p_{teamId}_{index}`。

角色区间、人数与薪资系数集中在 `src/config/playerAttributes.json`，`players.json` 只保留顶层阵容参数，两者由 `config/index.ts` 合并注入引擎。年薪按七维属性加权求和后乘以角色系数、外援溢价与城市市场修正，完整公式见 `docs/interfaces.md` 第 12 章。新增 `src/engine/salary.ts` 提供 `calculatePlayerSalary` / `computeCityMarketFactor`；`generatePlayer` 支持按种子或注入 `RNG` 生成，并可指定年龄与属性覆盖值。模拟引擎、统计分配、主客场与成长系统已全部改用七维短名。

## 球员属性系统（2/3）

新增子属性体系（`attributeSchema.sub`）：子属性分属 6 个父键，`pot` 不设子属性，`mental` 以 `plm + exp` 均值为父值；生成偏移来自配置并裁剪至 0–100，仅用于球探报告与 UI 摘要，不进入比赛主公式。新增 `src/engine/subAttributes.ts` 与 `src/engine/chemistry.ts`：化学反应评级接入比赛效率，更衣室风险对负面事件降权。

状态系统按体能计算疲劳累积与恢复、按疲劳/年龄/体能/经验计算伤病概率、按潜力与出场时间计算成长，老将衰退随体能提高而减缓。主场侧加入个人经验波动、体能/经验加权客场适应度、老将气候恢复惩罚与德比抗压士气项。所有系数来自 `playerAttributes.json`、`playerProgress.json` 与 `homeCourt.json`，接口与调用顺序见 `docs/interfaces.md` 第 13 章。

## 属性系统总览

- **核心七维**：`off` 进攻、`def` 防守、`reb` 篮板、`plm` 组织、`sta` 体能、`exp` 经验、`pot` 潜力，取值 0–100。
- **子属性**：22 项分属 7 个父键，偏移由 `attributeSchema.subOffsetMin/Max` 控制；只用于球探摘要与事件判定，不进入比赛主公式。
- **状态量**：`fatigue / injury / injuredGamesRemaining / morale / usageWeight / chemistryBias`，由 `playerProgress.json` 联动。
- **角色模板**：六种英文角色，各自定义人数、年龄、七维区间、薪资系数与状态区间。
- **薪资公式**：`round((salaryBase + Σ 七维×salaryWeights) × roleCoeff × (外援 ? foreignPremium : 1) × clamp(marketSize / baseline, min, max))`。
- **成长公式**：`min(maxGrowthPerGame, pot × 出场占比 × 士气系数 × 表现系数 × growthScale × 板凳系数)`；老将衰退 `base × (1 - sta/max × declineStaWeight)`。
- **评分联动**：薪资结构扣分进入运营健康；本土贡献与城市成长加分进入城市联结；结算界面展示三项属性摘要，不新增隐藏评分项。

调整区间、权重与成长系数时，分别修改 `playerAttributes.json` 的 `roleTemplates.*.attributes / salaryWeights / foreignPremium / cityMarket / chemistry` 与 `playerProgress.json` 的 `development.growthScale / benchGrowthFactor`。接口细节见 `docs/interfaces.md` 第 15 章。

## 平衡调参指南

若 `docs/balance-report-attributes.md` 判定「属性溢价失衡」（外援主导球队夺冠率超过 `balance.json.foreignTitleThreshold`，默认 70%），按以下优先级调整：

1. 先提高 `playerAttributes.json.foreignPremium`，直接抬升外援薪资与运营压力，抑制外援堆叠。
2. 再下调 `roleTemplates.foreignBig/foreignGuard.attributes.off` 上限，压缩外援硬解空间。
3. 最后提高 `roleTemplates.youngProspect.attributes.pot` 区间与 `playerProgress.development.growthScale`，增强本土长期成长。

影响范围：`foreignPremium` 同时影响 `salaryUsed`、运营健康分与调节费；`off` 上限影响比赛进攻效率与球探摘要；`pot / growthScale` 影响赛季内成长与城市联结成长加分。调整后需重跑 `npm test` 与 `npm run balance`。

## 2026 名单数据层

- **数据来源**：`src/config/roster_2026.json` 依据本地 Word 文档《2026徽BA各参赛队调整后球员名单.docx》导入，保存 16 队共 315 人的展示层名单（教练组、号码、身高、体重、位置、外援注册状态、名单状态与调整记录）。真实姓名只在此文件与 UI 展示层出现；引擎只读 `playerId` 与抽象属性。
- **playerId**：`p_{teamId}_{序号}`，不含姓名；名单版本记录在 `rosterInfo.rosterVersion`，淮北队沿用 `initial-public-roster`。
- **匿名化**：`anonymizeRoster` 默认开启，展示名格式为「安庆后卫#11」；赛季页按钮可切换，仅影响展示层。
- **外援注册口径**：`foreignQuota` 仍为 2，校验改为「注册数 ≤ 上限」，不强制用满；六安 0 外援、池州 1 外援。`foreignRegisteredCount / foreignUsageRate` 写入 `Team`；低外援球队通过本土出场占比获得城市联结与赞助加成，硬解能力相应受限。
- **名单状态**：只有 `active / adjustedIn / added` 可出场；`adjustedOut / pendingConfirm` 赛前不可出场。替换球员标记 `adjustedIn`，文档注明增补的球员标记 `added`。
- **位置与身体**：`position` 限 `guard / forward / center`；首发至少 1 后卫、1 前锋、1 中锋，否则按 `positionFit` 给出小个/大个阵容效率修正；非本位按适配系数打折，中锋稀缺按配置扣篮板/护框。身高体重经 `bodyMapping` 轻量映射，异常体重只展示不进入公式。
- **导入校验**：`npm run import:roster` 输出 `docs/roster-import-report.md`，覆盖同号、体重异常、姓名规范化、跨队同名、外援超限、位置枚举、调整一致性与人数区间，不阻断导入。当前报告 16 条警告：安庆 #10 与池州 #13 队内同号，六安 14 人体重超出 60–160kg 区间（原始值保留，仅展示）。

## 比赛体感与反馈可读性（改进 1/3）

- **四节节奏**：`matchPace.json.quarters` 分别给效率 0.95 / 1.0 / 1.05 / 1.0、波动 0.8 / 1.0 / 1.1 / 1.3；末节落后 10 分以内由 `exp + clutch` 决定反扑概率，20 分以上概率衰减；结果页四节比分表展示每节权重与波动。
- **垃圾时间**：分差 ≥20 且剩余 ≤6 分钟触发，统计分配降低主力出场、提高替补出场；结算时主力疲劳额外降低、潜力球员成长乘 `youngGrowthFactor`；战报标注进入垃圾时间并列出受影响替补。
- **关键回合**：最后 3 分钟分差 ≤5 时按 `rng.ts` 同种子生成 1–2 次判定，输入经验、clutch、疲劳、主场声浪、魔鬼主场与士气，单次修正 ≤±3%、累计 ≤±5%，以叙事文案展示。
- **轻量犯规罚球**：内线防守对抗按位置权重与 `def` 减免累积犯规（阈值 5），达标后减少出场时间；赛后统计输出犯规与罚球数。
- **反馈升级**：赛后简报 3–5 句；赛季结算页纵向时间线标记名单调整、魔鬼主场、伤病潮、事件选择、季后赛与垃圾时间；球探报告分区展示近三场趋势、关键球员体力/士气/伤病与主客场差异；三项评分卡片下方显示具体原因评语。

## 运营深度与叙事张力（改进 2/3）

- **B1 决策归因**：财务面板新增"本轮变化归因"，门票/赞助/差旅/调节费/净现金流拆解复用 `computeEconomyFactors`，悬停显示上座率、球迷情绪、本土占比、背靠背等因子。
- **B2 球场设施**：新增"设施"页，三类设施各 0–3 级，升级消耗预算且 5 轮冷却；训练设施接入疲劳与成长，医疗设施接入伤病与恢复，氛围设施接入上座率与魔鬼主场门槛。
- **B3 球迷运营**：新增"球迷运营"页，主场活动/球迷开放日/社区公益三选一，冷却 3 轮、连续使用效果减半，结果写入事件日志。
- **B4 媒体关系**：赛前发布会低调/强硬/幽默三选一，通过士气与球迷情绪间接影响，不直接修改比赛效率；每个选项均有一正一负。
- **C1 续约谈判**：第 8 轮后核心球员开启续约窗口，按潜力/表现/士气/城市联结算要价；接受/压价（可能谈崩）/推迟三种选择。
- **C2 角色承诺**：本土核心可要求场均 ≥25 分钟，违约扣士气并生成更衣室事件（见 `contracts.json.commitment`）。
- **C3 买断裁撤**：阵容"续约"页对外援显示买断成本，释放薪资空间但支付预算并降低球迷情绪。
- **D1–D3 叙事**：事件链 `sponsor_promise / veteran_mentor / youth_promise / foreign_trade / community_promise / facility_promise`（3–5 轮后第二环）；城市叙事线淮北"魔鬼主场保卫战"、六安"全本土信仰"、合肥"省会期望压力"、芜湖"江城远征记忆"（各 3 环，对应城市主场优先）；个人故事"家庭原因缺阵 / 被挖角 / 状态低谷"（3 条）。

## AI 竞争、难度与工程管线（改进 3/3）

- **E1 策略分化**：每队 `aiStrategy` 为激进/稳健/本土/均衡之一。激进型出价上限高、愿付调节费；稳健型保留更多薪资空间并偏好年轻人；本土型极少追外援；均衡型按战绩和财务动态调整。赛前报告展示对手策略。
- **E2 外援市场**：第 8 轮自动开启，也可在「外援市场」页手动开启。AI 与玩家对同一批抽象目标报价，出价高者得，`affordable` 同时受薪资空间与外援名额约束；结算后生成球员并扣减预算。
- **E3 针对玩家**：玩家 3 连胜后，下一场对手赛前报告出现「针对性调整」标记，并按攻防克制表切换战术；玩家外援受伤时按配置概率追加轻量对抗强度（通过额外伤病风险体现，不新增隐藏评分项）。
- **E4 德比加成**：读取 `cities.json.rivalryTags`，德比战 AI 获得士气、对抗与效率修正，效率修正受主场总修正上限约束。
- **G1 难度**：选队页选择简单/普通/困难，影响薪资软上限、外援溢价、AI 强度、负面事件权重与初始预算；所有倍率来自 `difficulty.json`。
- **G2 处境标签**：合肥「高期望高预算」、淮北「小市场高威压」、六安「全本土低容错」、池州「单外援精打细算」等 8 类处境影响初始球迷情绪、城市联结、事件权重与目标提示，并在选队页展示。
- **G3 赛季目标**：每队 2–3 个目标（进季后赛、本土占比≥60%、不触发调节费、魔鬼主场激活≥3 次等）。完成解锁预算与评级加成，结算页展示完成情况。
- **G4 随机种子**：选队页可输入或随机生成种子；同一种子下球员属性、事件顺序（种子派生洗牌）与主客场分布（小幅翻转）可复现。
- **H1 配置热校验**：`src/config/validator.ts` 检查字段完整性、数值范围和跨文件引用（如 `cityNarrative`、处境/目标/模板引用）；启动自动调用，`npm run validate` 可单独运行。
- **H2 事件模板**：12 个事件由 `eventTemplates.json` + `events.json.params` 生成，生成结果与手写事件同构；参数不足时回退原事件定义。
- **H3 改进版平衡报告**：`npm run balance` 额外输出 `docs/balance-report-improved.md`，含评级分布直方图、薪资超限比例、魔鬼主场胜率、本土占比×评级散点、AI 策略胜率与调参建议。
- **H4 存档与复盘**：「存档复盘」页支持 JSON 导出/导入（同步 localStorage），包含完整状态与随机种子；导入后可在关键决策时间线上逐步查看报价、针对调整与目标完成节点。

## 新手引导与信息可读性（补充 1/3）

- **教学关卡**：首次进入选队页可选择「开始教学比赛」。固定合肥 vs 芜湖、固定种子、固定德比事件，五步依次讲解阵容位置合法性、三角克制、球探报告、逐节节奏与关键回合、赛后简报与收入归因；完成后写入 `tutorialCompleted`，设置页可重玩。
- **术语词典**：12 条术语覆盖调节费、魔鬼主场、化学反应、本土联结、使用率、垃圾时间、关键回合、外援注册名额、差旅疲劳、位置适配、薪资软上限、外援溢价。首次出现的术语带下划线，点击弹出定义/影响系统/配置字段卡片；「词典」页可搜索。
- **推荐球队标签**：每队标记新手推荐 / 进阶 / 硬核并显示一句理由。新手推荐需满足预算、阵容均衡与主场无极端惩罚，阈值在 `recommendation.json` 可调。
- **赛程日历**：15 轮主客场视图标记德比、背靠背与远途客场（按 `travelCostCoeff` 三档着色），点击某轮查看对手球探摘要与预计差旅疲劳。
- **数据可视化**：阵容页与教学阵容步骤显示七维雷达图；新增「数据趋势」页展示积分榜排名趋势、门票/赞助/差旅/调节费四条财务趋势与赛程难度热力图，均为轻量 SVG，配色与阈值全部来自 `visualization.json`。

## 氛围、叙事与重玩（补充 2/3）

- **文字直播**：每节根据种子生成 4–6 条解说（开局/得分高潮/失误/犯规/魔鬼主场），末节追加 1–2 条关键回合；赛后结果页按节回放、逐条推进或跳过。
- **音效占位**：`audio.json` 定义主场进球、客队失误、关键回合、魔鬼主场声浪、终场哨 5 个占位事件；强度与 `homeCrowdIntensity`、`devilActive` 联动，赛季页开关可关闭触发，替换真实音频只需补文件。
- **关系网与更衣室**：`buildTeams` 按种子为每名球员生成 1–3 条友好/中立/紧张关系；关系通过化学反应与更衣室风险间接影响，不进入比赛主公式。新增交易要求、默契配合、老将调解 3 个更衣室事件。
- **成就与纪录墙**：18 个成就在结算时统一判定；纪录（最佳战绩、最佳评级、单场最高得分、最长连胜、最高本土占比、执教赛季数）写入 localStorage 与存档，跨赛季保留；「纪录墙」页展示解锁状态。
- **分享卡片**：结算页生成包含球队、评级、三项评分与关键数据的 SVG 卡片，可本地导出图片，无网络上传。
- **城市彩蛋**：16 城各配置 1–2 条文化彩蛋，按目标完成/德比胜利/魔鬼主场/主场连胜优先级在赛后呈现，不改变数值。

## 工程健壮性与运营工具（补充 3/3）

- **性能**：`computeTeamEfficiency` 可按阵容/战术/环境/修正建键缓存；`npm run benchmark` 实测单场无缓存约 0.092ms、共享缓存约 0.052ms（阈值 5ms），10 赛季批量模拟约 372ms，报告见 `docs/benchmark-report.md`。
- **测试与 CI**：Vitest v8 覆盖率报告写入 `coverage/`；引擎行覆盖率 91.05%、配置校验 92.11%、结算模块 100%。`npm run test:e2e` 以 jsdom 轻量跑通选队→赛季→结算→重开、存档往返、教学与分享卡片；`npm run ci` 与 GitHub Actions 自动执行全流程。
- **调参面板**：仅 `import.meta.env.DEV` 下渲染，生产构建剔除。可实时修改薪资软上限、外援溢价、魔鬼主场加成、负面事件权重与 AI 强度，支持设为基线、导出 diff、恢复基线与同种子 10 赛季 A/B 对比。
- **多存档槽与自动存档**：3 个本地存档槽，每轮结算与进轮后自动写入当前槽，存档页可切换、手动另存/读取、JSON 导入导出；旧版本存档自动迁移，高版本给出不兼容提示。
- **CSV 导出**：一键导出球员、比赛结果、财务流水、事件记录、积分榜 5 个 CSV，文件名含赛季与种子，列定义见 `docs/data-export.md`。
- **无障碍**：设置页提供高对比度、色盲友好配色与三档字号，偏好保存在本地；核心操作使用原生控件并带 `aria-label`，布局覆盖 ≥1280px 与 768–1280px 两档。

## UI 设计与实现规范

- **视觉基调**：`theme.json` 提供墨绿/藏青/深灰三套底色预设，当前使用「墨绿台账」。暖白文字、金黄高亮、绿/红/灰语义色全游戏统一；城市主色按地区文化推定写入 `cities.json.themeColor`，仅用于卡片与主场标签的小面积点缀。
- **全局架构**：赛季界面常驻顶部状态栏（球队/轮次/排名、预算/薪资空间/球迷情绪/城市联结四项迷你进度与趋势、待处理角标）和左侧导航；宽屏展开文字、窄屏折叠为图标。事件卡改为居中浮层，支持「稍后处理」并保留待办角标。
- **核心界面**：选队页为左列表右详情（城市画像雷达、强度/预算/薪资、目标预览、推荐理由）；阵容页加入半场首发点位、外援槽、三色属性条与雷达详情；赛前页加入三选一战术卡与发布会正负影响；结果页加入四节堆叠柱、关键回合与折叠文字直播；财务页加入变化归因因子列表；结算页加入三项评分卡、目标、时间线与成就。
- **图表与本土表达**：雷达/三色条/折线/热力图统一读取 `visualization.json` 与 `theme.json`；德比与魔鬼主场使用克制暖色标签，城市文化文案全部来自 `cultureTags / cultureEasterEggs`。
- **可访问性**：所有核心操作为原生按钮/表单，可用 Tab/Enter；高对比度、色盲友好、三档字号与动效开关生效并本地保存；768–1280px 两栏折叠，移动端提示仅保证查看与事件处理。

## 部署与分享

本项目是纯静态站点：无后端、无登录、不上传任何数据。存档、无障碍偏好与纪录均保存在浏览器 `localStorage`。应用使用 `HashRouter`，静态托管刷新不会 404；`vite.config.ts` 的 `base` 默认为 `/`，如需子路径部署可设置环境变量 `VITE_BASE=/subpath/` 或 `VITE_BASE=./`。

构建与自检：

```bash
npm install
npm run build          # tsc --noEmit && vite build，产物在 dist/
npm run deploy:check   # 重新构建并检查 dist/index.html 与本地资源路径
npm run preview        # 本地预览构建产物
```

### 1. Netlify Drop（最快分享）

1. 运行 `npm run build`。
2. 打开 https://app.netlify.com/drop，把整个 `dist` 文件夹拖到页面。
3. 部署完成后得到链接，可在 Netlify 站点设置中绑定自定义域名。

仓库中的 `netlify.toml` 已配置 `command = "npm run build"`、`publish = "dist"` 以及 `/* → /index.html` 的 SPA fallback，直接用 GitHub 仓库导入 Netlify 也可以。

### 2. GitHub + Vercel 自动部署（固定链接）

1. 将代码 push 到 GitHub 仓库。
2. 在 Vercel 选择「Add New → Project」，导入该 GitHub 仓库；Framework 选 Vite，Build Command 为 `npm run build`，Output Directory 为 `dist`（仓库中的 `vercel.json` 已声明，通常无需手填）。
3. 部署后获得固定的 `https://<项目名>.vercel.app` 链接；此后每次 push 都会自动重新部署。
4. 若部署到子路径，在 Vercel 环境变量中添加 `VITE_BASE=/子路径/`。

### 3. Cloudflare Pages 部署

1. 在 Cloudflare Dashboard 进入 Workers & Pages → Create → Pages → Connect to Git，选择 GitHub 仓库。
2. 构建设置：Framework preset 选 `Vite`，Build command 填 `npm run build`，Build output directory 填 `dist`。
3. 如需子路径，添加环境变量 `VITE_BASE=/子路径/`。
4. 部署完成后获得固定的 `https://<项目名>.pages.dev` 链接，可绑定自定义域名。Cloudflare Pages 自带 SPA fallback，仓库中的 `netlify.toml` / `vercel.json` 不会影响 Pages。

### 分享存档

设置页与存档页都有「导出存档 / 导入存档」按钮。导出会生成 JSON 文本并写入 `localStorage`；把文本发给朋友，对方粘贴到导入框即可继续同一进度。存档不包含账号信息，也不会上传到任何服务器。

## 已知限制

- 仅支持单赛季，不支持多赛季存档、青训或球馆升级；存档仅覆盖当前赛季中途状态。
- 引擎中的球员为抽象实体，不含真实姓名或真实合同规则；真实姓名、号码、位置与身体数据仅在展示层名单中使用。
- 子属性不进入比赛主公式，仅用于球探报告、事件条件与 UI 摘要。
- 成长只在单赛季内验证，不跨赛季累积；多赛季成长需扩展 `FinalResult` 持久化。
- `pot` 为隐藏潜力，UI 只展示子属性摘要与成长提示，不直接展示数值。
- 中期外援市场只实现「争夺同一目标 + 薪资空间约束」的简化竞价，未实现球队间球员互换或完整转会流程。
- 体重异常与同号只标记并交由赛前技术会议确认，不自动修正名单数据。
- 平局在日常赛显示为平局；季后赛三场后未分胜负时按高种子晋级。
- 教学比赛为固定数据演示，不写入正式赛季战绩；逐节暂停展示的是同种子模拟结果的回放切片，不是实时交互模拟。
- 趋势图只覆盖常规赛轮次，季后赛排名与分红不写入 `rankingHistory / financeHistory`。
- 音效仅做事件流占位，没有真实音频文件；成就与纪录按单队累计，尚未按多队分别建档案。
- 批量模拟采用分片让出主线程，而非独立 Web Worker；调参面板不会进入生产构建。存档与无障碍偏好仅存在浏览器本地，无云同步。
- 事件选项由玩家选择；平衡脚本默认选择第一项。

## 后续扩展接口

- **多赛季成长**：`FinalResult` / `TeamSeasonStats` 作为赛季快照，`applyPostMatchProgress` 的成长结果可跨赛季累积。
- **青训系统**：`PlayerConfig.roleTemplates` 与 `playerProgress.development` 扩展培养路径，`youngProspect` 模板作为入口。
- **交易市场属性评估**：`calculatePlayerSalary` / `getSubSummary` / `Contract` 可组合为交易估值接口。
- **球探报告精度升级**：`getSubSummary` 可接入更多标签与 `attributeSchema.sub` 扩展键。
- **球馆升级**：`City.homeCourtPower`、`economy.ticket` 与 `homeCourt.crowd` 可作为升级输入。
- **多队竞价扩展**：`ForeignMarket.bids` 与 `resolveMarket` 已抽出胜负判定，可扩展为多轮竞价或球队间交易。
- **事件模板扩展**：`EventTemplateOption.effectPrefix + effects` 可继续映射新维度，无需修改 `events.ts` 接口。
- **多赛季复盘**：`SaveFile.state` 与 `ReplayEntry` 可扩展为跨赛季时间线。
- **教学扩展**：`tutorial.json.steps` 可追加步骤，`TutorialSession` 已把阵容/战术/事件/比赛/财务拆成独立数据，便于接入新讲解页。
- **图表扩展**：`Charts.tsx` 的 `TrendChart` 接受任意 series，可继续接入外援使用率、化学反应等趋势。
- **音频替换**：`AudioCueEvent` 已带 cueId/intensity，接入 `<audio>` 或 WebAudio 即可替换占位。
- **成就扩展**：`achievements.json.definitions[].conditions` 可追加 metric，`buildAchievementMetrics` 负责计算；纪录墙结构支持多赛季。
- **批量模拟扩展**：`simulateBatchSeasons` 已抽出进度回调与分片大小，可替换为 Web Worker 或远程任务；`compareTuning` 的 A/B 参数组可由配置继续增加。
- **存档扩展**：`migrateSave` 可按 `version` 继续追加升级步骤，`SaveFile.state` 已含完整状态与种子。
- **换肤接口**：`theme.json.presets` 可追加预设，切换 `preset` 并由 `applyTheme` 重新注入 CSS 变量；城市只需更换 `themeColor` 即可换主色。

接口细节见 `docs/interfaces.md`。
