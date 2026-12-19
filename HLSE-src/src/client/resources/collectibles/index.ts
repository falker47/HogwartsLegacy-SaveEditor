import type { Database } from 'sql.js';
import { CATALOG, GUIDE_VIDEOS } from './catalog';
import type { CatalogEntry, CollectibleItem, CollectibleType } from './types';

export type { CollectibleItem } from './types';
export { CATALOG, GUIDE_VIDEOS };

/** Display order: Field Guide pages first, as requested most on Nexus. */
export const COLLECTIBLE_TYPES: readonly { type: CollectibleType; label: string }[] = [
    { type: 'Revelio', label: 'Field Guide pages: Revelio' },
    { type: 'Flying', label: 'Field Guide pages: Flying' },
    { type: 'Moth', label: 'Field Guide pages: Moth paintings' },
    { type: 'Brazier', label: 'Field Guide pages: Braziers' },
    { type: 'Statue', label: 'Field Guide pages: Levioso statues' },
    { type: 'Merlin', label: 'Merlin Trials' },
    { type: 'Demiguise', label: 'Demiguise Moons' },
    { type: 'DaedalianKey', label: 'Daedalian Keys' },
    { type: 'Astronomy', label: 'Astronomy Tables' },
    { type: 'Balloon', label: 'Balloon Sets' },
    { type: 'Landing', label: 'Landing Platforms' },
    { type: 'AncientMagic', label: 'Ancient Magic Hotspots' },
    { type: 'Foe', label: 'Infamous Foes' },
    { type: 'ButterflyChest', label: 'Butterfly Chests' },
    { type: 'VivariumChest', label: 'Vivarium Chests' },
    { type: 'MiscWandChest', label: 'Collection Chests: wand handles' },
    { type: 'MiscConjChest', label: 'Collection Chests: conjurations' },
    { type: 'ArithmancyChest', label: 'Collection Chests: Arithmancy doors' },
    { type: 'DungeonChest', label: 'Collection Chests: dungeons' },
    { type: 'CampChest', label: 'Collection Chests: bandit camps' },
    { type: 'FinishingTouchEnemy', label: 'Finishing Touches enemies' }
];

/**
 * Types whose "mark as found" recipe was checked in game (19/12/2026): the area page count
 * follows the map state, the save reloads and re-saves, and the page cannot be taken twice.
 */
const ADDABLE = new Set<CollectibleType>(['Revelio', 'Flying', 'Moth', 'Brazier', 'Statue']);
const MAP_TYPES = new Set<CollectibleType>([
    'Flying', 'Moth', 'Brazier', 'Statue', 'Demiguise', 'Balloon', 'Landing', 'Astronomy', 'AncientMagic', 'Foe',
    'MiscWandChest', 'MiscConjChest', 'ArithmancyChest', 'DungeonChest', 'CampChest'
]);
const MAP_DONE = 11;

/** First column of a query, or null when its table or column is missing from this save. */
function column(db: Database, sql: string): string[] | null {
    try {
        const result = db.exec(sql);
        return result.length ? result[0].values.map(row => String(row[0])) : [];
    } catch {
        return null;
    }
}

/** Key → value from a two-column query, or null when the table or column is missing. */
function pairs(db: Database, sql: string): Map<string, string> | null {
    try {
        const result = db.exec(sql);
        return new Map(result.length ? result[0].values.map(([key, value]) => [String(key), String(value)]) : []);
    } catch {
        return null;
    }
}

const asSet = (list: string[] | null): ReadonlySet<string> | null => list && new Set(list);

/** Saved state per type: what counts as found, and what exists in a not-found state. */
function readState(db: Database) {
    const vivarium = column(db, 'SELECT LootGroup FROM LootDropComponentDynamic');
    const finishing = column(db, "SELECT OneOfEach FROM AchievementDynamic WHERE AchievementID = 'PFA_43'");
    return {
        map: pairs(db, 'SELECT MapLocationID, State FROM MapLocationDataDynamic'),
        revelio: pairs(db, "SELECT ItemID, ItemState FROM CollectionDynamic WHERE ItemID GLOB 'LORE_*'"),
        lists: {
            DaedalianKey: asSet(column(db, "SELECT DataName FROM MiscDataDynamic WHERE DataValue = '1'")),
            Merlin: asSet(column(db, 'SELECT SphinxPuzzleGUID FROM SphinxPuzzleDynamic WHERE EInteractiveState = 34')),
            ButterflyChest: asSet(column(db, 'SELECT UniqueID FROM EconomicExpiryDynamic')),
            // No Vivarium chest rows were seen in any checked save: without them the type stays undetectable.
            VivariumChest: vivarium && vivarium.some(group => /vivarium/i.test(group)) ? new Set(vivarium) : null,
            FinishingTouchEnemy: finishing && new Set((finishing[0] ?? '').split(',').map(key => key.trim()))
        } as Partial<Record<CollectibleType, ReadonlySet<string> | null>>
    };
}

/** found: null when undetectable; present: the save has the row this item's recipe changes. */
function statusOf(entry: CatalogEntry, state: ReturnType<typeof readState>): { found: boolean | null; present: boolean } {
    const keyed = MAP_TYPES.has(entry.type) ? { store: state.map, done: String(MAP_DONE) }
        : entry.type === 'Revelio' ? { store: state.revelio, done: 'Obtained' } : null;
    if (!keyed) {
        const list = state.lists[entry.type];
        return { found: list ? list.has(entry.key) : null, present: false };
    }
    if (!keyed.store) {
        return { found: null, present: false };
    }
    const value = keyed.store.get(entry.key);
    return { found: value === keyed.done, present: value !== undefined };
}

export function readCollectibles(db: Database): CollectibleItem[] {
    const state = readState(db);
    return CATALOG.map(entry => {
        const { found, present } = statusOf(entry, state);
        return {
            ...entry,
            status: found === null ? 'undetectable' : found ? 'found' : 'missing',
            addable: found === false && present && ADDABLE.has(entry.type)
        };
    });
}

type Statement = [sql: string, params: (string | number)[]];

function updateOrInsert(db: Database, update: Statement, insert: Statement): void {
    db.run(...update);
    if (db.getRowsModified() === 0) {
        db.run(...insert);
    }
}

/** The rows the game writes when the item is collected (checked against real captures). */
function markFound(db: Database, item: CollectibleItem): void {
    if (item.type === 'Revelio') {
        db.run("UPDATE CollectionDynamic SET ItemState = 'Obtained' WHERE ItemID = ?", [item.key]);
        return;
    }
    db.run('UPDATE MapLocationDataDynamic SET State = ? WHERE MapLocationID = ?', [MAP_DONE, item.key]);
    const o = item.object;
    if (o) {
        updateOrInsert(db,
            ['UPDATE WorldObjectDynamic SET EInteractiveState = ? WHERE WorldObjectUID = ?', [o.state, o.uid]],
            [`INSERT INTO WorldObjectDynamic (WorldObjectID, WorldObjectUID, ParentUID, EInteractiveState,
                ObjectName, LevelName, XPos, YPos, ZPos, ZRot) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [o.id, o.uid, o.parent, o.state, o.name, o.level, o.x, o.y, o.z, o.rot]]);
    }
    for (const name of item.page ? [`PageSpawned${item.page}`, `PageCollected${item.page}`] : []) {
        updateOrInsert(db,
            ["UPDATE MiscDataDynamic SET DataValue = '1' WHERE DataOwner = 'Player' AND DataName = ?", [name]],
            ["INSERT INTO MiscDataDynamic (DataOwner, DataName, DataValue) VALUES ('Player', ?, '1')", [name]]);
    }
}

/**
 * Mark the given missing items as found. Every key is validated before writing; the writes run
 * in one transaction and roll back on any error. Returns the number of items marked.
 */
export function addCollectibles(db: Database, keys: readonly string[]): number {
    const items = new Map(readCollectibles(db).map(item => [item.key, item]));
    const targets = [...new Set(keys)].map(key => {
        const item = items.get(key);
        if (!item) {
            throw new Error(`Unknown collectible: ${key}`);
        }
        if (!item.addable) {
            throw new Error(`${item.type} ${item.name} cannot be marked as found in this save.`);
        }
        return item;
    });
    if (!targets.length) {
        return 0;
    }
    db.run('BEGIN TRANSACTION');
    try {
        targets.forEach(item => markFound(db, item));
        db.run('COMMIT');
    } catch (error) {
        db.run('ROLLBACK');
        throw error;
    }
    return targets.length;
}
