# ZTE/CMCC ZXHN G1715V5 — ZWRT Linux 适配

ZX279133 / GN25L95 GPON ONU 的 ZWRT/OpenWrt Linux 侧适配：设备树、板级 profile、defconfig、Wi-Fi 节能管理与 LuCI 页面。

配套引导层仓库 [`JK-Lau/g1715v5-uboot-build`](https://github.com/JK-Lau/g1715v5-uboot-build)。原厂 U-Boot 可直接 chainload 本仓库 FIT；实机已将 ZWRT U-Boot 更新至 `v2026.12.27`（`2026.10-gba32ab61bc5a-dirty`，Slot A/B 双槽），原厂 Stage-1/2 + `zxboot` 仍保留作兜底。

## 1. 硬件基线（实机只读核验）

| 项目 | 实测值 |
|---|---|
| SoC / 内存 | ZTE ZX279133，双 Cortex-A53 @ 1 GHz，512 MiB DDR3 |
| 引导 | 原厂 Stage-1 → U-Boot 2021.01 → `zxboot` |
| SPI-NAND | S35ML02G300 256 MiB（128 KiB 擦除块，0 坏块） |
| PON / 光模块 | **仅 GPON**（GN25L95，1.25–3.1 Gbps）；不支持 XG/XGS-PON、10G-EPON；校准数据在 `GN25L95_datas` |
| 以太网 | **1× 2.5GbE LAN1**（RTL8221B/RTL8226B）+ **1× 1GbE LAN2**（内置 GE PHY）；无 USB |
| Wi-Fi | QCN9274（`17cb:1109`）@ PCIe0，ath12k 双 AP（2.4G + 5G） |
| 按键 / LED | RESET `gpio0.0`、WPS `gpio3.5`（均低有效）；`LED_PON = gpio1.11`（低有效）、`LED_LOS = gpio1.10`（高有效）；无 LAN/电源灯 |

> **GPIO bank 为 16 线**（非 32 线）：全局 53 = `&gpio3 5`、27 = `&gpio1 11`、26 = `&gpio1 10`；误按 32 线换算会导致 `leds-gpio / gpio-keys / mdio` 全部 probe 失败。

**写围栏**：仅 `0x01700000..0x0f500000`（`kernel` 16M + `ubi` 206M）可写；`u-boot`、`others`、`parameter tags`、`wlan`、`usercfg`、`middle`、`GN25L95_datas` 均只读。原厂 `mtd7~mtd13` 为重叠别名视图。刷 ZWRT 不触碰 Wi-Fi/光模块校准、MAC/SN 与原厂 Boot 链。

## 2. 关键板级适配点

| 模块 | 结论 |
|---|---|
| CMA / WOE | 96 MiB `linux-cma` + `zte,woe-ext-desc-32b` + 32 MiB WOE 保留区，解决 ath12k `qmi dma allocation failed` |
| 2.5G PHY | `phy_25g` **不挂 `reset-gpios`**：内核复位 RTL8221B 会致 SerDes 读 `0xffff` / `-110`；上电复位即可稳定 link up |
| 网口 | 仅 `lan1` + `lan2`，禁用 `phy12/13` 与 port@2/@3；UCI `ge_ports` 改为 **2**，与 OMCI 一致 |
| GPON / BOSA I2C | 启用 `&pon_i2c`，绑定 `zte,pri-i2c` / `zte,gpon-i2c` / `zte,gpon-serdes-a0 = <0x55555555>`，使 DDM 与校准正常 |
| PON TX / OPSD | `txp-gpios = <&gpio0 6 GPIO_ACTIVE_HIGH>`、`opsd-gpios = <&gpio2 1 GPIO_ACTIVE_HIGH>`；`PON_BEN` 保留硬件门控；保留 `zte,defer-tx-until-configured` 防误发光 |

## 3. Wi-Fi 节能管理（LuCI「网络 → 无线电源与定时」）

- **深度关闭**：`wifi down` + `ath12k_pci unbind`，卸载固件与 WOE DMA 池；开启为 `bind + wifi up`，双 AP 秒起。
- **即时生效**：所有开关与定时设置提交后立即生效，无需「保存 / 应用」。
- **周历定时**：`/usr/libexec/wifipower-sched` 由 crond 每分钟检查，30 秒防抖；`/tmp/wifi-power.sched-off` 区分手动关闭与定时自动关闭；主开关关闭时定时停用。
- **校时与 5G 选项**：无 RTC/NTP，打开页面自动按浏览器校时；5G 可选 `149/EHT80`（非 DFS，秒起）或 `36/EHT160`（含 DFS）；`99-g1715v5-non-dfs` hotplug 在上游 `09-zte-ath12k-mac` 之后兜底，防止首次启动被覆盖。
- **状态刷新**：页面每 8 秒轮询，仅状态变化时重绘，不打断输入。

核心文件：`files/usr/bin/wifi-power`、`files/usr/libexec/wifipower-sched`、`files/etc/config/wifipower`、`files/usr/share/rpcd/ucode/luci.wifi-power`、`files/www/.../wifi-power-v24.js`（独立版本号避免静态缓存命中旧界面）、`preview/wifi-power-preview.html`（纯前端静态预览）。

## 4. 构建与刷写

- **DTS 校验**：`dts-check.yml` 拉取上游固定 ref 跑 `cpp + dtc` 真编译与板级不变量断言。
- **固件编译**：`build-g1715v5.yml` 手动触发，pin `fxfall/ZWRT@f12059a`，注入 DTS/profile/defconfig/`files/` 与 `ge_ports '2'`；产物含 `initramfs.itb`（内存试跑）、`sysupgrade.bin`、`SHA256SUMS.txt`。
- **流程**：先全量备份整片 `mtd0` 并校验 SHA256（`/tmp` 仅 15 MiB，勿 `dd > /tmp/xxx`）→ TFTP 加载 `initramfs.itb` 到 `0x81000000` 内存试跑（零 flash 写入）→ `sysupgrade -v -n` 持久化。
- **救援**：TTL `ttyAMA0,115200n8`（3.3V）；ZWRT U-Boot 启动头 5 秒监听 UDP `:37541`，发 `UBOOT:ABORT` 进 Web Failsafe。
- **sysupgrade 板名归一化**：镜像内 CONTROL 为 `sysupgrade-cmcc_g1715v5/`，而 `board_name` 为 `zte,g1715v5`；`files/lib/upgrade/zz-g1715v5-board-name.sh` 借 `include /lib/upgrade` 的字母序覆写 `zte_board_name()`，已在 `v2026.12.27` 实机验证并持久化生效（`valid=true`）。

## 5. 仓库结构

| 路径 | 说明 |
|---|---|
| `target/linux/zte/files/.../zx279133-cmcc-g1715v5.dts` | Linux DTS，零 `[TBD]` |
| `target/linux/zte/image/boards/community/cmcc_g1715v5.mk`、`configs/cmcc-g1715v5.defconfig` | 板级 profile 与单板 defconfig |
| `target/linux/zte/patches-7.3/900-pci-quirk-qcn9274-disable-shared-intx.patch` | QCN9274 共享 IRQ quirk（已实机验证消除 IRQ30） |
| `files/` | Wi-Fi 节能、RPC/LuCI、sysupgrade 板名归一化 overlay |
| `docs/g1715v5_GpioInfoTbl.txt`、`docs/release-notes-v2026.12.27.md`、`tools/gpio_tbl_dump*` | 原厂 22 条 GPIO 表、实机部署与验证记录、GPIO 导出工具（`/dev/ledkey_m` ioctl `0xb1`） |
| `.github/workflows/` | `dts-check.yml` 与 `build-g1715v5.yml` |

## 6. 验证状态与已知边界

**已持久化刷入并实机验证**：`v2026.12.27`（`ded6b92`，`sysupgrade.bin` SHA256 `221dc75a…`）经 `sysupgrade -v -n` 写入 `mtd6 kernel` + `mtd7 ubi` 并从 flash 启动；引导层已通过 ZWRT U-Boot Failsafe 双槽更新至 `v2026.12.27`（上游 `ba32ab61`）。Kernel 7.3.10，squashfs root + UBIFS overlay，无 panic / oops / deferred probe；LAN1 2.5G、LAN2 1G、GPON O1、双 AP、`radio1=149/EHT80`、新版中文页面与 Wi-Fi 深度 `off → on` 闭环均通过；RAM 阶段另覆盖 WPS/PON/LOS LED 与 BOSA DDM。IRQ30 共享中断经 `900-pci-quirk-qcn9274-disable-shared-intx.patch` + DTS `zte,disable-shared-intx` 修复，`/proc/interrupts` 不再注册该中断，深度开关全程无 `nobody cared`。详见 `docs/release-notes-v2026.12.27.md`。

**已知告警与边界**：
- `WOE stock REO8 start failed -16`、启动期 `hold=-110`、`invalid OTP board id 0x0`：非致命，不影响 WOE/Wi-Fi。
- PON TX 实际发光功率标定待确认（需光功率计与 OLT 配置）。

## 7. 许可

沿用上游 ZWRT / OpenWrt 的 GPL-2.0-only（DTS 为 `GPL-2.0-only OR BSD-2-Clause`），详见各文件 SPDX 头。
