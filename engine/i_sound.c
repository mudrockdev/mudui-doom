// The system layer for sound and music. For now the game is silent, so
// these do nothing. Replaces linuxdoom's i_sound.c.

#include <stdio.h>

#include "doomdef.h"
#include "sounds.h"
#include "w_wad.h"
#include "z_zone.h"
#include "i_sound.h"

// A setting in the config file, from linuxdoom's separate sound program
char *sndserver_filename = "sndserver";

// Stands in for sounds the WAD doesn't have (Doom II's, in Doom 1)
static unsigned char missing_sound[8];

// Loads every sound effect, like linuxdoom did. s_sound.c expects them
// loaded, and complains for each sound that isn't.
void I_InitSound(void)
{
    int i;
    for (i = 1; i < NUMSFX; i++)
    {
        sfxinfo_t *sfx = &S_sfx[i];
        if (sfx->link)
        {
            // Links point to sounds earlier in the list, loaded already
            sfx->data = sfx->link->data;
            sfx->lumpnum = sfx->link->lumpnum;
            continue;
        }
        sfx->lumpnum = I_GetSfxLumpNum(sfx);
        if (sfx->lumpnum >= 0)
            sfx->data = W_CacheLumpNum(sfx->lumpnum, PU_STATIC);
        else
            sfx->data = missing_sound;
    }
}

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
}

// The lump with a sound's samples, or -1 when the WAD doesn't have it
int I_GetSfxLumpNum(sfxinfo_t *sfx)
{
    char name[16];
    snprintf(name, sizeof(name), "ds%s", sfx->name);
    return W_CheckNumForName(name);
}

int I_StartSound(int id, int vol, int sep, int pitch, int priority)
{
    return id;
}

void I_StopSound(int handle)
{
}

int I_SoundIsPlaying(int handle)
{
    return 0;
}

void I_UpdateSoundParams(int handle, int vol, int sep, int pitch)
{
}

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
