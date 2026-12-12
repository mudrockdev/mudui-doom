// The system layer: memory, time, errors and quitting.
// Replaces linuxdoom's i_system.c.

#include <stdarg.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#include "doomdef.h"
#include "m_misc.h"
#include "i_video.h"
#include "i_sound.h"
#include "d_net.h"
#include "g_game.h"
#include "i_system.h"
#include "host.h"

// The zone, Doom's own heap. linuxdoom used 6 MB, which is too small for
// many of the maps people made later.
int mb_used = 32;

static byte *zone_memory;
static byte *low_memory;

int host_manual_clock = 0;
int host_clock = 0;

void I_Tactile(int on, int off, int total)
{
}

ticcmd_t emptycmd;
ticcmd_t *I_BaseTiccmd(void)
{
    return &emptycmd;
}

int I_GetHeapSize(void)
{
    return mb_used * 1024 * 1024;
}

byte *I_ZoneBase(int *size)
{
    *size = mb_used * 1024 * 1024;
    zone_memory = (byte *)malloc(*size);
    if (!zone_memory)
        I_Error("Couldn't get %d MB of memory for the zone", mb_used);
    return zone_memory;
}

// Doom's tics, 35 a second, from a clock that never jumps
int I_GetTime(void)
{
    static long long start = -1;
    struct timespec now;
    long long nanoseconds;

    if (host_manual_clock)
        return host_clock;

    clock_gettime(CLOCK_MONOTONIC, &now);
    nanoseconds = (long long)now.tv_sec * 1000000000LL + now.tv_nsec;
    if (start < 0)
        start = nanoseconds;
    return (int)((nanoseconds - start) * TICRATE / 1000000000LL);
}

void I_Init(void)
{
    I_InitSound();
}

void I_Quit(void)
{
    M_SaveDefaults();
    host_stop(HOST_QUIT, "");
}

// Doom waits here, for example for three seconds after choosing to quit, so
// the goodbye sound can play. Waiting would freeze the app, so it doesn't,
// and the goodbye sound is cut off.
void I_WaitVBL(int count)
{
}

void I_BeginRead(void)
{
}

void I_EndRead(void)
{
}

// Only used for the screens
byte *I_AllocLow(int length)
{
    byte *memory = (byte *)calloc(1, length);
    if (!memory)
        I_Error("Couldn't get %d bytes of memory for the screens", length);
    low_memory = memory;
    return memory;
}

extern boolean demorecording;

void I_Error(char *error, ...)
{
    char message[1024];
    va_list arguments;

    va_start(arguments, error);
    vsnprintf(message, sizeof(message), error, arguments);
    va_end(arguments);

    // Doom's messages often start with a line break, for the DOS screen
    char *start = message;
    while (*start == '\n')
        start++;

    host_log("Error: ");
    host_log(start);
    host_log("\n");

    if (demorecording)
    {
        // Saving the demo can fail with an error too; stop recording first
        demorecording = false;
    }

    host_stop(HOST_ERROR, start);
}

void host_free_memory(void)
{
    free(zone_memory);
    zone_memory = NULL;
    free(low_memory);
    low_memory = NULL;
}
