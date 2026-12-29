# 华能 ERP V3.5 机加工考核试运行版

本分支在华能 V3.5 上增加报工、审核、复核、质检核对和月度试算。审核任务由管理员分配，保留原有 14 种职务。试运行期间不计算发放金额。

## 使用与验收

- [图文操作手册](docs/华能节能科技/华能ERP使用手册（机加工考核试运行版）.docx) 包含报工、退回重提、质检和出勤登记的示例。
- [试运行说明与验收算例](docs/华能节能科技/机加工考核试运行说明.md) 说明已实施的规则、待确认事项和测试方法。

## Windows x64 部署

在现有华能 Windows 部署上使用 Docker Desktop 的 Linux 容器模式。先备份 MongoDB、附件和原配置，再按[部署说明](windows/huaneng/部署说明.txt)操作。请沿用原部署的项目名和账号。

[Windows 部署目录](windows/huaneng/)保存了与交付包一致的导入脚本、Compose 文件和校验清单。镜像压缩包单独交付，克隆代码不会下载镜像。解压交付包后在同一目录运行 `Import-Images.cmd`，导入本身不会切换正在运行的服务。

## 通过源码构建

在 `ezerp` 目录以 `env.example` 为模板创建本地 `.env`，填入独立的 `SESSION_SECRET`，核对 `MONGODB_URI` 和访问地址。已有部署请保留原配置。端口可用时执行 `docker compose up -d --build`。首次验证请使用独立测试库，避免与正在运行的同名容器冲突。

前端在 `ezerp/EZ-ERP-FRONTEND` 执行 `npm ci` 和 `npm run build`。后端在 `ezerp/EZ-ERP-BACKEND` 执行 `npm ci` 和 `node --test test/machining*.test.js`。接口测试需要将 `MACHINING_TEST_URI` 指向独立的本机 MongoDB 测试端口，未设置时会跳过该项。
