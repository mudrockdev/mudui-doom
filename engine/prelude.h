// Included first in the single file that cc() compiles (see src/doom/engine.ts).
//
// Doom writes to the terminal with printf and fprintf, and quits with
// exit(). In a terminal app those would draw over the UI and close the whole
// app, so they are sent to the host instead (engine/host.c). The system
// headers come first, so their own declarations stay as they are.

#include <ctype.h>
#include <errno.h>
#include <fcntl.h>
#include <setjmp.h>
#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <time.h>
#include <unistd.h>

int host_printf(const char *format, ...);
int host_fprintf(FILE *stream, const char *format, ...);
void host_exit(int code);

#define printf host_printf
#define fprintf host_fprintf
#define exit host_exit
