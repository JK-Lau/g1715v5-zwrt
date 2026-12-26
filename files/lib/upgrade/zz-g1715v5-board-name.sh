#!/bin/sh
# SPDX-License-Identifier: GPL-2.0-only
# G1715V5 sysupgrade compatibility:
# The generated sysupgrade-tar uses the board profile directory
# "sysupgrade-cmcc_g1715v5/", while `ubus system board` reports
# board_name="zte,g1715v5". Upstream /lib/upgrade/platform.sh builds the
# CONTROL path directly from zte_board_name(), so a standard kernel + ubi
# (squashfs root) sysupgrade fails with "invalid sysupgrade file".
# Loaded last by `include /lib/upgrade` (ls order: zz-* > tar.sh) and overrides
# zte_board_name() without patching the 54 KiB upstream platform.sh.
zte_board_name() {
	echo "cmcc_g1715v5"
}
