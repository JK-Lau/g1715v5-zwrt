/*
 * gpio_tbl_dump.c - dump bspdriver.ko's GpioInfoTbl on ZTE G1715V5
 *
 * Reverse-engineered from /kmodule/bspdriver.ko (135120 B):
 *   - char device /dev/ledkey_m (97:0), fops -> gpio_dev_ioctl @ .text+0x62a0
 *   - ioctl cmd low 8 bits must be in [0xa0..0xb7]; 56 bytes of arg are
 *     copied from user space with copy_from_user() before dispatch
 *   - dispatch via int16_t jump table at .rodata+0x164 (base .text+0x63d0)
 *   - cmdid 0xb1 -> .text+0x6550: walks current_board's GpioInfoTbl and
 *     printk()s the table to the kernel log:
 *       "name             |    num    |   gpio    |   valid"
 *       "%-20.20s    %-8.2d    %-8.2d    %-8.2d\n"
 *   - on G1715V5 the live table is g1715v5_GpioInfoTbl @ 0xffffffc010a9fff8,
 *     22 entries x 264 bytes (0x108)
 *
 * Read-only: no flash/NVRAM write, only a kernel log dump.
 * Output: dmesg | tail -40
 */
#include <fcntl.h>
#include <stdio.h>
#include <string.h>
#include <sys/ioctl.h>
#include <unistd.h>

#define LEDKEY_DEV     "/dev/ledkey_m"
#define GPIO_DUMP_CMD  0xb1u

int main(int argc, char **argv)
{
    unsigned char arg[64];
    int fd, rc;

    (void)argc;
    (void)argv;

    fd = open(LEDKEY_DEV, O_RDONLY);
    if (fd < 0) {
        perror("open " LEDKEY_DEV);
        return 1;
    }
    memset(arg, 0, sizeof(arg));
    rc = ioctl(fd, GPIO_DUMP_CMD, arg);
    printf("GPIO_TABLE_DUMP ioctl(0x%02x) rc=%d\n", GPIO_DUMP_CMD, rc);
    close(fd);
    return rc < 0 ? 1 : 0;
}
