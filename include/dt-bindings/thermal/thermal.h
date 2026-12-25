/* SPDX-License-Identifier: GPL-2.0 OR BSD-2-Clause */
/*
 * Minimal dt-bindings/thermal/thermal.h subset for the lightweight dts-check
 * CI job (the real ZWRT build uses the full header from Linux 7.3.9).
 * Provides THERMAL_NO_LIMIT used by zx279133-xgpon-onu.dtsi.
 */
#ifndef _DT_BINDINGS_THERMAL_THERMAL_H
#define _DT_BINDINGS_THERMAL_THERMAL_H

#define THERMAL_NO_LIMIT	(-1)

#endif
