# Nexus Mods release notes — 1.0.8

Maintenance release with one editor fix. Everything else is unchanged from 1.0.7.

## Changes

- Bulk Tools > Unlock Abilities now also unlocks spells, gear, traits, transfiguration and fast travel
  entries that the save already stores as locked. Before, it only added missing entries.

## Scope and limitations

Still unsupported: character rename, Merlin Trials and Butterfly chest completion, generic quest
skipping, Gear edits beyond stored backpack Offense/Defense, and write-back to WGS or Xbox cloud saves.
ACCEPTANCE.md keeps the 1.0.7 evidence and limits.

## Use

Extract the entire package, run HogwartsLegacy-SaveEditor.exe and work on a copy of your saves.
The Oodle DLL is not bundled; READ-ME-FIRST.txt covers setup.

## Testing disclosure

A regression test covers the fix. On in-memory copies of three real saves, Unlock Abilities left the
lock and map tables unchanged, as before; with one entry per list forced to locked, all five lists were
unlocked. Not tested in game: none of the three saves contained such a locked entry.
