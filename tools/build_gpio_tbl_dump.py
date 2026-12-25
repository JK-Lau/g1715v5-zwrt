#!/usr/bin/env python3
"""Build an aarch64 static ELF equivalent to gpio_tbl_dump.c without a cross-compiler.

The host has no aarch64 gcc/clang, and WSL is blocked by security policy, so we
emit the exact raw-syscall equivalent of gpio_tbl_dump.c:
    write(1, "=== GPIO_TABLE_DUMP_START ===\n", N)
    fd = openat(AT_FDCWD, "/dev/ledkey_m", O_RDONLY)
    ioctl(fd, 0xb1, buf[64])   # bspdriver.ko prints GpioInfoTbl via printk()
    write(1, "=== GPIO_TABLE_DUMP_END ===\n", N)
    exit(0)
"""
import struct
import sys
from capstone import Cs, CS_ARCH_ARM64, CS_MODE_ARM

BASE = 0x400000
ENTRY_OFF = 0x80

DEV_PATH = b"/dev/ledkey_m\0"
MSG_START = b"=== GPIO_TABLE_DUMP_START ===\n"
MSG_END = b"=== GPIO_TABLE_DUMP_END ===\n"


def adr(rd, target, pc):
    off = target - pc
    assert -(1 << 20) <= off < (1 << 20), hex(off)
    imm = off & 0xfffff
    return 0x10000000 | ((imm & 3) << 29) | (((imm >> 2) & 0x7ffff) << 5) | rd


def movz(rd, imm):
    assert 0 <= imm <= 0xffff
    return 0xd2800000 | (imm << 5) | rd


def movn(rd, imm):
    assert 0 <= imm <= 0xffff
    return 0x92800000 | (imm << 5) | rd


def mov_reg(rd, rm):
    return 0xaa000000 | (rm << 16) | (31 << 5) | rd


SVC = 0xd4000001

# Data layout starts right after the code block; fill in placeholders first.
# Code is 24 instructions = 96 bytes (0x60), from 0x80 to 0xe0.
code = []
data_off = ENTRY_OFF + 24 * 4
data_off = (data_off + 7) & ~7
off_dev = data_off
off_start = off_dev + len(DEV_PATH)
off_start = (off_start + 7) & ~7
off_end = off_start + len(MSG_START)
off_end = (off_end + 7) & ~7
off_buf = off_end + len(MSG_END)
off_buf = (off_buf + 7) & ~7
total_size = off_buf + 64

pc = BASE + ENTRY_OFF
ins = []


def emit(word, comment=""):
    global pc
    ins.append((pc, word, comment))
    pc += 4


# write(1, MSG_START, len)
emit(adr(1, BASE + off_start, pc), "adr x1, msg_start")
emit(movz(0, 1), "mov x0, #1 (stdout)")
emit(movz(2, len(MSG_START)), "mov x2, len(msg_start)")
emit(movz(8, 64), "mov x8, #64 (write)")
emit(SVC, "svc #0")

# fd = openat(AT_FDCWD, "/dev/ledkey_m", O_RDONLY)
emit(movn(0, 99), "mov x0, #-100 (AT_FDCWD)")
emit(adr(1, BASE + off_dev, pc), "adr x1, dev_path")
emit(movz(2, 0), "mov x2, #0 (O_RDONLY)")
emit(movz(8, 56), "mov x8, #56 (openat)")
emit(SVC, "svc #0")

# ioctl(fd, 0xb1, buf)
emit(mov_reg(19, 0), "mov x19, x0 (fd)")
emit(movz(1, 0xb1), "mov x1, #0xb1 (dump GpioInfoTbl)")
emit(adr(2, BASE + off_buf, pc), "adr x2, ioctl_buf")
emit(mov_reg(0, 19), "mov x0, x19 (fd)")
emit(movz(8, 29), "mov x8, #29 (ioctl)")
emit(SVC, "svc #0")

# write(1, MSG_END, len)
emit(adr(1, BASE + off_end, pc), "adr x1, msg_end")
emit(movz(0, 1), "mov x0, #1 (stdout)")
emit(movz(2, len(MSG_END)), "mov x2, len(msg_end)")
emit(movz(8, 64), "mov x8, #64 (write)")
emit(SVC, "svc #0")

# exit(0)
emit(movz(0, 0), "mov x0, #0")
emit(movz(8, 93), "mov x8, #93 (exit)")
emit(SVC, "svc #0")

assert len(ins) == 24
code = b"".join(struct.pack("<I", w) for _, w, _ in ins)

# ELF64 header
ehdr = bytearray(64)
ehdr[0:16] = b"\x7fELF\x02\x01\x01" + b"\x00" * 9
struct.pack_into("<HHIQQQIHHHHHH", ehdr, 0x10,
                 2,            # ET_EXEC
                 0xb7,         # EM_AARCH64
                 1,            # EV_CURRENT
                 BASE + ENTRY_OFF,
                 64,           # e_phoff
                 0,            # e_shoff
                 0,            # e_flags
                 64,           # e_ehsize
                 56,           # e_phentsize
                 1,            # e_phnum
                 0, 0, 0)

phdr = struct.pack("<IIQQQQQQ",
                   1,          # PT_LOAD
                   5,          # PF_R | PF_X
                   0,          # p_offset
                   BASE, BASE, # p_vaddr, p_paddr
                   total_size, total_size,
                   0x1000)

blob = bytearray(total_size)
blob[0:64] = ehdr
blob[64:120] = phdr
blob[ENTRY_OFF:ENTRY_OFF + len(code)] = code
blob[off_dev:off_dev + len(DEV_PATH)] = DEV_PATH
blob[off_start:off_start + len(MSG_START)] = MSG_START
blob[off_end:off_end + len(MSG_END)] = MSG_END

out = r"C:/Users/Lau/WorkBuddy/2026-12-25-19-27-59/g1715v5-uboot-build/artifacts/gpio_tbl_dump"
open(out, "wb").write(blob)

print("wrote", out, len(blob), "bytes")
print("entry", hex(BASE + ENTRY_OFF), "dev", hex(BASE + off_dev), "buf", hex(BASE + off_buf))
print("=== capstone verification ===")
md = Cs(CS_ARCH_ARM64, CS_MODE_ARM)
for a, w, c in ins:
    d = list(md.disasm(struct.pack("<I", w), a))
    assert len(d) == 1, (hex(a), hex(w), c)
    print(f"  {d[0].address:#08x}: {d[0].mnemonic:6s} {d[0].op_str:28s} ; {c}")
