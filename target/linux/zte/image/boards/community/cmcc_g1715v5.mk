# SPDX-License-Identifier: GPL-2.0-only
#
# ZTE/CMCC ZXHN G1715V5 (China Mobile FTTR GPON ONU, vid=93 / 0x5d):
#  - ZX279133 dual Cortex-A53, 512 MiB DDR, 256 MiB SPI-NAND
#    (S35ML02G300, 128 KiB erase / 2 KiB page / 128 B OOB, 0 bad blocks).
#  - Ethernet: 1x 2.5GbE lan1 (XMAC0/XPCS0/UNI-SerDes + RTL8226B C45 at
#    MDIO0 addr 1, PHY_RST = gpio0.16 active-low) + 1x 1GbE lan2
#    (internal GE PHY 0xb / phy11). phy12/phy13 are disabled.
#  - Wi-Fi 7: Qualcomm QCN9274 (PCI ID 17cb:1109) on PCIe0 via ath12k.
#  - No USB ports, no LAN/power LEDs; PON (gpio0.27 low) + LOS (gpio0.26 high)
#    status LEDs, RESET (gpio0.0 low) + WPS (gpio1.21 low) buttons.
#  - Flash layout: 23 MiB stock RO head (u-boot..middle), 16 MiB raw FIT
#    kernel @ 0x01700000, 206 MiB shared dynamic UBI @ 0x02700000 ending
#    at 0x0f500000 (U-Boot fence protects GN25L95 optical calibration and
#    tail BBT), 1 MiB GN25L95_datas RO @ 0x0f500000.
#
# Auto-loaded by target/linux/zte/image/Makefile via community/*.mk wildcard;
# no edits to upstream Config.in or .mk registration files are needed.

define Device/cmcc_g1715v5
  $(Device/zte-xgpon-onu-nand-ubi)
  DEVICE_VENDOR := ZTE/CMCC
  DEVICE_MODEL := ZXHN G1715V5
  DEVICE_DTS := zx279133-cmcc-g1715v5
  KERNEL_SIZE := 16384k
  DEVICE_PACKAGES += \
	kmod-ath12k ath12k-firmware-qcn9274 wpad-openssl \
	$(ZTE_WIFI_MESH_PACKAGES)
  SUPPORTED_DEVICES := zte,g1715v5 zte,zxhn-g1715v5 zte,zx279133-g1715v5
endef
TARGET_DEVICES += cmcc_g1715v5
