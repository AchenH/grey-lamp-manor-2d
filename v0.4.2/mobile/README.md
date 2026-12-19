# 临时手玩适配（Mobile Adapter · v2 · 仅临时使用）

> 不改动正式版的 `index.html / css / js` 文件。

## 访问

- 单文件直开（推荐，最稳）：`https://achenh.github.io/grey-lamp-manor-2d/v0.4.2/mobile/play.html`
- 带全屏外壳：`https://achenh.github.io/grey-lamp-manor-2d/v0.4.2/mobile/`

## 文件

- `play.html`：由 `build_single.py` 生成的自包含页面。
  - 把正式版 9 个 CSS、25 个 JS、以及 `mobile-plugin.js` 全部内联进同一个 HTML；
  - 加载时只依赖 1 个 HTML 请求即可启动（图片/音频仍按需加载），避免移动网络下多个脚本请求挂起导致启动页卡死；
  - 自动跳过启动校验画面，直接进入主菜单。
- `index.html`：外壳页。按真实可见视口（`visualViewport`）撑满并 iframe 加载 `play.html`，点击“进入手玩模式”后尝试全屏。
- `mobile-plugin.js`：临时插件源码（由 `build_single.py` 内联进 `play.html`）：
  - 注入屏幕方向键（▲◀▶▼）与“交互 / 牵制”按钮，直接派发键盘事件（W/A/S/D、E、Space，读取设置页当前键位）；
  - 不依赖原版 PointerEvent 摇杆（兼容老 WebView / 微信内置浏览器）；
  - 只在第一章“探索 / 追逐”阶段显示，暂停、剧情对话、过场时自动隐藏；
  - 用 `visualViewport` 约束高度，避免浏览器底栏挡住按钮；隐藏原版触控层避免控件重叠。
- `build_single.py`：重新生成 `play.html` 的脚本（修改正式版后重新运行即可）。

## 重新生成

```powershell
cd "游戏搭建区\mobile"
python build_single.py
```

## 移除

临时用途结束后删除本目录即可，正式版文件不受影响。
