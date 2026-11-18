# 2026 徽BA 名单导入报告

- 队伍数：16
- 球员数：315
- 异常/警告条目：16

## 外援注册口径

- anqing：注册外援 2 / 上限 2
- bengbu：注册外援 2 / 上限 2
- bozhou：注册外援 2 / 上限 2
- chizhou：注册外援 1 / 上限 2
- chuzhou：注册外援 2 / 上限 2
- fuyang：注册外援 2 / 上限 2
- hefei：注册外援 2 / 上限 2
- huaibei：注册外援 2 / 上限 2
- huainan：注册外援 2 / 上限 2
- huangshan：注册外援 2 / 上限 2
- luan：注册外援 0 / 上限 2
- maanshan：注册外援 2 / 上限 2
- suzhou：注册外援 2 / 上限 2
- tongling：注册外援 2 / 上限 2
- wuhu：注册外援 2 / 上限 2
- xuancheng：注册外援 2 / 上限 2

## 异常与警告

### 队内同号（2）

- anqing：号码 #10 出现 2 次，以赛前技术会议确认为准
- chizhou：号码 #13 出现 2 次，以赛前技术会议确认为准

### 体重异常（14）

- luan：球员 汪涵 体重 190kg 异常，仅展示不进入公式
- luan：球员 黄皓宇 体重 190kg 异常，仅展示不进入公式
- luan：球员 陶荣朕 体重 170kg 异常，仅展示不进入公式
- luan：球员 陈世玉 体重 200kg 异常，仅展示不进入公式
- luan：球员 赵志远 体重 215kg 异常，仅展示不进入公式
- luan：球员 孙李杰 体重 220kg 异常，仅展示不进入公式
- luan：球员 肖杰 体重 166kg 异常，仅展示不进入公式
- luan：球员 张耀扬 体重 220kg 异常，仅展示不进入公式
- luan：球员 李鹭 体重 170kg 异常，仅展示不进入公式
- luan：球员 蔡智强 体重 230kg 异常，仅展示不进入公式
- luan：球员 张杰 体重 230kg 异常，仅展示不进入公式
- luan：球员 曾浩杨 体重 180kg 异常，仅展示不进入公式
- luan：球员 杨宇 体重 185kg 异常，仅展示不进入公式
- luan：球员 黄沪生 体重 164kg 异常，仅展示不进入公式

## 导入说明

- 本报告不阻断导入；标记为 duplicateNumber / weightAnomaly / pendingConfirm 的条目仅用于展示或赛前技术会议确认。
- 真实姓名只存在于 `src/config/roster_2026.json` 与展示层；引擎只使用 `playerId` 与抽象属性。
- playerId 由 teamId + 序号生成，不含姓名；名单版本记录于 `rosterInfo.rosterVersion`。
