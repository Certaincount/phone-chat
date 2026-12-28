# 用 GitHub 发布到公网（GitHub Pages）

目标：得到一个像这样的网址：

```
https://你的用户名.github.io/phone-chat/
```

手机用流量、在任何地方都能打开，还能真正“安装应用”（安卓 Chrome 菜单里的「安装应用」）、显示语音输入按钮。全程只需要在浏览器里点鼠标，**不需要买服务器，也不需要装 Git**。

> 安全提醒：仓库是公开的，但这个文件夹里没有任何 API Key（你的 Key 只保存在手机浏览器里）。上传前不要往文件里填 Key。

---

## 第 0 步：确认能打开 GitHub

在电脑浏览器打开 <https://github.com/signup>。如果这一步打不开或特别慢，先告诉我，我们改用 Cloudflare Pages（操作更简单，拖一个文件夹就行）。

## 第 1 步：注册 / 登录 GitHub

1. 打开 <https://github.com/signup>。
2. **Username** 填一个英文/数字用户名（它会出现在最终网址里，比如 `caoyu123`）。
3. 填邮箱和密码，完成验证（GitHub 可能会让你做一个拼图验证）。
4. 去邮箱点验证链接。
5. 免费计划 **Free** 就够了。

## 第 2 步：新建仓库（Repository）

“仓库”可以理解为 GitHub 上的一个项目文件夹。

1. 登录后，点右上角的 **+** → **New repository**。
2. **Repository name** 填：`phone-chat`
3. 选择 **Public**（公开）。免费账号只有公开仓库才能用 Pages。
4. 下面的 **Add a README file**、**Add .gitignore**、**Choose a license** 全部**不要勾**。
5. 点绿色的 **Create repository**。

## 第 3 步：上传 App 文件

1. 新仓库页面中间有一行字：**uploading an existing file**，点它。
2. 在电脑上打开这个文件夹：

   ```
   C:\Users\caoyu\Documents\deepseek-harness\default-workspace\phone-chat
   ```

   （在资源管理器地址栏粘贴这一整行，回车即可。）
3. 在这个文件夹里按 **Ctrl + A** 全选，把所有文件和文件夹一起**拖到** GitHub 页面的上传区域。
   - 也可以点 “choose your files” 选文件，但文件夹（`icons`、`tools`）需要用拖的方式。
   - 关键：上传完成后，仓库最外层应该直接看到 `index.html`，而不是 `phone-chat/index.html`。
4. 等所有文件上传完成（我们的文件一共不到 1 MB）。
5. 页面底部 **Commit changes** 的说明框里可以写 `first version`，然后点绿色的 **Commit changes**。

## 第 4 步：开启 GitHub Pages

1. 在仓库页面顶部点 **Settings**。
2. 左侧栏点 **Pages**。
3. **Build and deployment** 下：
   - **Source** 选 **Deploy from a branch**；
   - **Branch** 选 **main**，右边的文件夹选 **/ (root)**；
   - 点 **Save**。
4. 等 1～3 分钟，刷新这个 Pages 页面。顶部会出现一行：

   ```
   Your site is live at https://你的用户名.github.io/phone-chat/
   ```

5. 先在这台电脑的浏览器里打开这个网址，能正常看到聊天界面就成功了。

> 如果你建的仓库名字不是 `phone-chat`，把网址里的 `/phone-chat/` 换成你的仓库名。如果仓库名正好是 `你的用户名.github.io`，网址就是 `https://你的用户名.github.io/`。

## 第 5 步：安装到手机（这次是真正的 PWA）

1. 手机打开上面的 `https://...github.io/phone-chat/` 网址（用手机流量也行，不用连家里 Wi-Fi）。
2. 安装：
   - **安卓 Chrome**：右上角菜单 `⋮` → **安装应用**（或“添加到主屏幕”）。
   - **iPhone Safari**：底部 **分享** 按钮 → **添加到主屏幕**。
3. 从桌面新图标打开，进入设置，填 API Key，点“测试连接”后保存。
4. 以后在外面也能用。语音输入按钮现在也会出现（因为 HTTPS）。

## 常见问题

- **打开是 404**：Pages 刚开启要等一会；确认 `Settings → Pages` 已经 Save；确认仓库最外层有 `index.html`。
- **页面没样式、按钮没反应**：文件可能被上传到了 `phone-chat/` 子文件夹里。重新上传，确保 `index.html` 直接在仓库根目录。
- **找不到“安装应用”**：安卓请用 Chrome，不要用微信内置浏览器；iPhone 请用 Safari。
- **以后怎么改**：改电脑上的文件 → 仓库页面 **Add file → Upload files** → 把改过的同名文件传上去 → Commit。Pages 一两分钟后自动更新。
- **想删除/重传**：仓库首页 **Add file** 附近可以删除文件；也可以整个删掉仓库重新来。

## 你刚学会的 GitHub 概念

| 名词 | 意思 |
| --- | --- |
| Repository（仓库） | 一个项目文件夹，里面存放代码/文件 |
| Commit（提交） | 把一次修改保存成一个版本（网页上传时就是点 Commit changes） |
| Branch（分支） | 版本分支，默认叫 `main` |
| GitHub Pages | GitHub 免费提供的静态网站托管，自动给你 HTTPS 网址 |

以后如果还想学 Git 命令行（`clone` / `commit` / `push`）或者用 GitHub Desktop，我可以再带你一步步练。

---

如果卡住了，把**卡在哪一步**和**屏幕上的提示/报错**告诉我，我帮你继续。
