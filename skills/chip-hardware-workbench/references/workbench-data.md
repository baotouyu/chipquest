# 工作台数据约定

生成器读 UTF-8 JSON，顶层包含 `profile`、`pins` 和 `matrix`。页面模板和生成脚本在技能目录内，项目维护数据和生成的 HTML。主芯片数据在 `workbench-profile`、`pin-data` 和 `ball-data` 中，其他已就绪芯片的数据位于 `chip-packets`。嵌入数据不含构建时的子文件名和浏览器里的方案存档。多型号共用入口时参照[多芯片目录约定](workspace.md)。

## 项目标识与出处

- `profile.chip`、`board` 和 `slug` 分别表示芯片型号、板卡名和导出文件名的前缀。`storageKey` 可选，用来保留已有规划。不同板卡使用不同键。
- `profile.package` 包含 `title`、`spec`、`orientation`。说明原厂视图、方向锚点和确切封装。资料没有定义视角时，写清按原表显示。
- `profile.sources` 逐份记录 `id`、`title`、`href` 和可选的 `note`。标题中注明版本，`href` 可用相对本地路径或 HTTPS 链接。原厂手册、参考板设计与本板文档分别列出。
- 项目指定实体资料库时，设置 `profile.libraryRoot`，例如 `"../参考文档/"`。根目录及所有专题的 `href` 均相对主 JSON，例为 `"../参考文档/芯片手册.pdf"`。先把新增资料归档到该目录或子目录，原网址可另记为 `origin`。生成器检查文件存在且位于该目录内，按输出位置计算网页链接，并在资料库标题栏提供目录入口。目录中的新文件可直接浏览，在 `sources` 登记并重建后才进入网页索引。
- 引证为 `{"id":"datasheet","page":42,"label":"表 6-4"}`。可用 PDF 文件页索引、章节、表号、工作表或原理图页作定位。PDF 文件页和文档页码不一致时在 label 中说明。
- `profile.pinSources` 用引证数组记录封装、引脚和复用来源。`pinNote` 说明这些来源各提供什么。`referenceLabel` 可用目标芯片的参考板名。

## 分发与本机资料库

默认构建严格检查每份本地原件。项目同时维护便携网页时，用以下参数选择输出。两个选项互斥。

- 便携构建加 `--portable`。对已配置 `libraryRoot` 的数据包只保留文档索引、文件名与页码，隐藏本地打开和复制路径入口。引用路径仍须在指定目录内。平台 Logo 仍从项目资料库加载并内嵌。
- 本机构建加 `--library <资料库根目录>`。按配置中每份文件相对资料库的子路径查找，检查原件存在且实际位置在指定目录内。品牌图仍读取项目目录下的版本。
- 优先遵循独立仓库的 README 和本机配置。将原机专用路径和完整链接版网页排除在 Git 之外，保持旧页面路径与存储标识稳定。提交前核对所有新文件，避免把手册、工程、网表、用户备份或凭据带入仓库。

## 封装与复用

`matrix.rows` 和 `matrix.columns` 按显示顺序排列。每个位置拼接为 `row + column`，如 `A1`。每条记录为 `[位置, 原始名称, 信号数组, 参考网名, 参考用途, 引脚类型]`。填充 `NP` 表示原厂声明的空位。专用引脚也登记在矩阵中。模板按矩阵呈现 BGA 等阵列封装。周边引脚封装应按原厂图适配视图。只用矩阵查询时，在方向说明明确标记为编号索引。

`pins` 每条为 `{"id":"GPIO0_D0","ball":"AC20","reference":"…","referenceNote":"…","modes":[[0,"GPIO0_D0","通用 GPIO"],[1,"UART2_RX_M0","…"]],"uses":[[1,"UART2_RX_M0","本板调试 RX"]]}`。通用模式的信号名与 GPIO ID 一致，原厂的复用值保留原样，可以是数字或字符串。相同寄存器值可能对应不同引脚功能。项目 `uses` 必须能对应 `modes` 中的复用值和信号。

模板内置按 UART、I²C、SPI 等名称识别的规则。`profile.signalOverrides` 可按精确信号名指定 `category`、`key`、`label` 和可选 `route`。分类 ID 可见模板 `categories`。只有原厂明确一组信号需共同选路时才设置共同路线。不同厂商的 AF 数值、引脚组名和控制器编号含义不同。对条件复用、混选、共享 PHY 和多电压域，额外整理限制条件供设计者核对。

`profile.preset` 可设置 `{"title":"项目草案","blocks":[{"title":"调试串口","links":[{"key":"UART2","route":"M0"}]}]}`。未选路线不填 `route`，未确定挂接外设用空 `links`。模板的冲突提示基于已选引脚和复用路线。需要检查有效共享总线、完整接口、专用 PHY、板级地址、电气域和时序的项目应单列这些核对项。

## 设计模块

`profile.modules` 可填写 `id`、`title`、`note`、`kind`、`items` 和 `refs`。模块的 `items` 为空时在概览显示待整理。已录入资料仍应保留板级待确认条件。

| 内容 | 建议 `kind` | 表达重点 |
| --- | --- | --- |
| 芯片启动 | `sequence` | 步骤按顺序给出 `label`、`value`、`refs`。明确 ROM、后级加载、启动介质、触发条件和回退路线 |
| 电源树 | `tree` | 加上 `id`、`parent`。记录输入源、转换器、输出、电压、负载、电源域和使能条件。多源或跨域关系可另列引用 |
| 上电与复位时序 | `table` | 指定 `columns`。各项使用 `cells`、`refs`，分开电源先后、阈值、最小与最大延时、参考边沿、复位释放及关机约束 |
| 外设详情 | `table` | 实例、信号、必需与可选、供电域、复用组、共享资源和参考原理图 |
| 硬件设计指南 | `table` | 使用 `id: "guidance"` 和四列 `["分类","设计项","原厂要求与建议","本板核对"]`。有内容时生成独立的设计室入口，支持全站搜索、分类筛选和原文跳转 |

### 硬件设计指南

每行 `cells` 对应上述四列，`refs` 指向支持该行结论的页码、章节或配套表格。同一类别使用相同名称，设计项标题在表内尽量唯一。第一列用于筛选，第二列用作全站搜索的跳转目标。未提供指南时保留空表或省略该模块。

先核对封面型号、文档版本、适用封装和 PDF 实际页序。专用表格和续表要检查上下文，分清不同存储器、层数及接口模式的要求。保留单位、误差、严格不等号和建议值的语气。将参考叠层、供电示例与项目实选器件及制造条件分开。手册出现分歧时并列记录来源和待验证项。

对影响引脚分配、供电、启动或接口的条目，同时在相关专题内标注出处。重新生成后检查本地链接、页码范围、分类筛选和全站搜索，并验证页面能在断网时打开。新增人工核对任务使用新 ID，保留旧任务的记录。

没有发布的数字或未选定板卡配置保留为待核对。原厂允许范围、原厂典型配置、参考板实际接法与本板当前值分别填写。

## 设计室

专题可直接放进 `profile`，也可将数据拆成主 JSON 同目录的独立文件。生成器按 `labFiles` 取数、合并各专题的 `sources`，将完整数据嵌入离线网页。文件只放对应对象，无需再包裹字段名。相同来源 ID 指向同一份文件。旧项目可继续使用 `modules`。有完整专题时，首页用交互入口替代同类空笔记。

```json
{
  "labFiles": {
    "ioLab": "chip-io.json",
    "headerLab": "board-header.json",
    "powerLab": "board-power.json",
    "peripheralLab": "chip-peripherals.json",
    "resourceLab": "chip-resources.json",
    "assistLab": "chip-assist.json",
    "pcbLab": "chip-pcb.json",
    "netlistLab": "chip-netlist.json"
  }
}
```

- `ioLab` 由 `domains`、`balls`、`refs` 组成。`balls` 以球位为键，每项填 `domain`，可附源行号 `row`。对启动采样脚或默认保留总线，可用球位的 `note` 和带定位的 `refs` 在封装详情、排针候选和复用表中给出提醒。建议保留的信号仍允许设计者主动分配。
- `domains` 以域名为键，填供电球位 `ball`、参考网 `refNet` 和字符串型标称电压数组 `allowed`，例如 `["1.8","3.3"]`。按原表合并区域映射每个 GPIO，逐项核对供电脚。仅支持一种电压时填单个值，证据不足时留空数组并写明 `note`。域备注可说明硬件配置条件。域电压和外设直连电平由设计者独立确认。
- `headerLab` 适用于 2 × 20 排针。提供 `title`、对应框图的 `blockTitle`、`referenceName`、`note`、`refs`、参考逻辑电平 `targetLevel` 和按物理编号依次排列的 `pins`。每针有 `number` 与 `reference`，电源地用 `fixed` 标识，预留位用 `reserved`，其余可填 `role`、`family` 和信号匹配词 `match`。按实际连接器确认一脚方向与奇偶排。其他形式的排针需同步调整图形和校验。
- `powerLab` 填 `title`、`note`、`powerRefs`、`rails`、`up`、`down`、`boot`。本模块的 `refs` 格式为来源 ID 或 `来源ID/PDF物理页`。每路填唯一 `id`、`parent`、`name`、`via`、`v`、`mode`、`slot`、`load`、`design`、`pins`、`refs`。根的 `parent` 为空串，模式为 `input`，降压为 `buck`，LDO 或开关近似为 `pass`。`range` 按最小值、最大值成对给出，单位 V，`limit` 为 mA，资料不足填 null。升压或多输入供电需扩展模型。时序和启动阶段按顺序提供 `id`、`title`、`code`、`what`、`test`、`fix`、`refs` 和可选的 `pins`。启动路径以 `when` 区分共享步骤（空串）、`normal` 和 `usb`。
- `peripheralLab.topics` 按板级功能块标题索引，`extra` 补充信号组。每条提供 `title`、`keys`、`capability` 和 `refs`，按资料填写 `plan`、`circuit`、`power`、`pcb`、`software`。`directions[球位][信号]` 记录功能级方向，`directionRef` 指向依据。参考板的方向不能替代芯片对每个复用功能规定的方向。
- `profile.reviewItems` 定义人工检查项，每项含稳定的 `id`、`title`、`detail`、`refs`。自动任务根据板级规划和专题数据计算。首页进度表示已完成的检查比例，不能替代原理图审查、仿真和实测。
- 新专题按资料启用，参见 [resourceLab](resources.md)、[assistLab](assist.md)、[pcbLab](pcb.md)、[netlistLab](netlist.md)。[项目版本](versions.md)跟踪当前项目所有已启用专题的可恢复输入。

### 规划存档

稳定保留 `profile.slug` 与 `storageKey`。普通规划 JSON 保留主控和功能块位置、锁定、排针、静态电压及人工检查。排针分配用物理针号映射到球位、CFG、信号三者组成的标识。电源预算、时序和启动记录另行保存在本机。跨设备请用“设计检查”导出完整设计 JSON，再从“板级规划”导入。已生成页面中的三个内嵌数据块可恢复初始芯片及项目资料，个人设计记录以导出文件为准。
