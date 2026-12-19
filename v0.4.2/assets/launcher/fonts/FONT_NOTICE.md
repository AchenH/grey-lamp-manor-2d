# 字体说明

`NotoSerifSC-GreyLamp.woff2` 由 `启动游戏界面/07_字体/NotoSerifSC-VF.ttf` 子集化而来，字体家族为 **Noto Serif SC**（思源宋体），保留 `wght 200–900` 可变字重轴。

- 授权：SIL Open Font License 1.1（OFL-1.1）
- 上游项目：https://github.com/notofonts/noto-cjk
- 子集内容：启动界面当前文案、GB2312 一级常用汉字、基础拉丁字符与常用标点 / 箭头。
- 生成脚本：`tools/build_font_subset.py`
- 修改说明：仅做字形子集化并转换为 WOFF2，未修改字形设计；运行时通过 `@font-face` 以 `GreyLamp Serif` 名称引用。

OFL 允许随软件分发与嵌入；再分发字体文件时需保留本说明及 OFL 授权信息。
