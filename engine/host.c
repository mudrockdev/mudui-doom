// The functions Bun calls (see src/doom/engine.ts), and the log.
//
// Doom was written to own the whole program: it loops forever, prints to
// the terminal and calls exit() when it is done. Here it runs one frame per
// call instead. When it stops, with an error or because the player quit,
// host_stop() jumps back (longjmp) to the host function that was running,
// which returns, and the engine is marked as stopped.

#include <setjmp.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "doomdef.h"
#include "doomstat.h"
#include "d_event.h"
#include "d_main.h"
#include "m_argv.h"
#include "w_wad.h"
#include "host.h"

// Defined in our version of d_main.c (engine/doom.patch)
int D_RunFrame(void);

static jmp_buf host_jump;
// Whether host_jump belongs to a host function that is still running
static int host_jump_ready = 0;
static int host_status = HOST_NOT_STARTED;
static char host_message[1024];

// Command line arguments, added one by one before doom_start()
#define HOST_MAX_ARGUMENTS 256
static char *host_arguments[HOST_MAX_ARGUMENTS];
static int host_argument_count = 0;

// Text Doom printed, until the host takes it. If the host never takes it,
// the oldest half is dropped.
#define HOST_LOG_SIZE 65536
static char host_log_text[HOST_LOG_SIZE];
static int host_log_length = 0;
static char host_log_taken[HOST_LOG_SIZE];

void host_log(const char *text)
{
    int length = strlen(text);
    if (length >= HOST_LOG_SIZE / 2)
    {
        text += length - HOST_LOG_SIZE / 2 + 1;
        length = HOST_LOG_SIZE / 2 - 1;
    }
    if (host_log_length + length >= HOST_LOG_SIZE)
    {
        int keep = host_log_length / 2;
        memmove(host_log_text, host_log_text + host_log_length - keep, keep);
        host_log_length = keep;
    }
    memcpy(host_log_text + host_log_length, text, length);
    host_log_length += length;
    host_log_text[host_log_length] = 0;
}

void host_log_format(const char *format, va_list arguments)
{
    char text[4096];
    vsnprintf(text, sizeof(text), format, arguments);
    host_log(text);
}

int host_printf(const char *format, ...)
{
    va_list arguments;
    va_start(arguments, format);
    host_log_format(format, arguments);
    va_end(arguments);
    return 0;
}

// Writes to stdout and stderr go to the log; writes to files (the config,
// the debug file) go to the file.
int host_fprintf(FILE *stream, const char *format, ...)
{
    int written = 0;
    va_list arguments;
    va_start(arguments, format);
    if (stream == stdout || stream == stderr)
        host_log_format(format, arguments);
    else
        written = vfprintf(stream, format, arguments);
    va_end(arguments);
    return written;
}

void host_exit(int code)
{
    if (code == 0)
        host_stop(HOST_QUIT, "");
    else
        host_stop(HOST_ERROR, "Doom stopped (see the log for why)");
}

void host_stop(int status, const char *message)
{
    host_status = status;
    snprintf(host_message, sizeof(host_message), "%s", message);
    if (host_jump_ready)
        longjmp(host_jump, 1);
    // Not inside a host function: nothing to jump back to
    host_log("host_stop called outside the engine\n");
    abort();
}

// Runs code that can stop the engine. `result` is set by `code`.
#define HOST_GUARD(code)            \
    do                              \
    {                               \
        if (setjmp(host_jump) == 0) \
        {                           \
            host_jump_ready = 1;    \
            code;                   \
        }                           \
        host_jump_ready = 0;        \
    } while (0)

// A copy of a string, made with malloc.
//
// Not strdup: in code compiled by Bun's TinyCC, malloc and free are Bun's
// own allocator, but the C library's strdup allocates with the C library's.
// Freeing its strings with free() breaks the heap.
static char *host_copy_string(const char *text)
{
    size_t size = strlen(text) + 1;
    char *copy = malloc(size);
    if (copy)
        memcpy(copy, text, size);
    return copy;
}

// The API for Bun

void doom_add_argument(const char *argument)
{
    if (host_argument_count >= HOST_MAX_ARGUMENTS)
        return;
    if (host_argument_count == 0)
        host_arguments[host_argument_count++] = host_copy_string("doom");
    host_arguments[host_argument_count++] = host_copy_string(argument);
}

// Starts Doom and runs it up to the title screen (or the game, with -warp).
// Returns the status: HOST_RUNNING, or HOST_ERROR when it couldn't start.
int doom_start(void)
{
    if (host_status != HOST_NOT_STARTED)
        return host_status;
    if (host_argument_count == 0)
        host_arguments[host_argument_count++] = host_copy_string("doom");

    myargc = host_argument_count;
    myargv = host_arguments;
    host_status = HOST_RUNNING;
    HOST_GUARD(D_DoomMain());
    return host_status;
}

// Runs the tics that are due and draws a picture when any ran.
// Returns how many tics ran, or -1 when the engine has stopped.
int doom_frame(void)
{
    int tics = -1;
    if (host_status != HOST_RUNNING)
        return -1;
    HOST_GUARD(tics = D_RunFrame());
    return host_status == HOST_RUNNING ? tics : -1;
}

// type: 0 key down, 1 key up, 2 mouse, 3 joystick (Doom's evtype_t)
void doom_post_event(int type, int data1, int data2, int data3)
{
    event_t event;
    if (host_status != HOST_RUNNING)
        return;
    event.type = (evtype_t)type;
    event.data1 = data1;
    event.data2 = data2;
    event.data3 = data3;
    D_PostEvent(&event);
}

int doom_status(void)
{
    return host_status;
}

const char *doom_message(void)
{
    return host_message;
}

unsigned char *doom_pixels(void)
{
    return host_rgba;
}

int doom_frame_count(void)
{
    return host_frames;
}

// The text logged since the last call. It stays valid until the next call.
const char *doom_take_log(void)
{
    memcpy(host_log_taken, host_log_text, host_log_length + 1);
    host_log_length = 0;
    host_log_text[0] = 0;
    return host_log_taken;
}

// The sound effects of the next `frames` frames, as 16-bit stereo samples
// (left, right) at doom_sound_rate(). At most half a second at a time. The
// samples stay valid until the next call.
short *doom_mix_sound(int frames)
{
    if (host_status != HOST_RUNNING || frames <= 0)
        return NULL;
    return host_mix_sound(frames);
}

int doom_sound_rate(void)
{
    return HOST_SOUND_RATE;
}

// Run without holding the run key (G_BuildTiccmd in g_game.c)
int host_always_run = 0;

void doom_set_always_run(int on)
{
    host_always_run = on;
}

// For tests: time only moves when the host advances it
void doom_use_manual_clock(void)
{
    host_manual_clock = 1;
}

void doom_advance_clock(int tics)
{
    host_clock += tics;
}

// The current game: 0 shareware, 1 registered, 2 commercial (Doom II),
// 3 retail (Ultimate Doom), 4 unknown (Doom's GameMode_t)
int doom_game_mode(void)
{
    return gamemode;
}

// Gives back the memory and files the engine holds. The engine can't be
// used afterwards: the host compiles a fresh one to play again.
void doom_shutdown(void)
{
    int i, j;
    for (i = 0; i < numlumps; i++)
    {
        int handle = lumpinfo[i].handle;
        if (handle < 0)
            continue;
        // Many lumps share one file; close it once
        for (j = i + 1; j < numlumps; j++)
            if (lumpinfo[j].handle == handle)
                lumpinfo[j].handle = -1;
        close(handle);
        lumpinfo[i].handle = -1;
    }
    host_free_memory();
    for (i = 0; i < host_argument_count; i++)
        free(host_arguments[i]);
    host_argument_count = 0;
    if (host_status == HOST_RUNNING)
        host_status = HOST_QUIT;
}
