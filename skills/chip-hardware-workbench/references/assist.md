# 原理图助手与电源设计

在主项目的 `profile.labFiles.assistLab` 指定同级 JSON，或直接填写 `profile.assistLab`。先整理 `peripheralLab.topics` 与资料库来源。若需支路余量表和时隙示意图，再录入 `powerLab`。

## 数据

- `sections` 每项具有稳定的 `id`、`topic`、`rails`、`checks`，可选 `matchKeys`。`topic` 与现有外设专题标题相同。默认按同名功能块或同控制器的绑定关联当前框图。共用控制线时，宜通过 `matchKeys` 只匹配独有的接口实例。填空数组后仅按名称关联。
- `rails` 仅列已在电源树中明确的相关支路 ID，允许为空。点支路按钮核对实际电压、直供峰值和负载。若引用同一参考拓扑的不同方案，先在 `powerLab.note` 说明当前采用哪一套条件。
- 每条 `checks` 包含全局唯一的 `id`、短标题 `title`、具体复核步骤 `detail` 和 `refs`。优先核对电源、配置脚、选组、偏置、接口匹配、保护及异常启动路径。条件项说明何时适用。只有人工勾选才计入进度。
- `measures` 可省略。每项在上述检查字段外增加 `unit`、比较方式 `op` 和数值阈值 `threshold`。比较方式分别为 `gt`、`gte`、`lt`、`lte`，对应严格大于、大于等于、严格小于、小于等于。测量值为非负数。写清测点、参考边沿和适用场景。典型值不作为判退阈值。
- 每个 `refs` 使用已登记的来源 ID 数组。PDF 用 `来源ID/物理页号`。非 PDF 只写来源 ID，必要时在正文标出工作表或章节。所有 ID 以字母开头，仅使用字母、数字、连字符与下划线。

## 集成与测试

- `renderAssistLab(root,query)` 支持专题 ID、标题、控制器名或搜索词。`@power` 对应负载表，`@timing` 对应上电参考时隙和实测判据。时隙图以 `powerLab.up[].code` 对照 `rails[].slot`，不按图形比例推算电压或延时。
- 负载表直接读取 `powerSnapshot().estimate`。缺峰值、容量或效率时只展示已计入部分。上游和子支路不能重复加总。测试空预算、超限、等于阈值及无效输入。
- `assistReview()` 只统计与当前框图关联的专题。`assistSnapshot()` 和 `assistRestore(raw)` 用于完整设计及版本往返，状态含 `version: 1`、`checks`、`notes`、`measures`。仅保留已知 ID，并在保存后派发 `assist-change` 事件。不要跨板复用人工记录。复核条件变化时给该项新 ID。
