# ZTE/CMCC ZXHN G1715V5 — ZWRT Linux 适配

针对 **中兴 ZXHN G1715V5**（中国移动定制 FTTR GPON ONU，ZX279133）的 ZWRT/OpenWrt Linux 侧板级适配仓库：设备树、板级 profile、defconfig、Wi-Fi 节能管理功能、实机证据与 GPIO 提取工具。

> 配套引导层仓库：[`JK-Lau/g1715v5-uboot-build`](https://github.com/JK-Lau/g1715v5-uboot-build)（ZWRT U-Boot 自动编译与安装器）。本仓库只负责 **Linux 侧**，两者职责分离；经核对 **U-Boot 无需补丁重编**即可配合本仓库固件启动。

---

## 1. 硬件基线（均由实机只读核验）

| 项目 | 实测值 |
|---|---|
| SoC | ZTE ZX279133，双 Cortex-A53 @ 1 GHz，512 MiB DDR3 |
| 引导 | 原厂 Stage-1（CBC 解密/验签）→ U-Boot 2021.01 → `zxboot`；EL3 Secure Monitor `patch=9ff70000` |
| SPI-NAND | S35ML02G300 256 MiB，128 KiB 擦除块 / 2 KiB 页 / 128 B OOB，0 坏块 |
| PON | **仅 GPON**（`pon mode UP_WAN_GPON 64`、GN25L95 1.25–3.1 Gbps）；不支持 XG-PON / XGS-PON / 10G-EPON |
| 光模块 | GN25L95（Semtech GPON ONU Combo：突发模式激光驱动 + 限幅放大器，QFN-28，带 DDM 与 rogue ONU 告警）；校准数据在尾区 `GN25L95_datas` |
| 以太网 | **1× 2.5GbE LAN1**（XMAC0/XPCS0/UNI-SerDes + RTL8226B/RTL8221B @ MDIO0 addr 1）+ **1× 1GbE LAN2**（内置 GE PHY `0xb`）；`0xc/0xd` 未引出 |
| Wi-Fi 7 | Qualcomm QCN9274（PCI ID `17cb:1109`）@ PCIe0，ath12k，双 AP（2.4G + 5G） |
| USB | **无**（`usb2` / `usb3` 均显式禁用，覆盖上游 `xgpon-onu.dtsi` 的 `usb3=okay`） |
| 按键 | 2 个独立按键：RESET = `gpio0.0`（低有效，TTL 实测确认）、WPS = `gpio3.5`（全局 53，低有效，WPS IRQ 32 实测跳变） |
| LED | 无 LAN / 电源灯；`LED_PON = gpio1.11`（全局 27，低有效）、`LED_LOS = gpio1.10`（全局 26，高有效） |
| VID | `vid=93` = `0x5d`，`board_info_name = "G1715V5"` |

> **GPIO bank 关键事实**：原厂 `g1715v5_GpioInfoTbl` 使用全局编号，实机 `/sys/class/gpio/gpiochip*` 确认每个 bank 为 **16 线**（`0..15 / 16..31 / 32..47 / 48..63 / 64..69`），因此全局 53 = `&gpio3 5`、全局 27 = `&gpio1 11`、全局 26 = `&gpio1 10`。误按 32 线/bank 换算会导致 `leds-gpio / gpio-keys / mdio` 全部 probe 失败。

### NAND 分区与写围栏

```
0x00000000  3M   u-boot          RO  (原厂 Stage-1/2 + env@0x280000)
0x00300000  2M   others          RO
0x00500000  2M   parameter tags  RO  (MAC / SN / 区域参数)
0x00700000  2M   wlan            RO  (QCN9274 Wi-Fi 校准数据)
0x00900000  8M   usercfg         RO
0x01100000  6M   middle          RO
0x01700000 16M   kernel          RW  ZWRT raw FIT kernel
0x02700000 206M  ubi             RW  shared dynamic UBI，止于 0x0f500000
0x0f500000  1M   GN25L95_datas   RO  (光模块校准数据 + 尾部 BBT)
```

原厂 `/proc/mtd` 中 `mtd7~mtd13`（kernel1/2、rootfs1/2、osgi1/2、plugin_data）是**重叠别名视图**，并非独立数据；整片 256 MiB 权威快照已保存在本地 `mtd0_whole-flash.bin`。刷 ZWRT 固件只会改写 `0x01700000..0x0f500000` 这 222 MiB 围栏区，**不会触碰 Wi-Fi 校准、光模块校准、MAC/SN 与原厂 Boot 链**。

---

## 2. 仓库结构

| 路径 | 说明 |
|---|---|
| `target/linux/zte/files/arch/arm64/boot/dts/zte/zx279133-cmcc-g1715v5.dts` | Linux DTS，基于 `zx279133-xgpon-onu.dtsi`，零 `[TBD]` |
| `target/linux/zte/image/boards/community/cmcc_g1715v5.mk` | 板级 profile，继承 `Device/zte-xgpon-onu-nand-ubi`，含 `kmod-ath12k` + `ath12k-firmware-qcn9274` |
| `configs/cmcc-g1715v5.defconfig` | 单板 defconfig，独立 initramfs `.itb`，APK 包格式 |
| `docs/g1715v5_GpioInfoTbl.txt` | 原厂 `g1715v5_GpioInfoTbl` 完整 22 条 GPIO 映射表 |
| `tools/gpio_tbl_dump.c` | GPIO 表导出工具源码（`/dev/ledkey_m` ioctl `0xb1`） |
| `tools/build_gpio_tbl_dump.py` / `tools/gpio_tbl_dump` | 静态 ARM64 ELF 生成器与 368 B 二进制（无交叉编译器环境下的等价实现） |
| `files/` | Wi-Fi 深度断电开关、周历定时、浏览器校时、RPC 与 LuCI 视图（详见第 5 节） |
| `preview/wifi-power-preview.html` | Wi-Fi 节能管理页面的独立交互预览（纯前端，不操作设备） |
| `.github/workflows/dts-check.yml` | 拉取上游固定 ref，跑 `cpp + dtc` 编译与板级不变量校验 |
| `.github/workflows/build-g1715v5.yml` | pin `fxfall/ZWRT@f12059a`，注入 DTS/配置/`files/` 并编译固件 |

上游 `fxfall/ZWRT` 的 `community/*.mk`、`zte/*.dts` 为通配自动加载，因此无需修改上游 `Config.in` 或公共 `.mk` 注册文件。

---

## 3. 关键板级适配点

| 模块 | 适配结论 |
|---|---|
| CMA / WOE | 96 MiB `linux-cma` + `zte,woe-ext-desc-32b` + 32 MiB WOE DDR 保留区，解决 QCN9274 ath12k `qmi dma allocation failed` / `WOE pool claim failed` |
| 2.5G PHY | `phy_25g` **不挂 `reset-gpios`**：内核 `phy_init_hw()` 复位 RTL8221B 会导致 ZTE SerDes 握手读 `0xffff`、`rtl822x_serdes_write -110`；依靠上电复位可稳定 2.5G/1G link up |
| 网口数量 | 仅 `lan1`（2.5G）+ `lan2`（1G）；`phy12/phy13` 与 `direct_ge_ports` port@2/@3 禁用；UCI `ge_ports` 由 4 改为 **2**，与 OMCI Circuit Pack / PPTP Ethernet UNI 一致 |
| GPON / BOSA I2C | 启用 `&pon_i2c`，`&pon_port` 绑定 `zte,pri-i2c` / `zte,gpon-i2c` 与 `zte,gpon-serdes-a0 = <0x55555555>`，使驱动选择 GPON SerDes、GN25L95 DDM 与校准正常（否则默认 XG-PON 报 `I2C Bus: unavailable`） |
| PON TX / OPSD | 静态核对原厂 `bspdriver.ko` 后绑定 `txp-gpios = <&gpio0 6 GPIO_ACTIVE_HIGH>`（OP_TXPOWER_ON）、`opsd-gpios = <&gpio2 1 GPIO_ACTIVE_HIGH>`（RX_OP_SD）；`PON_BEN`（gpio31）保留 `pon_ben_pins` 硬件门控，不 GPIO 接管；保留 `zte,defer-tx-until-configured` 防未配光功率误发光 |

---

## 4. 构建与刷写

### DTS 校验
```bash
# 推送到 main 自动触发 dts-check.yml，或手动：
gh workflow run dts-check.yml
```
校验内容：上游头文件 + `cpp`/`dtc` 真编译，以及 compatible / `vid=93` / 分区与 `0x0f500000` 围栏 / 无 USB / 按键 LED（16 线/bank）/ 无 PHY reset-gpios / GPON BOSA I2C / PON TX+OPSD 等不变量。

### 固件编译
在 GitHub Actions 手动触发 **Build ZWRT for ZTE/CMCC G1715V5**（`workflow_dispatch`）。工作流注入 DTS/profile/defconfig、`files/` overlay 与 `ge_ports '2'` 修正，产物 `ZWRT-G1715V5-fxfall` 包含独立 `initramfs.itb`（便于先经 TFTP/TTL 内存试跑）与 `sysupgrade.bin`，附 `SHA256SUMS.txt`。

上游 pin 在 `fxfall/ZWRT` commit `f12059ad47530a5c5143e840709e780cfb5a37b4`（ZFP V4.0 / Linux 7.3.9）以保证可复现；升级上游时需重新核验内核补丁栈（workflow 已内置 0-offset / 0-fuzz 检查）。

### 刷写与安全边界
1. **先做全量备份**：在原厂系统下流式导出整片 `mtd0`（256 MiB）并校验 SHA256；设备 `/tmp` 仅 15 MiB tmpfs，切勿 `dd > /tmp/xxx` 大分区。
2. **先上引导层**：用 `g1715v5-uboot-build` 的安装器 `--check`（纯只读），通过后再 `--flash --ip <你的网段>`，保留原厂 Stage-1/2 与 `zxboot` 兜底。
3. **内存试跑**：ZWRT U-Boot 下可用 TFTP 加载 `initramfs.itb` 到 `0x81000000` 验证，零 flash 写入。
4. **救援路径**：ZWRT U-Boot 启动头 5 秒监听 UDP `:37541`，发 `UBOOT:ABORT` 可进 Web Failsafe（`http://192.168.x.1`）；另有 TTL UART `ttyAMA0,115200n8`（3.3V）。
5. **PON TX 安全门**：`&pon_port` 仍保留 `zte,defer-tx-until-configured`，只有在 PON 凭据/链路配置完成后才允许发光；正式开通前建议用光功率计确认。

---

## 5. Wi-Fi 节能管理（深度断电 + 周历定时）

`files/` 下的 overlay 提供一套面向节能省电的无线电源管理，入口为 LuCI「网络 → 无线电源与定时」：

- **深度关闭**：`wifi down` + `ath12k_pci unbind`，卸载固件与 WOE DMA 池，PCIe 端点进入低功耗（相比 `pci remove/rescan` 更温和）；开启走 `bind + wifi up`，双 AP 秒起。
- **即时生效**：所有开关与定时设置提交后立即生效，无需「保存 / 应用」。
- **周历定时**：crond 每分钟执行 `/usr/libexec/wifipower-sched`，按星期 + 关闭/开启时刻自动深度关/开；30 秒防抖避免并发抖动；主开关关闭时定时开关强制停用且不可修改。
- **区分手动与定时关闭**：`/tmp/wifi-power.sched-off` 标记由调度器写入，页面据此区分「手动关闭（定时同步停用）」与「定时自动关闭（定时保持启用可编辑，并提示预计开启时刻）」。
- **状态自动刷新**：页面每 8 秒轮询，仅在状态变化时重绘，且编辑输入框时不打断。
- **校时与 5G 选项**：本机无 RTC/NTP，打开页面自动用浏览器时间校准；5G 可切换「149 / EHT80 非 DFS（秒起）」与原「36 / EHT160（含 DFS，可能需等 60 秒 CAC）」；`99-g1715v5-non-dfs` hotplug 在上游 `09-zte-ath12k-mac` 重生成无线配置后按 `non_dfs` 标志兜底，防止首次启动被覆盖。

| 文件 | 作用 |
|---|---|
| `files/usr/bin/wifi-power` | 深度开关与状态查询（`<on\|off\|status\|sync-time EPOCH>`） |
| `files/usr/libexec/wifipower-sched` | 每分钟调度器，写/清 `sched-off` 标记 |
| `files/etc/init.d/wifipower` / `files/etc/uci-defaults/99-g1715v5-wifi` | crontab 注册与首次启动 5G 非 DFS 同步 |
| `files/etc/hotplug.d/ieee80211/99-g1715v5-non-dfs` | 上游 `09-zte-ath12k-mac` 之后按 `non_dfs` 兜底 5G 信道 |
| `files/etc/config/wifipower` | 总开关、周历规则与 `non_dfs` 标志 |
| `files/usr/share/rpcd/ucode/luci.wifi-power` + `acl.d/luci-app-wifi-power.json` | ubus RPC 后端与权限 |
| `files/usr/share/luci/menu.d/luci-app-wifi-power.json` + `www/.../wifi-power-v24.js` | 中文菜单与 LuCI 视图（独立版本号避免 uhttpd 静态缓存命中旧界面） |
| `preview/wifi-power-preview.html` | 独立静态交互预览 |

---

## 6. 实机验证状态与已知边界

已在实机 RAM overlay 完成闭环验证（0 flash 写入，断电即消失）：内核无 panic / oops / deferred probe；GPIO `16/16/16/16/6` 五组 bank，WPS 与 PON/LOS 独立可控；LAN1 2.5G 与 LAN2 1G 均 link up；GPON O1、GN25L95 DDM/校准正常；Wi-Fi 双 AP 正常，深度开关、周历自动启停、定时/手动区分标记、校时、页面自动刷新均实测通过。

启动日志中仍可见的非致命提示：
- `ubi0 attach mtd7 -22`：原厂 OSGI 残留元数据，刷入正式 UBI 后消失；
- 启动期 `hold=-110`：PHY_HOLD 状态位诊断打印，非 SerDes 写失败；
- `WOE stock REO8 start failed -16`：OMCI 启动期告警，不影响 WOE 与 Wi-Fi；
- 冷启动后首次执行深度关闭时 `irq 30: nobody cared / Disabling IRQ #30` 与 `pcieport AER RxErr`：PCIe 根端口 correctable 错误中断风暴，随后 `bind + wifi up` 可完整恢复双 AP，属已知待优化项。

证据来源：
- **实机只读探测**：`/proc` / `/sys` / 原厂 env / OEM 分区镜像 / BusyBox 工具；TTL 抓到完整原厂启动链。
- **TTL 内存探针**：`u-boot-zwrt-g1715v5-probe-ro.uimg` 经 TFTP 加载到 `0x81000000` 运行 `zwrtprobe` / `zwrtkey` / `zwrtnet`。
- **私有驱动逆向**：`bspdriver.ko` 的 `/dev/ledkey_m` ioctl `0xb1` 导出运行时 `g1715v5_GpioInfoTbl`（22 条 × 264 B），并静态核对 PON TX/OPSD 引脚。

仍需实机确认：PON TX 实际发光功率标定（需光功率计与 OLT 配置）。

---

## 7. 许可

DTS 与板级配置沿用上游 ZWRT / OpenWrt 的 GPL-2.0-only（DTS 文件为 `GPL-2.0-only OR BSD-2-Clause`），详见各文件 SPDX 头。
