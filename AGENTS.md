# ChipQuest 仓库维护

- 此仓库是工具和 `skills/chip-hardware-workbench` 的维护源。修改前阅读 [SKILL.md](skills/chip-hardware-workbench/SKILL.md)。共用前端、构建器和校验器放在 Skill 中，原厂参数与板级初始值留在项目 JSON。
- 平台与芯片配置位于 `doc/方案初稿/RK3568-workbench.json` 的 `profile.workspace`。保留已发布的数据身份、存储键和用户归档兼容性。
- 便携版执行 `npm run build` 和 `npm test`。有本机资料配置时执行 `npm run local` 验证链接。若配置了原板卡的 `boardPage`，更新工具后用 `npm run board` 刷新原入口。完整流程可执行 `npm run refresh`。
- 仅提交可分发网页、脚本、Skill、结构化数据和必要的品牌图。原始手册、板级 CAD、网表、本机专用配置和用户方案备份不进 Git。新增资料归入本机配置指定的资料库，未设置时沿用项目资料库。
- 生成网页由数据及模板产生，禁止手改生成品。推送前检查暂存清单。本仓库在 baotouyu/repo-index 的「工具与文档」分类下登记。
