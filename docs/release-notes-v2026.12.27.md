# ZTE/CMCC G1715V5 — ZWRT 实机部署与验证记录（v2026.12.27）

对应已发布的 Linux 侧 [`g1715v5-zwrt` v2026.12.27](https://github.com/JK-Lau/g1715v5-zwrt/releases/tag/v2026.12.27) 与引导层 [`g1715v5-uboot-build` v2026.12.27](https://github.com/JK-Lau/g1715v5-uboot-build/releases/tag/v2026.12.27)。以下结论均来自实机 flash 持久化运行验证。

## 1. 版本与产物校验

- Linux：提交 `ded6b92`，构建 `r38569+588-7e5ef9ddf2`，内核 `7.3.10`，`squashfs` root + UBIFS overlay。
- U-Boot：上游 `1948067484/zwrt-uboot` `ba32ab61`，启动横幅 `U-Boot 2026.10-gba32ab61bc5a-dirty`，Slot A/B 双槽一致。

| 产物 | 大小（字节） | SHA256 |
|---|---:|---|
| `zwrt-zte-zx279133-cmcc_g1715v5-squashfs-sysupgrade.bin` | 28,109,109 | `221dc75a4b833c6b97c138d59b05527c7b507c48f907cc21ea780790ee7bfa75` |
| `zwrt-zte-zx279133-cmcc_g1715v5-initramfs.itb` | 24,783,844 | `54a03e973f0c12c824cde1fe94f28b1f613de08a984eb6de2d919a61438f2930` |
| `u-boot-zwrt-g1715v5.uimg` | 236,608 | `0ec0e883e24818242eaef8e16b0c0112c5c4d77a0eb2716a8de833143a36f2d0` |
| `zwrt-uboot-install-g1715v5` | 925,600 | `4b4db03fe62aae52cac24ca56c66867bc7df9e49460615d35d35f4a04fd2f60f` |

## 2. Linux 侧持久化与功能验证

- `sysupgrade -v -n` 全程串口监控：`mtd6 kernel` 写入 FIT、`mtd7 ubi` 经 `ubiformat` 重建，围栏外分区未触碰；重启无 panic / oops / deferred probe。
- sysupgrade 板名归一化已固化生效：`files/lib/upgrade/zz-g1715v5-board-name.sh` 借 `include /lib/upgrade` 字母序覆写 `zte_board_name()` 返回 `cmcc_g1715v5`，与镜像 CONTROL 目录一致，不再需要临时补丁。
- 网络与业务：LAN1 2.5G、LAN2 1G link up（LAN2 无网线时为 `NO-CARRIER`）、GPON O1、QCN9274 双 AP；`radio1 = 149 / EHT80`（`iw` 实测 `channel 149 (5745 MHz), width: 80 MHz`）。
- Wi-Fi 节能与界面：`ubus call luci.wifi-power status` 返回 `power=on, driver_bound=true, ap_up=2, non_dfs_enabled=true`；中文页面 `wifi-power-v24.js` HTTP 200（21,971 B），8 秒状态轮询；深度 `off → on`（`wifi down` + `ath12k_pci unbind` → `bind` + `wifi up`）闭环可完整恢复双 AP。
- `99-g1715v5-non-dfs` hotplug 在上游 `09-zte-ath12k-mac` 之后兜底，防止首次启动 5G 信道被覆盖。

## 3. IRQ30 共享中断问题（已修复）

- 根因：ath12k 深度关闭时 `pci_disable_msi → pci_free_irq_vectors → pci_intx` 触发 ZTE PCIe 根端口 `1cf2:2205` 的 INTx 中断锁存/毛刺，共享 IRQ 30 的 `pcie_pme_irq` / `aer_irq` / `pcie_bwnotif_irq` 均未认领，报 `irq 30: nobody cared / Disabling IRQ #30`。此前清 AER 状态并屏蔽 Root Error Command correctable reporting 位的 A/B 验证无效。
- 修复：补丁 `target/linux/zte/patches-7.3/900-pci-quirk-qcn9274-disable-shared-intx.patch` 扩展上游 `quirk_mt7916_disable_intx`，为 `17cb:1109` 新增 fixup；DTS `&pcie0` 增加 `zte,disable-shared-intx`，命中后关闭 native AER/PME/bw notification 并强制 `PCI_COMMAND_INTX_DISABLE`。
- 实机验证：DTB `/soc/pcie@15200000/` 含该属性，`/proc/interrupts` 中原有的 `30: … PCIe PME, aerdrv, PCIe bwctrl` 共享中断行完全不再注册；`wifi-power off → on` 全程及延时 45 秒复查，`dmesg` 无 `nobody cared` / `Disabling IRQ #30` / panic / oops。

## 4. U-Boot 双槽更新与引导验证

- 原厂 Stage-1 / Stage-2 与 `zxboot` 保持不动。原厂 U-Boot 2021.01 CLI `run ub_a` 启动 Slot A 旧 ZWRT U-Boot `2026.10-gf4149f457661-dirty`，触发启动头 Failsafe（UDP `:37541` `UBOOT:ABORT` 或串口 Ctrl-C）后执行 `httpd`（`http://192.168.10.1`）。
- `POST /upload` 上传 `u-boot-zwrt-g1715v5.uimg`（`kind=UIMAGE-UBOOT`、`bundle_valid=true`），`POST /uboot-update` 以 `slot=both&confirm=0ec0e883&ip=192.168.1.1` 写入 → `slot_a_ok=true, slot_b_ok=true`（331 ms）。
- `POST /reboot` 后串口确认 `U-Boot 2026.10-gba32ab61bc5a-dirty`、`g1715v5 ZX279133 (..., EL3, mode=auto-directboot)` 生效，原厂 Stage-1/2 `CBC decrypt OK! / verify OK!` 完好，随后 chainload Linux `r38569+588-7e5ef9ddf2` 正常；`/dev/mtd0` 版本字符串已更新。
- 说明：当前内核将 `/dev/mtd0` 锁为只读且未打包 `mtd-rw`，因此 Linux 侧 `--flash` 不可用，引导槽更新统一走 ZWRT U-Boot Failsafe。安装器 `--check --force-board` 只读审计结果 `[CHECK PASS]`（3 MiB layout，Slot A `0x1c0000`、Slot B `0x220000`、Env `0x280000`）。

## 5. 备份、救援与已知边界

- 整片 256 MiB SPI-NAND 原厂备份 `mtd0_whole-flash.bin`（SHA256 `669f3e6cf5cda7fb94414c853733b97e4f3cd2be463c4b17450548b645b5c850`）已校验，作为终极救援镜像保留。
- 救援入口：TTL `ttyAMA0,115200n8`（3.3V）；ZWRT U-Boot 启动头 5 秒监听 UDP `:37541`，发 `UBOOT:ABORT` 进 Web Failsafe。
- 已知无害提示：`WOE stock REO8 start failed: -16`（随后 `WOE stock RX/TX ready`）、`hold=-110`、`invalid OTP board id 0x0, using DT dual-MAC fallback`、启动期 `clk_register: failed to get …`、`jffs2: NAND pages can be programmed once`；均不影响 WOE / Wi-Fi / SerDes 链路。
- 待确认项：PON TX 实际发光功率标定（需光功率计与 OLT 配置）。
