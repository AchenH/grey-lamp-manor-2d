# 临时手玩适配（Mobile Adapter · 仅临时使用）

> 不改动 `游戏搭建区` 的正式版文件（index.html / css / js）。把下面两个文件放到站点同目录即可。

- `index.html`：适配外壳页。用真实可见视口（`visualViewport`）撑满画面，避免移动端浏览器底部工具栏遮挡摇杆与按钮；点击“进入手玩模式”后会尝试全屏。
- `mobile-plugin.js`：注入到游戏页面（同源 iframe）的临时插件：
  - 注入屏幕方向键（▲◀▶▼）与“交互 / 牵制”按钮，直接派发键盘事件（W/A/S/D、E、Space，读取设置页当前键位）；
  - 不依赖原版 PointerEvent 摇杆（兼容老 WebView / 微信内置浏览器）；
  - 只在第一章“探索 / 追逐”阶段显示，暂停、剧情对话、过场时自动隐藏；
  - 隐藏原版触控层，避免两套控件重叠。

## 访问

`https://achenh.github.io/grey-lamp-manor-2d/v0.4.2/mobile/`

## 手动临时使用（不经过外壳）

在任意支持 Userscript 的移动浏览器里加载 `mobile-plugin.js`，匹配 `https://achenh.github.io/grey-lamp-manor-2d/v0.4.2/*` 即可（插件会自行接管第一章触控）。

## 移除

临时用途结束后删除本目录即可，正式版文件不受影响。
