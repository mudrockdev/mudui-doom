// The system layer for video: Doom draws 256-color pictures into
// screens[0], and this turns them into RGBA pixels for the host.
// Replaces linuxdoom's i_video.c, which drew to an X11 window.

#include <string.h>

#include "doomdef.h"
#include "doomstat.h"
#include "i_system.h"
#include "v_video.h"
#include "i_video.h"
#include "host.h"

unsigned char host_rgba[SCREENWIDTH * SCREENHEIGHT * 4];
// Counts the pictures Doom has finished, so the host knows when there is a new one
int host_frames = 0;

// The current palette, as RGBA
static unsigned char palette_rgba[256 * 4];

void I_InitGraphics(void)
{
}

void I_ShutdownGraphics(void)
{
}

void I_StartFrame(void)
{
}

// Events come from the host through doom_post_event, not from here
void I_StartTic(void)
{
}

void I_UpdateNoBlit(void)
{
}

void I_FinishUpdate(void)
{
    byte *source = screens[0];
    unsigned char *target = host_rgba;
    int i;

    for (i = 0; i < SCREENWIDTH * SCREENHEIGHT; i++)
    {
        memcpy(target, &palette_rgba[source[i] * 4], 4);
        target += 4;
    }
    host_frames++;
}

void I_ReadScreen(byte *scr)
{
    memcpy(scr, screens[0], SCREENWIDTH * SCREENHEIGHT);
}

// palette: 256 colors of 3 bytes (red, green, blue)
void I_SetPalette(byte *palette)
{
    int i;
    for (i = 0; i < 256; i++)
    {
        palette_rgba[i * 4 + 0] = gammatable[usegamma][*palette++];
        palette_rgba[i * 4 + 1] = gammatable[usegamma][*palette++];
        palette_rgba[i * 4 + 2] = gammatable[usegamma][*palette++];
        palette_rgba[i * 4 + 3] = 255;
    }
}
