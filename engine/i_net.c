// The system layer for the network. The game is single player for now, so
// this sets up a game with one player on one computer.
// Replaces linuxdoom's i_net.c.

#include <string.h>

#include "doomdef.h"
#include "doomstat.h"
#include "d_net.h"
#include "i_net.h"

static doomcom_t single_player;

void I_InitNetwork(void)
{
    memset(&single_player, 0, sizeof(single_player));
    doomcom = &single_player;

    doomcom->id = DOOMCOM_ID;
    doomcom->ticdup = 1;
    doomcom->extratics = 0;
    doomcom->numnodes = 1;
    doomcom->numplayers = 1;
    doomcom->consoleplayer = 0;
    doomcom->deathmatch = false;

    netgame = false;
}

void I_NetCmd(void)
{
}
