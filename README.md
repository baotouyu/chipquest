# ChipQuest · 芯片设计工坊

离线查询芯片资料、规划引脚和电路、保存板级方案。仓库同时维护前端模板、芯片数据和 [chip-hardware-workbench Skill](skills/chip-hardware-workbench/SKILL.md)。

## 第一次使用

将仓库克隆到本机，双击根目录的 `index.html`。不需要服务器、Node.js 或网络连接。

```powershell
gh repo clone baotouyu/chipquest
Set-Location chipquest
```

1. 点击顶部厂商标志，按平台选择芯片。首个完整数据包是 Rockchip RK3568。RK3576、RV1126B、RK3588 先提供草图入口。Allwinner 和 ArtInChip 可以添加型号。
2. 在「板级方案」选择 Pineapple Brew，或用「新建方案」从空白主控开始。拖动功能块，选用外设和复用组，在「设计室」检查冲突、供电与布线条件。
3. 通过「项目版本」保存阶段记录。迁移到另一台电脑、换浏览器或移动网页前，在「方案管理」中逐板执行「备份整板」。到新位置后选择相同芯片并导入备份。

浏览器本地存储记录实际方案、版本与检查结果。Git 同步工具和内置数据。导入的原始网表只存留在当前页面，整板备份不包含网表与手册。硬件检查需要结合所选器件、原理图和 PCB 实测复核。

## 维护代码

使用 Node.js 20 或更新版本，无第三方运行依赖。以下命令在仓库根目录执行。

| 命令 | 输出或用途 |
| --- | --- |
| `npm run build` | 更新受 Git 管理的 `index.html`，资料库只显示索引、文件名与出处页码 |
| `npm test` | 检查独立构建、资料库边界、平台配置及网页是否与源码一致 |
| `npm run local` | 生成 `ChipQuest.local.html`，严格核对本机原件并启用文件跳转 |
| `npm run board` | 按本机配置重新生成原板卡项目中的网页，沿用原路径 |
| `npm run refresh` | 按顺序构建便携版、运行测试、生成本机版及原板卡网页，需要完整本机配置 |

如果 PowerShell 限制运行 npm.ps1，可以使用 `npm.cmd`。便携版只需仓库内容。日常更新先执行 `git pull --ff-only`，修改后执行构建和测试，再检查 `git status` 和 `git diff --cached --stat` 并提交。请把源码、数据变更和重新生成的 `index.html` 一并提交。

## 接回本机资料

厂商 Logo 存在 [平台标识](doc/参考文档/平台标识/README.md)。手册、工作簿、参考设计和 CAD 工程单独管理。完整链接版按芯片 JSON 的相对目录结构查找原文件。可以在仓库的 `doc/参考文档` 中放入对应原件，或复制 `chipquest.example.json` 为 `chipquest.local.json` 再填写本机位置。

- `library` 指向参考文档根目录。保留相对层级和原始文件名，空格、中文与不换行空格都应一致。
- `boardPage` 可选，仅用于 `npm run board`，指向已有的板级工作台 HTML。该命令会覆盖这个生成品。
- 相对路径以仓库根目录为基准。不要提交本机配置、带本机路径的网页、真实网表或浏览器数据。

## 目录与 Skill

| 路径 | 内容 |
| --- | --- |
| [skills/chip-hardware-workbench](skills/chip-hardware-workbench/) | 通用技能、生成器、专题校验、像素风格和交互脚本 |
| [doc/方案初稿](doc/方案初稿/) | 主项目 JSON、内置 RK3568 引脚与各专题数据 |
| [scripts/build.mjs](scripts/build.mjs) | 仓库构建入口 |
| [test](test/) | Node.js 回归测试 |

新增芯片时，按[平台与芯片目录](skills/chip-hardware-workbench/references/workspace.md)和[数据约定](skills/chip-hardware-workbench/references/workbench-data.md)编制新数据包。保留原有平台、芯片、方案及存档标识。新功能优先落在 Skill 的模板和脚本中，芯片参数、试验条件及出处单独留在项目数据。

需要让 Codex 持续使用本仓库中的 Skill 时，在 Windows 上可将用户技能目录中的 `chip-hardware-workbench` 建为指向本仓库同名目录的目录联接。已有安装应先核对并备份。完成后即可通过本仓库的 Git 更新维护同一份 Skill。
