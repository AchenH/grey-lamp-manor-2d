灰灯山庄人物 2D 建模交付说明
版本：grey-lamp-characters-2d-v1 / A 级首包
日期：2026-12-18
交付根目录：C:\Users\HUAWEI\Desktop\灰灯山庄\新版2D游戏内容\游戏搭建区\art_source\characters_2d

一、本批完成情况

A 级：完成 27/27 个文件。
- 5 个角色各 1 张 model_master.png：1536×1536。
- 5 个角色各 1 张 model_no_props.png：1536×1536；wushen 无可拆手持道具，使用与 master 相同的最终母版。
- 5 张 model_sheet.png：2048×1536，深底参考板。
- 5 张 <id>_anchor_guide.png：512×512 锚点验收图。
- 6 张道具 PNG：fengyi 1、lu 2、su 1、laoji 2。
- 1 张 00_preview/roster_5char.png：2048×1152 五人比例验收图。

B 级：按 v1.2 补完单应为 172 张；当前待生成，manifest 枚举 172 个预期路径。
C 级：按 v1.2 补完单为 136 张（侦探 112 + 恶灵 24）；不存在 8 帧缺口，也没有第 5 个恶灵动作。
D 级：按 v1.2 补完单为 96 张；当前待生成，manifest 枚举 96 个预期路径。

B+C+D 合计 404 张；加上 A 级 27 张，最终目标为 431 张人物图像。

二、目录与命名

characters/<id>/model/
characters/<id>/reference/
characters/<id>/preview/
characters/<id>/props/
characters/<id>/sprites/

角色 ID 仅使用：fengyi、lu、su、laoji、wushen。
运行时帧规格为 512×512，pivot=(256,464)；母版规格为 1536×1536，pivot=(768,1392)。
本批只实际产出 A 级母版、参考板、锚点图和道具；sprites 目录已建立但尚无动作帧。

三、透明通道与后处理说明

最终 model_master、model_no_props、道具 PNG 均保存为 RGBA，脚本检查四角 Alpha=0。
但并非所有 AI 原始输出都是原生透明：
- 部分母版和道具原始文件为 RGB 浅青/白底；
- 处理脚本使用边缘泛洪去底，并做 1px 收缩和轻微 Alpha 羽化；
- laoji 手杖额外使用商品抠图模型清理灰色笔刷底；
- 细纸片、墨滴、浅色衣缘和手杖边缘仍建议人工放大验收，必要时手工修 Alpha。

model_sheet 与 roster 是验收参考图，按制作单保留深底，不要求透明。

四、锚点与比例

母版按可见 Alpha 包围盒高度缩放到：
fengyi 1176、lu 1098、su 1128、laoji 1080、wushen 1320。
最终脚本复测高度分别为 1176、1099、1130、1080、1320，均在制作单允许的 ±3px 内。
水平中心和脚底位置按 Alpha 包围盒估算并放到 x=768、y=1392。
手杖尖、衣摆、墨滴和鞋子的最低点可能不完全等于骨骼意义上的脚底接触点；接入引擎前仍需按动作逐帧微调 pivot。

五、model_no_props 叠合限制

无道具母版由 AI 基于带道具母版单独编辑生成，再使用同一缩放和画布参数归一化。
服装、背包、帽饰、吊坠等保留物一致，但它不是像素级遮罩擦除结果，不能保证除道具区域外完全叠合。
若程序需要严格分层或逐像素换装，建议后续以 model_master 为底，对手电筒、文件夹、钥匙、终端、手杖区域做手工 inpaint/图层分离。

六、参考版本

fengyi：新增美术汇总/10_角色状态与技能/侦探1_风衣侦探/01_状态立绘/侦探1_健康_立绘.png。
lu：新增美术汇总/10_角色状态与技能/侦探2_档案员陆/01_状态立绘/侦探2_健康_立绘.png。
su：新增美术汇总/10_角色状态与技能/侦探3_技术侦探苏/用户指定喜爱造型_侦探3.png。
laoji：新增美术汇总/10_角色状态与技能/侦探4_老侦探季/01_状态立绘/侦探4_健康_立绘.png。
wushen：新增美术汇总/09_宣传与角色参考/01_恶灵参考_第一版偏好重绘.png。

原始生成链接保存在 generation-sources.json；下载、缩放、去底和 manifest 生成脚本保存在 tools/。

七、未修改范围

本批全部输出位于 art_source/characters_2d/ 新目录。
未覆盖启动器、游戏搭建区 assets、2d-prototype 或旧美术包文件，未修改游戏代码。

八、v1.2 执行进度（未达到 404/404）

第 0 节已完成：C 级口径修正为 136 帧；wushen/model/reference/model_sheet.png 已做无口墨头修正。
fengyi 的 B 级 31 个候选帧已生成并切为 512×512，但仅通过尺寸、RGBA 和四角 Alpha 结构检查；
walk_injured 存在模型生成编号/手电发光，skill_cast_teleport 后段存在浅灰残底，仍需人工修 Alpha 或返工，不能视为最终验收帧。
其余 B 级 141 个缺失路径、C 级 136 帧、D 级 96 帧尚未生成；详见 manifest.json 与 tools/v1_2_progress_report.json。
