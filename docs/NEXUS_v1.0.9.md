# Nexus Mods release notes — 1.0.9

Feature release: a Collectibles Finder in the editor. Everything else is unchanged from 1.0.8.

## Changes

- New editor page, Bulk Tools > Collectibles Finder. It reads all 699 collectibles from your save
  and shows what is found and what is missing, per type and region, with a "Missing only" filter.
- Where: opens the guide video at the right second (videos and locations from Legilimens by Malin001).
- Add: marks missing Field Guide pages as found (Revelio, flying pages, moth paintings, braziers and
  Levioso statues). Pages count in the Field Guide and leave the map. No XP or other rewards.
- Other types (Merlin Trials, Demiguise Moons, chests, Daedalian Keys and more) are listed only.
  Vivarium chests cannot be detected in saves.

## Scope and limitations

Still unsupported: character rename, completing Merlin Trials, Butterfly chests and the other
listed-only types, generic quest skipping, Gear edits beyond stored backpack Offense/Defense, and
write-back to WGS or Xbox cloud saves. ACCEPTANCE.md keeps the 1.0.7 evidence and limits.

## Use

Extract the entire package, run HogwartsLegacy-SaveEditor.exe and work on a copy of your saves.
The Oodle DLL is not bundled; READ-ME-FIRST.txt covers setup. Added pages are written when you
click Download, after the usual automatic backup.

## Testing disclosure

How "Add" writes each page type was taken from real in-game pickups. A save written by the editor,
with 10 pages added across four types, loaded in game, and the game's own re-save kept every change.
The brazier case was also checked against the in-game area page counter. Automated tests cover
reading, exact rows written, refusal of read-only types and rollback on error.
