# DeepSeek 手机版（PWA）

一个装在手机桌面上的 DeepSeek 聊天 App，纯静态网页实现，不需要后端服务器。支持流式回复、思考过程展示、模型切换、**发图片提问**、Markdown/代码块、对话历史本地保存、语音输入（浏览器支持时）和朗读。

> **重要说明**：这个 App 通过 DeepSeek 开放平台的 API Key 调用 DeepSeek 模型，和你在电脑上用的 DSH 是同一系列模型，但**不是当前这个 DSH 会话**。它看不到你电脑上的文件、工作区，也不能运行命令/使用 DSH 工具；它的对话只存在于这个 App 自己的浏览器存储里。
>
> 之所以不直接连当前 DSH：DSH 的 Web 界面只监听本机 `127.0.0.1`，带一次性令牌认证，官方也明确不支持 `dsh web --host 0.0.0.0`。硬绕过认证把电脑上的 agent 暴露到局域网/公网风险很大，所以这里用了公开的 API 方案。

## 一、你需要准备什么

1. 一个 DeepSeek 开放平台的 **API Key**：<https://platform.deepseek.com/api_keys>
   - 登录 → API keys → 创建 API key → 复制以 `sk-` 开头的那串。
   - 按量计费，不用买套餐。**建议先充 ¥10 试试**（具体充值档位以平台页面为准）。
2. 两种使用方式，任选其一：
   - **同一 Wi-Fi 下用**：电脑上运行附带的静态服务器，手机浏览器访问电脑的局域网地址。最快，但离开家就用不了。
   - **随时用（完整 PWA）**：把整个 `phone-chat` 文件夹上传到任意 HTTPS 静态托管（Cloudflare Pages、GitHub Pages、Vercel 等），手机访问该网址后安装到桌面。语音输入、离线壳、真正的“安装应用”都需要 HTTPS（或 localhost）。

## 二、费用大概多少

截至写作时，DeepSeek 官方 API 价格（人民币 / 每百万 tokens）：

| 模型 | 输入（缓存命中） | 输入（未命中） | 输出 |
| --- | --- | --- | --- |
| `deepseek-flash` | ¥0.02–0.04 | ¥1–2 | ¥4–8 |
| `deepseek-v4-pro` | ¥0.15–0.30 | ¥4.5–9 | ¥13.5–27 |

- 区间价格是闲时/高峰：高峰为北京时间工作日 9:00–12:00、14:00–18:00（不含法定节假日），其余时间打五折。
- 聊天费用 = 输入 tokens × 单价 + 输出 tokens × 单价（思考模式下思考内容也算输出 tokens）。
- 日常随便聊：一天通常也就是几毛钱以内；开“关闭思考”会更省。一次长对话会反复携带历史，命中的缓存部分很便宜。
- 具体以平台账单为准；新用户注册活动/赠送额度以控制台显示为准。
- 价格来源：[DeepSeek 官方价格页](https://api-docs.deepseek.com/zh-cn/quick_start/pricing)。

## 三、在电脑上启动（同一 Wi-Fi 访问）

1. 双击 `start-server.bat`（它会调用本机 Node；找不到时用 DSH 自带的 Node）。
2. 窗口里会打印：
   ```
   本机访问:   http://localhost:8000
   手机访问:   http://192.168.x.x:8000
   ```
3. 手机连同一个 Wi-Fi，浏览器打开“手机访问”那个地址。
4. 首次打开会自动弹出设置，把 API Key 填进去，点“测试连接”确认后再“保存”。

如果手机打不开：检查 Windows 防火墙有没有允许 Node.js 访问“专用网络”；确认路由器没开“AP 隔离”；也可以在电脑上用手机热点反过来连（电脑连手机热点后，用新的 IP）。端口被占用可以换：`start-server.bat 8080`。

## 四、安装到手机桌面

### 方式 A：局域网 HTTP（最快）

- **Android Chrome**：右上角菜单 → “添加到主屏幕” / “安装应用”。HTTP 下通常只能添加为快捷方式，不注册 Service Worker；界面仍可正常使用。
- **iPhone Safari**：分享按钮 → “添加到主屏幕”。`apple-mobile-web-app-capable` 已配置，通常会以独立窗口打开。
- 注意：HTTP 局域网下浏览器不认为是“安全上下文”，所以**语音输入按钮不会显示**，离线缓存和“安装”提示也不可用；聊天本身没问题。

### 方式 B：HTTPS 静态托管（推荐，随时可用）

把 `phone-chat/` 整个文件夹传上去即可，无需构建步骤。**手把手步骤（含 GitHub 注册、上传、开启 Pages）见 [GITHUB_PAGES.md](GITHUB_PAGES.md)。**

- **Cloudflare Pages**：<https://pages.cloudflare.com> → Create a project → Direct Upload → 拖入文件夹 → 得到一个 `https://xxx.pages.dev` 地址。
- **GitHub Pages**：新建仓库 → 上传这些文件 → Settings → Pages → 选分支目录。国内访问速度可能一般。
- **Vercel** 等其它静态托管同理。

HTTPS 打开后：Chrome 会提示“安装应用”，或在菜单里选“安装应用”；Safari 用“分享 → 添加到主屏幕”。安装后离线也能打开外壳（聊天仍需联网），语音输入按钮也会出现。

## 五、功能说明

- **流式回复**：逐字出现，可随时点红色方块停止。
- **思考过程**：思考模式下以可折叠的“思考过程”展示；完成后默认收起。
- **发图片**：点输入框左边的图片按钮，选相册里的照片或拍照，写好问题后一起发送。照片会自动压缩到长边 1600 像素以内；点击聊天气泡里的图片可看大图。图片识别目前只支持 `deepseek-flash`，如果当前选的是 `deepseek-v4-pro` 会自动切回 `deepseek-flash`。历史里的图片保存在手机浏览器里，空间不足时会优先清掉较早的图片。
- **模型 / 思考强度**：设置里可在 `deepseek-flash`、`deepseek-v4-pro` 之间切换，思考强度可选关闭/低/高/最高。默认 DeepSeek 官方默认思考强度“高”。
- **系统提示词**：设置里可选填，会作为 system 消息随每次请求发送。
- **Markdown**：标题、列表、粗体/斜体、引用、链接、代码块都能渲染；代码块支持一键复制。所有内容先转义后渲染，避免模型输出里的 HTML/JS 注入。
- **历史记录**：保存在手机浏览器的 `localStorage`；清除浏览器数据会一起清掉。右上角“+”开新对话。
- **语音输入**：使用浏览器 `SpeechRecognition`；需要 HTTPS/localhost、Chrome/Edge 等支持，中文识别由浏览器提供。识别结果填入输入框，确认后发送。
- **朗读**：每条回答下有“朗读”按钮；设置里可打开“自动朗读回复”（使用系统 TTS，中文语音质量取决于手机）。
- **用量显示**：每条回复下方显示输入/输出 tokens 和缓存命中数。
- **错误处理**：Key 无效(401)、余额不足(402)、限流(429)、网络错误都会给出中文提示，并提供“重试”。

## 六、文件结构

```
phone-chat/
├─ index.html            界面
├─ styles.css            样式（支持深色模式与刘海屏安全区）
├─ app.js                聊天逻辑、API 调用、设置、语音
├─ markdown.js           安全的 Markdown 渲染器
├─ manifest.webmanifest  PWA 清单
├─ sw.js                 Service Worker（离线缓存外壳）
├─ serve.mjs             局域网静态服务器（Node，无依赖）
├─ start-server.bat      Windows 一键启动脚本
├─ icons/                图标（192/512/可裁剪/苹果 touch）
└─ tools/make_icons.py   图标生成脚本（可选）
```

## 七、安全与隐私

- API Key 保存在**这台设备浏览器**的 `localStorage` 里，请求直接从手机发往 `https://api.deepseek.com`，不经过任何第三方服务器。
- 不要把填了 Key 的手机/浏览器借给别人；在公共设备上不要填自己的 Key。Key 泄露时到平台吊销并重建。
- 对话记录也在本机浏览器 localStorage，不上传（发给 DeepSeek API 的内容除外）。

## 八、常见问题

- **提示 401**：Key 复制错了或已失效；去设置里点“显示”重新核对，或用“测试连接”。
- **提示 402**：账户余额不足，到开放平台充值。
- **提示 429**：请求太频繁，稍后再试。
- **没有麦克风按钮**：当前不是 HTTPS/localhost，或浏览器不支持语音识别。
- **手机连不上电脑的地址**：多半是防火墙或 Wi-Fi 隔离；确认电脑上服务窗口还开着，手机和电脑同一网段。
- **想换 API 地址（比如走中转）**：在浏览器开发者工具控制台执行 `localStorage.setItem('ds.chat.apiBase','https://你的地址')` 后刷新；清掉用 `localStorage.removeItem('ds.chat.apiBase')`。
- **它和 DSH 里的我能互通吗**：不能。这是独立的 DeepSeek API 对话；当前 DSH 会话的文件、工具、上下文都不在这里。

---

参考文档：
- 价格：<https://api-docs.deepseek.com/zh-cn/quick_start/pricing>
- Chat Completions API：<https://api-docs.deepseek.com/zh-cn/api/create-chat-completion>
- 思考模式：<https://api-docs.deepseek.com/zh-cn/guides/thinking_mode>
