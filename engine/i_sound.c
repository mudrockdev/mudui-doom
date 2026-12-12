// The system layer for sound and music. Replaces linuxdoom's i_sound.c.
//
// Sound effects are mixed here, but nothing plays them from C. The host
// asks for the mix with doom_mix_sound() (in engine/host.c) as time passes,
// and sends it to an audio player on the system. There is no music yet.

#include <stdio.h>
#include <string.h>

#include "doomdef.h"
#include "sounds.h"
#include "w_wad.h"
#include "z_zone.h"
#include "i_sound.h"
#include "host.h"

// A setting in the config file, from linuxdoom's separate sound program
char *sndserver_filename = "sndserver";

// Defined in s_sound.c, read from the config file ("snd_channels")
extern int numChannels;

// How many sounds can play at once. Doom's own channels (numChannels) must
// not be more than this.
#define SOUND_SLOTS 16

// linuxdoom's default of 3 channels cuts sounds off all the time. DOS Doom
// used 8.
#define SOUND_MIN_CHANNELS 8

// The biggest mix the host can ask for at once: half a second
#define SOUND_MAX_FRAMES (HOST_SOUND_RATE / 2)

// A sound effect's samples, found once when the game starts
typedef struct
{
    // 8-bit unsigned samples, or NULL when the WAD doesn't have the sound
    const unsigned char *samples;
    unsigned int length;
    // Samples a second, usually 11025
    unsigned int rate;
} sound_effect_t;

static sound_effect_t sound_effects[NUMSFX];

// A sound that is playing
typedef struct
{
    const sound_effect_t *effect;
    // Doom's number for the sound (sfx_pistol and so on), 0 when the slot is free
    int id;
    // Given to Doom to refer to this sound; changes each time the slot is used
    int handle;
    // Where the sound is, in samples, as 32.32 fixed point
    unsigned long long position;
    // How far to move for each sample of the output, as 32.32 fixed point
    unsigned long long step;
    // Volume of each side, 0 to 127
    int left;
    int right;
} sound_slot_t;

static sound_slot_t sound_slots[SOUND_SLOTS];
static int sound_handles = 0;

// The mix handed to the host: 16-bit stereo, left then right
static short sound_mix[SOUND_MAX_FRAMES * 2];

// Pitch as Doom gives it is 0 to 255, with 128 for the normal pitch. Each 64
// steps is an octave. This is 2^(1/64), the change for one step.
#define PITCH_STEP 1.0108892860517005

// Reads a little-endian number from a sound lump
static unsigned int read_number(const unsigned char *bytes, int size)
{
    unsigned int value = 0;
    int i;
    for (i = size - 1; i >= 0; i--)
        value = (value << 8) | bytes[i];
    return value;
}

// Finds the samples in a sound lump. The lump starts with a format number
// (3), the sample rate and the number of samples. DMX, the sound library of
// DOS Doom, skipped the first and last 16 samples, which are padding.
static void load_sound_effect(sound_effect_t *effect, int lump)
{
    const unsigned char *data;
    unsigned int size, length;

    effect->samples = NULL;
    if (lump < 0)
        return;
    size = W_LumpLength(lump);
    if (size < 8)
        return;
    data = W_CacheLumpNum(lump, PU_STATIC);
    if (read_number(data, 2) != 3)
        return;

    effect->rate = read_number(data + 2, 2);
    length = read_number(data + 4, 4);
    if (length > size - 8)
        length = size - 8;
    effect->samples = data + 8;
    if (length > 32)
    {
        effect->samples += 16;
        length -= 32;
    }
    effect->length = length;
    if (effect->rate == 0 || effect->length == 0)
        effect->samples = NULL;
}

// Stands in for sounds the WAD doesn't have (Doom II's, in Doom 1)
static unsigned char missing_sound[8];

// Loads every sound effect, like linuxdoom did. s_sound.c expects them
// loaded, and complains for each sound that isn't.
void I_InitSound(void)
{
    int i;
    memset(sound_slots, 0, sizeof(sound_slots));
    for (i = 1; i < NUMSFX; i++)
    {
        sfxinfo_t *sfx = &S_sfx[i];
        if (sfx->link)
        {
            // Links point to sounds earlier in the list, loaded already
            int linked = sfx->link - S_sfx;
            sfx->data = sfx->link->data;
            sfx->lumpnum = sfx->link->lumpnum;
            sound_effects[i] = sound_effects[linked];
            continue;
        }
        sfx->lumpnum = I_GetSfxLumpNum(sfx);
        load_sound_effect(&sound_effects[i], sfx->lumpnum);
        if (sfx->lumpnum >= 0)
            sfx->data = W_CacheLumpNum(sfx->lumpnum, PU_STATIC);
        else
            sfx->data = missing_sound;
    }
}

// Mixing happens when the host asks for it (doom_mix_sound)
void I_UpdateSound(void)
{
}

void I_SubmitSound(void)
{
}

void I_ShutdownSound(void)
{
}

void I_SetChannels(void)
{
    if (numChannels < SOUND_MIN_CHANNELS)
        numChannels = SOUND_MIN_CHANNELS;
    if (numChannels > SOUND_SLOTS)
        numChannels = SOUND_SLOTS;
}

// The lump with a sound's samples, or -1 when the WAD doesn't have it
int I_GetSfxLumpNum(sfxinfo_t *sfx)
{
    char name[16];
    snprintf(name, sizeof(name), "ds%s", sfx->name);
    return W_CheckNumForName(name);
}

static sound_slot_t *find_slot(int handle)
{
    sound_slot_t *slot;
    if (handle <= 0)
        return NULL;
    slot = &sound_slots[handle % SOUND_SLOTS];
    if (slot->id == 0 || slot->handle != handle)
        return NULL;
    return slot;
}

// Sets a sound's volume and stereo position, from Doom's volume (0 to 15)
// and separation (0 is left, 128 the middle, 255 right). The curve is
// linuxdoom's, without its off-by-one, so the middle is the same on both sides.
static void set_volume(sound_slot_t *slot, int volume, int separation)
{
    int level = volume * 127 / 15;
    int other = 256 - separation;
    if (level < 0)
        level = 0;
    if (level > 127)
        level = 127;
    slot->left = level - ((level * separation * separation) >> 16);
    slot->right = level - ((level * other * other) >> 16);
}

static void set_pitch(sound_slot_t *slot, int pitch)
{
    double speed = 1.0;
    int i;
    for (i = 128; i < pitch; i++)
        speed *= PITCH_STEP;
    for (i = 128; i > pitch; i--)
        speed /= PITCH_STEP;
    slot->step = (unsigned long long)(speed * slot->effect->rate /
                                      HOST_SOUND_RATE * 4294967296.0);
}

// Starts a sound and returns a handle for it. When every slot is in use,
// the oldest sound stops.
int I_StartSound(int id, int volume, int separation, int pitch, int priority)
{
    const sound_effect_t *effect;
    sound_slot_t *slot = NULL;
    int i;

    if (id <= 0 || id >= NUMSFX)
        return 0;
    effect = &sound_effects[id];
    if (!effect->samples)
        return 0;

    // From linuxdoom: these sounds repeat quickly, and would fill every slot
    if (id == sfx_sawup || id == sfx_sawidl || id == sfx_sawful ||
        id == sfx_sawhit || id == sfx_stnmov || id == sfx_pistol)
    {
        for (i = 0; i < SOUND_SLOTS; i++)
            if (sound_slots[i].id == id)
                sound_slots[i].id = 0;
    }

    for (i = 0; i < SOUND_SLOTS && !slot; i++)
        if (sound_slots[i].id == 0)
            slot = &sound_slots[i];
    if (!slot)
    {
        // Handles grow with each sound, so the smallest is the oldest
        slot = &sound_slots[0];
        for (i = 1; i < SOUND_SLOTS; i++)
            if (sound_slots[i].handle < slot->handle)
                slot = &sound_slots[i];
    }

    // A handle that leads back to the slot: handle % SOUND_SLOTS is its number
    sound_handles += SOUND_SLOTS;
    if (sound_handles > 0x3fffffff)
        sound_handles = SOUND_SLOTS;
    slot->handle = sound_handles + (int)(slot - sound_slots);
    slot->id = id;
    slot->effect = effect;
    slot->position = 0;
    set_volume(slot, volume, separation);
    set_pitch(slot, pitch);
    return slot->handle;
}

void I_StopSound(int handle)
{
    sound_slot_t *slot = find_slot(handle);
    if (slot)
        slot->id = 0;
}

int I_SoundIsPlaying(int handle)
{
    return find_slot(handle) != NULL;
}

void I_UpdateSoundParams(int handle, int volume, int separation, int pitch)
{
    sound_slot_t *slot = find_slot(handle);
    if (!slot)
        return;
    set_volume(slot, volume, separation);
    set_pitch(slot, pitch);
}

// Mixes the next `frames` frames of sound (at most half a second) and
// returns them: 16-bit stereo samples, left then right.
short *host_mix_sound(int frames)
{
    int i, s;
    if (frames > SOUND_MAX_FRAMES)
        frames = SOUND_MAX_FRAMES;
    for (i = 0; i < frames; i++)
    {
        int left = 0, right = 0;
        for (s = 0; s < SOUND_SLOTS; s++)
        {
            sound_slot_t *slot = &sound_slots[s];
            unsigned int index;
            int sample;
            if (slot->id == 0)
                continue;
            index = (unsigned int)(slot->position >> 32);
            if (index >= slot->effect->length)
            {
                slot->id = 0;
                continue;
            }
            // From 0 to 255, to -32768 to 32767 at full volume
            sample = ((int)slot->effect->samples[index] - 128) * 256;
            left += sample * slot->left / 127;
            right += sample * slot->right / 127;
            slot->position += slot->step;
        }
        if (left > 32767)
            left = 32767;
        if (left < -32768)
            left = -32768;
        if (right > 32767)
            right = 32767;
        if (right < -32768)
            right = -32768;
        sound_mix[i * 2] = (short)left;
        sound_mix[i * 2 + 1] = (short)right;
    }
    return sound_mix;
}

// Music: not yet

void I_InitMusic(void)
{
}

void I_ShutdownMusic(void)
{
}

void I_SetMusicVolume(int volume)
{
    snd_MusicVolume = volume;
}

void I_PauseSong(int handle)
{
}

void I_ResumeSong(int handle)
{
}

int I_RegisterSong(void *data)
{
    return 1;
}

void I_PlaySong(int handle, int looping)
{
}

void I_StopSong(int handle)
{
}

void I_UnRegisterSong(int handle)
{
}

int I_QrySongPlaying(int handle)
{
    return 0;
}
