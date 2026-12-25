# ZTE/CMCC ZXHN G1715V5 — ZWRT Linux 适配

针对 **中兴 ZXHN G1715V5**（中国移动定制 FTTR GPON ONU，ZX279133）的 ZWRT/OpenWrt Linux 侧板级适配仓库：设备树、板级 profile、defconfig、实机证据与 GPIO 提取工具。

> 配套引导层仓库：[`JK-Lau/g1715v5-uboot-build`](https://github.com/JK-Lau/g1715v5-uboot-build)（ZWRT U-Boot 自动编译与安装器）。本仓库只负责 **Linux 侧**，两者职责分离。

---

## 1. 硬件基线（均由实机只读核验）

| 项目 | 实测值 |
|---|---|
| SoC | ZTE ZX279133，双 Cortex-A53 @ 1 GHz，512 MiB DDR3 |
| 引导 | 原厂 Stage-1（CBC 解密/验签）→ U-Boot 2021.01 → `zxboot`；EL3 Secure Monitor `patch=9ff70000` |
| SPI-NAND | S35ML02G300 256 MiB，128 KiB 擦除块 / 2 KiB 页 / 128 B OOB，0 坏块 |
| PON | **仅 GPON**（`pon mode UP_WAN_GPON 64`、GN25L95 1.25–3.1 Gbps）；不支持 XG-PON / XGS-PON / 10G-EPON |
| 光模块 | GN25L95（Semtech GPON ONU Combo：突发模式激光驱动 + 限幅放大器，QFN-28，带 DDM 与 rogue ONU 告警）；校准数据在尾区 `GN25L95_datas` |
| 以太网 | **1× 2.5GbE LAN1**（XMAC0/XPCS0/UNI-SerDes + RTL8226B @ MDIO0 addr 1）+ **1× 1GbE LAN2**（内置 GE PHY `0xb`）；`0xc/0xd` 未引出 |
| Wi-Fi 7 | Qualcomm QCN9274（PCI ID `17cb:1109`）@ PCIe0，ath12k |
| USB | **无**（`usb2` / `usb3` 均显式禁用，覆盖上游 `xgpon-onu.dtsi` 的 `usb3=okay`） |
| 按键 | 2 个独立按键：RESET = `gpio0.0`（低有效，TTL 实测确认）、WPS = `gpio1.21`（低有效，来自原厂 GPIO 表） |
| LED | 无 LAN / 电源灯；`LED_PON = gpio0.27`（低有效）、`LED_LOS = gpio0.26`（高有效） |
| VID | `vid=93` = `0x5d`，`board_info_name = "G1715V5"` |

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
| `.github/workflows/dts-check.yml` | 拉取上游固定 ref，跑 `cpp + dtc` 编译与板级不变量校验 |
| `.github/workflows/build-g1715v5.yml` | pin `fxfall/ZWRT@f12059a`，注入本仓库适配文件并编译固件 |

上游 `fxfall/ZWRT` 的 `community/*.mk`、`zte/*.dts` 为通配自动加载，因此无需修改上游 `Config.in` 或公共 `.mk` 注册文件。

---

## 3. 构建

### DTS 校验
```bash
# 推送到 main 自动触发 dts-check.yml，或手动：
gh workflow run dts-check.yml
```
校验内容：上游头文件 + `cpp`/`dtc` 真编译，以及 compatible / `vid=93` / 分区与 `0x0f500000` 围栏 / 无 USB / 按键 LED / PHY 复位 / PON TX defer 等不变量。

### 固件编译
在 GitHub Actions 手动触发 **Build ZWRT for ZTE/CMCC G1715V5**（`workflow_dispatch`）。产物 `ZWRT-G1715V5-fxfall` 包含独立 `initramfs.itb`（便于先经 TFTP/TTL 内存试跑）与 `sysupgrade.bin`，附 `SHA256SUMS.txt`。

上游 pin 在 `fxfall/ZWRT` commit `f12059ad47530a5c5143e840709e780cfb5a37b4`（ZFP V4.0 / Linux 7.3.9），为了保证可复现；升级上游时需重新核验内核补丁栈（workflow 已内置 0-offset / 0-fuzz 检查）。

---

## 4. 刷写与安全边界

1. **先做全量备份**：在原厂系统下流式导出整片 `mtd0`（256 MiB）并校验 SHA256；设备 `/tmp` 仅 15 MiB tmpfs，切勿 `dd > /tmp/xxx` 大分区。
2. **先上引导层**：用 `g1715v5-uboot-build` 的安装器 `--check`（纯只读），通过后再 `--flash --ip <你的网段>`，保留原厂 Stage-1/2 与 `zxboot` 兜底。
3. **内存试跑**：ZWRT U-Boot 下可用 TFTP 加载 `initramfs.itb` 到 `0x81000000` 验证，零 flash 写入。
4. **救援路径**：ZWRT U-Boot 启动头 5 秒监听 UDP `:37541`，发 `UBOOT:ABORT` 可进 Web Failsafe（`http://192.168.x.1`）；另有 TTL UART `ttyAMA0,115200n8`（3.3V）。
5. **PON TX 保持未启用**：DTS 中 `&pon_port` 保留 `zte,defer-tx-until-configured`，未填写 `PON_BEN` / `OP_TXPOWER_ON` 极性——光口使能需光功率计实测后再开，避免误发光（rogue ONU）。

---

## 5. 证据来源与已知边界

- **实机只读探测**：`/proc` / `/sys` / 原厂 env / OEM 分区镜像 / BusyBox 工具；TTL 抓到完整原厂启动链。
- **TTL 内存探针**：`u-boot-zwrt-g1715v5-probe-ro.uimg` 经 TFTP 加载到 `0x81000000` 运行 `zwrtprobe` / `zwrtkey` / `zwrtnet`，确认 SSP0 未启用、2.5G PHY RTL8226B @ MDIO0 0/1、仅 `0xb` link up、RESET = GPIO0。
- **私有驱动逆向**：`bspdriver.ko` 的 `/dev/ledkey_m` ioctl `0xb1` 导出运行时 `g1715v5_GpioInfoTbl`（22 条 × 264 B），补齐 WPS、LED、PHY_RST、PON/BOB 等全部引脚。
- **仍需实机验证**：PON TX/BOSA I2C 的精确使能与光功率标定；WPS 在 Linux `gpio-keys` 下的实际行为（ZWRT U-Boot 的 DI 监测未观测到跳变，可能需方向/mux 配置）。

---

## 6. 许可

DTS 与板级配置沿用上游 ZWRT / OpenWrt 的 GPL-2.0-only（DTS 文件为 `GPL-2.0-only OR BSD-2-Clause`），详见各文件 SPDX 头。
