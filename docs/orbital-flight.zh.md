# 星舰轨道飞行与数据说明

## 从发射场到地球全景

进入游戏后，两个发射场各自有一套任务时钟。默认选择「轨道飞行」。按「点火发射」从地面开始，或按「直达轨道」观看第一圈飞越印度尼西亚的昼面航段。V3 采用第 15 飞星舰 42 号的公开航迹，入轨后飞行一圈就自动切到返航段。全景下切换 V3 和 V4，镜头会飞越两座发射场，两个任务继续独立运行。V4 Beta 沿用同一条航迹，用来预览不同尺寸的星舰，未使用 V4 实测数据。

- **发射场光照**　开始页可选「夜晚」「白天」或「任务日照」，进入后按 N 循环切换。任务日照按当前发射场的任务时钟和星舰基地坐标计算。选「机位」里的「海岸全景」可从远处观察发射台、沙丘、滩涂和近岸碎浪。
- **倒计时**　V3 和 V4 点击「点火发射」后均倒计时 5 秒，在 T−3.5 秒启动水冷导流。轨道模式另有 T−30 s 按钮，直接从发射前 30 秒开始，在 T−17 秒启动导流，T−3 秒发出启动指令。两种流程都从 T−2.5 秒开始逐圈点火。
- **飞行控制**　点倍率切换 1×、10×、60× 或 300×。暂停后仍能环绕查看星舰。300× 时一圈约需 18 秒。最后翻转前自动恢复 1×。直接跳转阶段也会回到 1×。
- **任务时间轴**　展开左侧面板查看 UTC 和光照带。橙色表示星舰受阳光直射，蓝色表示进入地影。拖动时暂停，松开后按原倍率播放。滑块获得焦点时可用左右方向键逐秒调整。左侧按钮显示下一阶段的名称，点一下就能快进。右侧「全部阶段」可前往任一节点，也可以返回已经看过的阶段。
- **卫星部署**　点「直达轨道」后选「下一颗」，可跟拍首圈昼面的一颗卫星滑出、漂离并展开太阳翼。「部署舱」和「舰外」切换镜头。要看开门和首颗释放，可选「全部阶段」里的「部署舱开启」。
- **声音**　太空视角模拟舱内设备与通风声。卫星推出时有解锁和电机声，完全脱离导轨时有机械撞击和确认音。60× 和 300× 仅保留短促的脱离提示。按 M 切换声音。
- **查看地球**　「地球全景」显示星舰标记和轨道弧线。「轨道俯视」可从接近轨道面法线的方向观察一整圈。实线表示已经飞过的路径，虚线表示后续记录。拖动旋转，滚轮或双指缩放。点「跟随星舰」回到近景。「机位」中可选箭载、二级发动机和隔热瓦特写。
- **地面轨迹**　小地图跟踪星下点，使用随地球转动的经纬度。三维全景把相邻时刻的位置转到当前时刻的惯性朝向，地球自转修正使用 [JPL 的恒星日长度](https://ssd.jpl.nasa.gov/astro_par.html)。两张图上的弧线因此不同。手机上点遥测栏的箭头展开读数和地图。
- **返回**　完成首圈后自动离轨、再入、翻转、捕获。游戏计时从入轨到离轨为 1 小时 29 分 42 秒。航迹 UTC 在离轨时跳过中间圈次，地图和地球全景分段绘制，不连接剪切点两侧的位置。捕获后的下放沿用游戏的转运架流程。若要手动回收助推器和双级复装，待机时选「快速回收」。按 R 仅重置当前发射场。第 15 飞的助推器实际转向海上处置，轨道模式只在分离后短暂跟踪助推器。

![第一圈飞越印度尼西亚，左侧显示高度和轨迹](images/orbit-day.jpg)

| 地球全景中的轨道俯视 | 印度洋上空的轨道日出 |
| --- | --- |
| ![在轨道面外观察飞行轨迹](images/orbit-plane.jpg) | ![星舰离开地影](images/orbit-sunrise.jpg) |

| 热分离 | 卫星出舱 |
| --- | --- |
| ![热分离时，尾气从级间环排出](images/orbit-hotstage.jpg) | ![航天器从背风侧的货舱开口释放](images/orbit-deploy.jpg) |

## 为何选第 15 飞

[第 14 飞](https://www.spacex.com/launches/starship-flight-14/)首次实现星舰入轨。[第 15 飞](https://www.spacex.com/launches/starship-flight-15/)完成了长时间绕地飞行和星舰首次回塔捕获。[第 16 飞](https://www.spacex.com/launches/starship-flight-16/)实现了同一次任务的两级回收。本项目选用第 15 飞，是因为有从起飞到回塔的连续公开位置采样，可核对高度、速度和地面轨迹。

[SpaceX 的第 15 飞时间表](https://www.spacex.com/launches/starship-flight-15/Starship)给出了近似任务节点。主发动机关机后仍有一段无动力滑行，单台发动机再次点火后才进入稳定的绕地阶段。

下表为原始记录。游戏保留起飞、首圈和返航，省去中间的 19 小时 39 分 45 秒。游戏时钟在 T+01:56:12 离轨，T+02:31:01 再入，T+02:52:49 捕获。

| 原始任务时钟 | 事件 |
| --- | --- |
| T−00:00:17 | 导流系统启动 |
| T−00:00:03 | 助推器发动机启动指令 |
| T+00:00:58 | 最大动压附近 |
| T+00:02:19 至 00:02:21 | 助推器大部分发动机关机、热分离 |
| T+00:08:09 | 星舰上升段关机 |
| T+00:26:10 至 00:26:30 | 单机入轨点火 |
| T+00:35:01 至 01:17:40 | 部署 26 颗 Starlink V3 |
| T+21:35:57 至 21:36:07 | 离轨点火 |
| T+22:10:46 | 再入阶段 |
| T+22:32:16 至 22:32:34 | 着陆点火至塔架捕获 |

## 货舱、分离与回收

[第 15 飞官方记录](https://www.spacex.com/launches/starship-flight-15/)确认了卫星总数和整段部署窗口。游戏以相等间隔分配 26 次释放，按任务时钟重建舱门、输送、漂离和展开状态。单颗卫星的释放时刻、姿态、太阳翼折叠方式和短时间相对运动是示意。舱内照明用于看清阴影中的出口。结构参考了 [Ringwatchers 对滑动舱门的分析](https://ringwatchers.com/article/s33-pez)、[Starlink V3 技术介绍](https://starlink.com/us/updates/starlink-version-3-satellites)和[任务载荷说明](https://www.nextspaceflight.com/launches/details/8403/)。进入星舰舱内或从高层栈桥登舰时切换到供探索的载人舱。该舱室属于游戏设计。

上升段沿同一个星舰参考点计算两级位置。热分离时助推器绕自身重心翻转，飞行中的星舰持续沿公开轨迹运动。公开记录不含完整的助推器轨迹，因此只显示分离后约 24 秒的近场过程。V3 轨道捕获导轨采用场景内的 136 米高度，V4 为 162 米。最后一段将参考点标定到现有模型，按着陆翻转、姿态调整、机械臂闭合和承力销接触依次运动。导轨高度和缓冲行程是场景参数。

## 遥测与高度

数据来自 [StarDash 公开档案](https://stardash.live/archive)对 SpaceX 公开位置流的记录。离线生成器从[第 15 飞派生 CSV](https://stardash.live/data/flight15-derived.csv)读取任务时钟、修正经纬度、椭球高和三项速度。时钟零点为 2026 年 11 月 13 日 22:47:36 UTC。采用档案修正的三处迟到定位。速度由位置差分估计，惯性速度含地球自转，对地速度是相对旋转地球的三维速率。

共采用 2,630 条定位记录，通常相隔 30 秒，最长约 40 秒。回放在样本间使用分段三次插值，经度展开后再跨越日期变更线。起飞到首个飞行样本的约 29 秒、末段制动和捕获采用拟合。首次明确位于塔上的读数比计划捕获时刻晚约 13 秒，画面在计划时刻对准机械臂。高度写入厘米单位，编码精度只反映数字保存方式。

- **WGS84 高度** 是公开记录中星舰参考点相对 [WGS84 参考椭球](https://earth-info.nga.mil/?action=wgs84&dir=wgs84)的高度。入轨至离轨前的样本约为 248.9–278.4 公里。按连续向北穿越赤道的间隔测得周期约 89.5–89.7 分钟。原始记录从入轨起完成 14 圈后进入第 15 圈，游戏只播放首圈和返航。
- **距地表** 是星舰参考点至下方地面或近似海面的垂直距离估计。用椭球高减去 [EGM2008 大地水准面起伏](https://www.generic-mapping-tools.org/remote-datasets/earth-geoid.html)和 [SRTM15+ 地形高程](https://www.generic-mapping-tools.org/remote-datasets/earth-relief.html)。沿插值航迹每秒采样，网格为 6 角分，有约 32 公里的空间平滑。海底负高程按海平面处理，低于海平面的内陆洼地也会被截平。潮汐、建筑物和局部山脊无法分辨。
- **核对示例**　在原始航迹的 T+08:53:20（青藏高原，游戏省略的航段），椭球高约 263.98 公里，地表相对椭球高约 4.71 公里，估算净空约 259.3 公里。近地时的机械臂间隙、箭体底部高度和轨迹参考点高度各有不同的基准。

## 视觉依据与边界

近景从相机向 WGS84 椭球发射视线，解交点和掠射路径。在约 270 公里高处，地平线低于当地水平线约 16°，地球占据约 147° 的视角。全景通过改变观察距离显示整颗地球，星舰用定位点标出。地球表面采用 [NASA Blue Marble 地表](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-topography/)、[Black Marble 夜光](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/)及 Natural Earth 海岸线和湖泊，详见[内嵌地图来源](../src/geo/README.md)。

按[美国国家海洋和大气管理局的近似公式](https://www.gml.noaa.gov/grad/solcalc/solareqns.PDF)计算太阳方向，分别判断星舰是否进入地影、地面是否处于夜侧。视觉参考包括 NASA 的[轨道日落](https://science.nasa.gov/earth/earth-observatory/sunset-from-the-international-space-station-44267/)、[气辉](https://science.nasa.gov/earth/earth-observatory/airglow-over-the-indian-ocean-147367/)和[海面反光](https://science.nasa.gov/earth/earth-observatory/sunglint-on-the-arabian-sea-90132/)。发射场保留可选昼夜。飞行姿态、照明、云系、尾焰、热流和相机机位均由游戏模拟。地图为历史合成数据，画面无法还原当天的逐帧实况。

[FAA 的场地区域描述](https://www.faa.gov/space/stakeholder_engagement/spacex_starship/operations)和 [NASA 南帕德里岛影像](https://science.nasa.gov/earth/earth-observatory/south-padre-island-150964/)用于校准海滩、低沙丘、潮滩与近岸水色。双发射场、道路、浪涌和岸线位置按可玩空间近似布置。空中云系参考 [NASA 云量观测](https://science.nasa.gov/earth/earth-observatory/global-maps/cloud-fraction/)，由程序生成随风移动的云层。

跨声速时的短暂白雾参考 [NASA 凝结云研究](https://ntrs.nasa.gov/citations/20110007108)。游戏按[标准大气温度](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/earth-atmosphere-equation-metric/)和航迹速度估计马赫数，假设空气湿度足以凝结。地面听到的返回音爆按超声速航段到听者的最早到达时间估算，未建模风场、折射和地面声压。高空多发动机尾流和迎风面加热参考 [NASA 尾流研究](https://ntrs.nasa.gov/citations/20110015765)和[再入气动加热资料](https://www.nasa.gov/ames/entry-systems-and-technology-division/thermophysics-facilities-faq/)。这些是可视化与音效近似。

## 离线复现

游戏运行时无需下载遥测或地图。更新数据时，可用 [航迹生成器](../tools/encode-track.mjs)和[地表剖面生成器](../tools/encode-height.mjs)核对原始数据摘要并重建内嵌数据，地图生成步骤见[地球贴图说明](../src/geo/README.md)。运行 `npm test` 复核采样、跨日期变更线、周期、昼夜遮光、离地高度、发动机状态、时间倍率和回收流程。
