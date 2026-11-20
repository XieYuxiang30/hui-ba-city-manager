# 数据导出列定义

赛季页「存档复盘 → 数据导出」会一次性导出 5 个 CSV 文件。文件名格式：

```text
{seasonLabel}-{seed}-{dataset.fileName}.csv
```

例如 `徽BA·城市经理-S1-球员数据.csv`。文件带 UTF-8 BOM，可直接在 Excel 打开。列定义来自 `src/config/csvExport.json`，与游戏内状态一一对应。

## 1. 球员数据

| 列 | 字段 | 说明 |
| --- | --- | --- |
| 球队ID | teamId | 所属球队 |
| 球员编号 | playerId | 抽象球员 ID（无真实姓名） |
| 角色 | roleType | 本土核心 / 年轻潜力 / 老将 / 外援等 |
| 注册类型 | eligibility | 本土 / 外援 |
| 进攻/防守/篮板/运动能力/抢断/盖帽/球商 | off/def/reb/ath/stl/blk/iq | 七维属性 |
| 士气 | morale | 当前士气 |
| 疲劳 | fatigue | 当前疲劳 |
| 伤病 | injury | 伤病程度 |
| 使用率权重 | usageWeight | 球探报告中的使用率权重 |

## 2. 比赛结果

| 列 | 字段 | 说明 |
| --- | --- | --- |
| 比赛ID | matchId | 由种子与轮次派生 |
| 轮次 | round | 常规赛/季后赛轮次 |
| 主队ID / 客队ID | homeTeamId / awayTeamId | 球队 ID |
| 主队得分 / 客队得分 | homeScore / awayScore | 四节合计 |
| 胜队ID | winnerTeamId | 平局为空 |

## 3. 财务流水

| 列 | 字段 | 说明 |
| --- | --- | --- |
| 球队ID | teamId | 当前选中球队 |
| 轮次 | round | 趋势记录轮次 |
| 预算 | budget | 当前球队预算 |
| 薪资占用 | salaryUsed | 当前薪资 |
| 门票收入 | gateRevenue | 该轮门票 |
| 赞助收入 | sponsorIncome | 该轮赞助 |
| 差旅支出 | travelCost | 该轮差旅 |
| 调节费 | luxuryTax | 该轮调节费 |
| 净现金流 | netCashFlow | 门票+赞助-差旅-调节费 |

## 4. 事件记录

| 列 | 字段 | 说明 |
| --- | --- | --- |
| 轮次 | round | 复盘节点轮次 |
| 事件ID | eventId | 复盘节点类型（如 marketBid / goal） |
| 标题 | title | 节点标题 |
| 选项ID | optionId | 预留字段，导入事件时为选项 |
| 摘要 | summary | 节点详情 |

## 5. 积分榜

| 列 | 字段 | 说明 |
| --- | --- | --- |
| 球队ID | teamId | 球队 ID |
| 排名 | rank | 当前排名 |
| 胜场 / 负场 / 已赛场次 | wins / losses / gamesPlayed | 战绩 |
| 净胜分 | pointDiff | 总得分-总失分 |
| 主场战绩 / 客场战绩 | homeRecord / awayRecord | 序列化对象（JSON 字符串） |
