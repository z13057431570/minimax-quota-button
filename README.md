# minimax-quota-button

> 让 DSH 聊天输入框左侧出现一个 **⚡ 额度** 按钮，点击弹出 MiniMax 各模型 **5 小时 / 本周额度** 使用情况的客户端插件。

[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![version](https://img.shields.io/badge/version-0.3.0-orange.svg)](package.json)
[![dsh](https://img.shields.io/badge/DSH-%E2%89%A5%200.x-purple.svg)](https://github.com/deepseek-ai)

---

## ✨ 特性

- 聊天输入框左侧挂一个 **⚡ 额度** 按钮（`conversation.input.left` slot）
- 点击弹出浮层（`shell.overlay` slot），每张卡片展示一个模型的：
  - **5 小时额度**：剩余百分比 + 剩余时间倒计时
  - **本周额度**：剩余百分比
- **v3 行为**：已用尽的额度（`status ≠ 1` 或剩余% ≤ 0 或剩余时间 ≤ 0）直接显示 **红色满格 100%**，卡片加红边框 + 淡红背景，"剩余 X" 文案改成 **"已用完"**
- **双形态**：作为 DSH bundle（重启生效，长期用）或 `cordis_define` 动态插件（即时生效，临时调试用）

## 📸 截图

> TODO: 待补一张实际渲染截图（按钮 + 浮层 + 已用完红卡各一张）

## 🏗️ 架构

```
┌──────────────────────────────────────────────────────────┐
│                  DSH Web 客户端（浏览器）                  │
│                                                            │
│  ┌─ conversation.input.left slot ─┐                       │
│  │  ⚡ 额度 button                  │  ← lib/client.js    │
│  └─────────────────────────────────┘                      │
│              │ 点击                                         │
│              ▼                                              │
│  ┌─ shell.overlay slot ─────────────────────┐             │
│  │ ┌─Card─┐ ┌─Card─┐ ┌─Card─┐ ┌─Card─┐    │              │
│  │ │M-1 5h│ │M-1 wk│ │M-2 5h│ │M-2 wk│    │              │
│  │ │ 75%  │ │ 40%  │ │  0%  │ │ 90%  │    │              │
│  │ └──────┘ └──────┘ └──────┘ └──────┘    │              │
│  └─────────────────────────────────────────┘              │
│              │ fetch                                        │
└──────────────┼─────────────────────────────────────────────┘
               │ GET /api/minimax/quota
               ▼
┌──────────────────────────────────────────────────────────┐
│              DSH Host（Node.js 服务）                       │
│  ┌─ lib/host.js ──────────────────────────────────────┐    │
│  │ ctx.webServer.register('/api/minimax/quota', ...)   │    │
│  └──────────┬──────────────────────────────────────────┘    │
│             │ subprocess.spawn                               │
│             ▼                                               │
│   $ mmx quota show --output json --quiet                    │
│             │                                               │
│             ▼                                               │
│   { model_remains: [{                                       │
│       model_name, remain_percentage,                        │
│       reset_time, status (1=正常),                          │
│       weekly_*                                              │
│     }, ...] }                                               │
└───────────────────────────────────────────────────────────┘
```

## 📦 前置依赖

| 依赖 | 用途 | 验证方法 |
|---|---|---|
| **DSH** ≥ 0.x（任何支持 cordis + client runtime 的版本） | 运行环境 | `dsh --version` |
| **mmx CLI** 在 PATH 上 | 拉额度数据 | `mmx quota show --output json --quiet` 能跑出 `model_remains` 数组 |

## 🚀 安装

提供三种安装方式，按场景选择。

### 方式 A — `cordis_define` 动态插件（**临时调试**）

适合开发循环：改完 `host-source.js` / `client-source.js`，直接 reload，**不需要重启 DSH**。但只在当前会话有效，关了会话就没了。

```js
cordis_define({
  plugin: { kind: 'new', idPrefix: 'mqta' },
  name: 'minimax-quota-button',
  code: {
    host:  <contents of host-source.js  without leading comment lines>,
    client: <contents of client-source.js without leading comment lines>,
  },
})
cordis_run(pluginId, packageId, mode: 'run')
```

UI 里批准一次即可。

### 方式 B — 作为 profile bundle（**推荐长期使用**）

走标准 DSH bundle 安装流程，**需要重启 DSH**：

```bash
./install.sh                       # 装进默认 profile 'demo'
PROFILE=work ./install.sh          # 装进 profile 'work'
```

或手动：

```bash
dsh plugin --profile demo add /Users/mac/Desktop/dsh工作区/minimax-quota-button
dsh --profile demo --dump-config   # 应该看到 'minimax-quota-button' 这一层
dsh --profile demo                 # 启动后聊天框里应该有 ⚡ 额度
```

`install.sh` / `dsh plugin add` 内部做了 4 件事：

1. `pnpm link` 当前目录到 `$DSH_HOME/profiles/demo/node_modules/minimax-quota-button`
2. 在 `~/.dsh/profiles/demo/package.json` 的 `dsh.profile.bundles` 里追加 `"minimax-quota-button"`
3. `cordis.yml` 的 `insert` 行让 DSH Loader 加载 `lib/host.js` 注册 HTTP endpoint
4. `dsh.client.inject` 让 client runtime 加载 `lib/client.js` 渲染 UI

**卸载**：

```bash
dsh plugin --profile demo remove minimax-quota-button
```

### 方式 C — 发布成 npm / GitHub tarball（**给其他人用**）

`package.json` 已经声明好 `dsh.client` + `dsh.bundle`，三种发布渠道：

```bash
# 推 npm
npm publish

# 打 tarball（自托管）
pnpm pack    # 生成 minimax-quota-button-0.3.0.tgz
# 用户侧：dsh plugin --profile demo add ./minimax-quota-button-0.3.0.tgz

# 从 GitHub 装
dsh plugin --profile demo add github:z13057431570/minimax-quota-button#v0.3.0
```

## ⚙️ 配置

| 配置项 | 默认值 | 怎么改 |
|---|---|---|
| HTTP endpoint 路径 | `/api/minimax/quota` | 改 `lib/host.js` 里的 `QUOTA_PATH` |
| `mmx` 子进程命令 | `mmx quota show --output json --quiet` | 改 `lib/host.js` 里的 `QUOTA_COMMAND` |
| 子进程超时 | 15000 ms | 改 `lib/host.js` 里的 `QUOTA_TIMEOUT_MS` |
| 弹层自动刷新间隔 | 手动刷新（点按钮） | TODO：待加 |

## 🔨 开发

### 文件结构

```
minimax-quota-button/
├── package.json             # manifest（dsh.client + dsh.bundle 双声明）
├── cordis.yml               # Loader patch，声明 host 入口
├── lib/
│   ├── host.js              # DSH Loader entry：注册 /api/minimax/quota
│   └── client.js            # DSH client module：渲染按钮 + 浮层
├── host-source.js           # 动态 cordis_define 用的 code.host 函数体
├── client-source.js         # 动态 cordis_define 用的 code.client 函数体
├── install.sh               # 方式 B 的快捷安装脚本
├── README.md
├── .gitignore
└── bin/                     # （空，预留 CLI 工具位）
```

### 修改后怎么生效

| 改了哪个文件 | 怎么让改动生效 |
|---|---|
| `lib/host.js`（host 端） | 重启 DSH（或重新跑 `cordis_define`） |
| `lib/client.js`（client 端） | **HMR 自动 reload**（`dsh web` 有 HMR） |
| `cordis.yml` | 重启 DSH |
| `package.json`（manifest） | 重启 DSH |
| `host-source.js` / `client-source.js`（动态源） | 重新跑 `cordis_define` |

### 本地调试循环

```bash
# 1. 起一个 demo profile
dsh --profile demo

# 2. 改 lib/client.js（自动 HMR）或 lib/host.js（重启）

# 3. 验证 endpoint
curl http://127.0.0.1:3080/api/minimax/quota | jq

# 4. 验证 UI：浏览器刷新，按钮在左下角
```

## 🐛 排错

| 现象 | 原因 | 修法 |
|---|---|---|
| 弹层显示 `mmx quota show exited with code N` | mmx 没装 / 认证失效 | 跑 `mmx quota show` 验证；确认 mmx 在 PATH |
| 浮层里没有"额度"按钮 | client 模块没加载 | 检查 `package.json` 的 `dsh.client.inject`；F12 console 看错误 |
| 整个 plugin 完全没生效 | 装好但**没重启 DSH** | Loader 形式不在 HMR 范围，必须 kill + 重启 |
| 视频额度一直 0% 已用 | v3 之前的老 bug | 升级到 v0.3.0：`status !== 1` 强制判为已用完 |
| web boot 卡在 `pending (waiting for service: ...)` | inject 字段写了 host 服务长名 | 按 §踩坑实录 修复 |
| dsh web 启动报 `Cannot find module '.../lib/host.js'` | lib/ 没生成 | 这个仓库已包含 lib/，如果丢了 `pnpm install && pnpm build` |

## 📚 踩坑实录（v3 之前开发教训，给后来者避坑）

下面这些坑是开发 v0.3.0 时的真实翻车经验，按出现顺序。

### 坑 1：`exports.inject` 不能写包名长服务

DSH 普通 client 包（`window.__ModuleLoader__.load` 形式）的 `exports.inject` 字段只能声明**真实存在于浏览器端**的短名服务（`slots` / `sessions` / `locale` / `conversation` / `workspaces` / `layout` 等）。**不能**写 host 服务长名（如 `@deepseek-ai/dsh-client-runtime`），浏览器端没人提供这个服务，会永久 pending 导致 web boot 失败。

✅ 正确写法：

```js
exports.inject = ["slots"];   // 短名服务
```

❌ 错误写法：

```js
exports.inject = ["@deepseek-ai/dsh-client-runtime"];   // host 服务，浏览器端没有
```

> 📌 **本仓库当前状态**：`package.json` 的 `dsh.client.inject` 写的是 `["@deepseek-ai/dsh-client-runtime"]`，**这是已知的错误写法**。lib/client.js 第 535 行已修复为 `["slots"]`（v3 已验证生效），但 package.json 这边还没同步。如果按方式 B 装好后 DSH web boot 卡住，按下面命令改 package.json：
>
> ```bash
> # 把 dsh.client.inject 改成 ["slots"]
> # 与 lib/client.js 第 535 行对齐
> ```

### 坑 2：`ctx.styles.insert` 不是普通 client 包能用的 API

`ctx.styles.insert` 是 **cordis 动态插件（`cordis_define`）** 专属 API，普通 client 包没有这个 API。要注入 CSS 时用原生 `<style>` 标签：

```js
const style = document.createElement('style');
style.textContent = '.quota-card { ... }';
document.head.appendChild(style);
```

### 坑 3：手写 React `jsx(type, null, children)` 在 React 18 dev 模式崩溃

手写渲染时如果用 `jsx(type, null, children)`（props 传 null），jsx-runtime 的 `hasValidKey` 会对 `null` 调 `hasOwnProperty` → `TypeError: Cannot convert undefined or null to object`。

JSX 转译产物不会产生 null props，但**手写**会。

✅ 用 `React.createElement`（null props 合法、第三参起即 children）：

```js
React.createElement('div', null, 'child 1', 'child 2')
```

### 坑 4：视频额度"剩余 100%"但实际已用完

旧版本判断逻辑只看 `remain_percentage`，导致某些状态码 `status: 0`（异常）的视频模型永远显示 0% 已用。

✅ v3 修复：任一条件命中即判为"已用完"：
- `status !== 1`（异常状态）
- 剩余百分比 ≤ 0
- 剩余时间 ≤ 0

UI 表现：红色满格 100% + 红边框 + 淡红背景 + "已用完" 文案。

### 坑 5：TS 源码插件必须 build，`dump-config` 抓不到

如果你的插件是 TypeScript 源码（`src/index.ts` + `tsconfig.json` + `scripts.build`），`lib/` 是 build 产物。直接 link 源码目录后跑 `pnpm install`，`lib/` 还不存在——`dump-config` 静态通过，但 DSH 真正启动 import 时报 `Cannot find module .../lib/...`。

本仓库**已经包含 build 产物**（`lib/host.js` + `lib/client.js`），所以不踩这个坑。如果改 `host-source.js` / `client-source.js` 逻辑后想让 `lib/` 同步，要么手动复制，要么加个 build 脚本。

## 🚢 版本 / 发布

| 版本 | 关键改动 |
|---|---|
| **0.3.0** | 已用尽额度红色满格显示；`exports.inject = ["slots"]` 修正；改用原生 `<style>`；改用 `React.createElement` |
| 0.2.x | 初版浮层 + 按钮 |
| 0.1.x | 初版（cordis_define 动态插件形态） |

发版流程：

```bash
# 1. 改 package.json 的 version
# 2. git tag v0.3.0 && git push --tags
# 3. npm publish（如推到 npm）
```

## 🤝 贡献

1. Fork
2. 改 `host-source.js` / `client-source.js`（**不要直接改 lib/**，那是产物）
3. 同步更新 `lib/host.js` / `lib/client.js`（手动 build 或加 build 脚本）
4. 跑 `cordis_define` 形态本地验证 → 跑 `install.sh` 形态装到 demo profile 验证
5. 提 PR

## 📄 License

MIT

## 🙏 致谢

- [DeepSeek](https://github.com/deepseek-ai) —— DSH（cordis / dsh-client-runtime / SlotCore 架构）
- ircf —— mmx CLI（MiniMax 平台命令）
- 主人 [@z13057431570](https://github.com/z13057431570) —— 提需求 + 翻车记录

---

> 本 README 写于 v0.3.0，反映当前 git 状态。如果发现新坑或修复方案，欢迎 PR。
