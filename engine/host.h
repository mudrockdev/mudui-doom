// The link between the engine and the Bun host (engine/host.c).

#ifndef __HOST__
#define __HOST__

#include <stdarg.h>

// What the engine is doing, as returned by doom_status()
#define HOST_NOT_STARTED 0
#define HOST_RUNNING 1
// The player chose to quit
#define HOST_QUIT 2
// Doom stopped with an error; doom_message() says why
#define HOST_ERROR 3

// Adds text to the log the app reads with doom_take_log()
void host_log(const char *text);
void host_log_format(const char *format, va_list arguments);

// Stops the engine and jumps back to the host function that was called
void host_stop(int status, const char *message);

// The picture, as RGBA pixels (engine/i_video.c)
extern unsigned char host_rgba[];
extern int host_frames;

// Time in tics. With the manual clock (for tests) it only moves when the
// host says so (engine/i_system.c).
extern int host_manual_clock;
extern int host_clock;

// Sound effects are mixed at this rate, in frames (left and right) a second
#define HOST_SOUND_RATE 44100

// Mixes the next sound frames (engine/i_sound.c)
short *host_mix_sound(int frames);

// Memory to give back when the engine is shut down
void host_free_memory(void);

#endif
