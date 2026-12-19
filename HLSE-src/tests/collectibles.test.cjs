const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const initSqlJs = require('sql.js');

// Runs the production collectibles module against synthetic databases that model only the
// inspected schemas; no real save data.
function load(relative, cache = new Map()) {
    const file = path.resolve(__dirname, '../src/client/resources/collectibles', relative);
    if (cache.has(file)) return cache.get(file);
    const code = ts.transpileModule(readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText;
    const module = { exports: {} };
    cache.set(file, module.exports);
    const localRequire = name => (name.startsWith('.') ? load(name.replace(/^\.\//, '') + '.ts', cache) : require(name));
    new Function('require', 'module', 'exports', code)(localRequire, module, module.exports);
    return module.exports;
}
const { CATALOG, GUIDE_VIDEOS, COLLECTIBLE_TYPES, readCollectibles, addCollectibles } = load('index.ts');
const first = (type, test = () => true) => CATALOG.find(entry => entry.type === type && test(entry));

const revelio = first('Revelio');
const flying = first('Flying');
const brazier = first('Brazier', entry => entry.page);
const statue = first('Statue', entry => !entry.page);
const merlin = first('Merlin');

async function fixture() {
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    db.run(`
        CREATE TABLE MapLocationDataDynamic(MapLocationID TEXT PRIMARY KEY, State INTEGER);
        CREATE TABLE CollectionDynamic(CategoryID TEXT, ItemID TEXT, ItemState TEXT);
        CREATE TABLE MiscDataDynamic(DataOwner TEXT, DataName TEXT, DataValue TEXT, PRIMARY KEY(DataOwner, DataName));
        CREATE TABLE WorldObjectDynamic(WorldObjectID TEXT, WorldObjectUID INTEGER PRIMARY KEY, ParentUID INTEGER,
            EInteractiveState INTEGER, ObjectName TEXT, LevelName TEXT, XPos REAL, YPos REAL, ZPos REAL, ZRot REAL);
        CREATE TABLE SphinxPuzzleDynamic(SphinxPuzzleGUID TEXT, EInteractiveState INTEGER);
    `);
    db.run('INSERT INTO CollectionDynamic VALUES (?, ?, ?)', ['Exploration', revelio.key, 'Unknown']);
    for (const entry of [flying, brazier, statue]) {
        db.run('INSERT INTO MapLocationDataDynamic VALUES (?, 3)', [entry.key]);
    }
    // The brazier's row exists unsolved; the statue's row is absent, as in a never-visited area.
    const o = brazier.object;
    db.run('INSERT INTO WorldObjectDynamic VALUES (?, ?, ?, 33, ?, ?, ?, ?, ?, ?)',
        [o.id, o.uid, o.parent, o.name, o.level, o.x, o.y, o.z, o.rot]);
    db.run('INSERT INTO SphinxPuzzleDynamic VALUES (?, 34)', [merlin.key]);
    return db;
}

const byKey = db => new Map(readCollectibles(db).map(item => [item.key, item]));
const dump = db => db.export().toString();

test('catalog covers the 699 Legilimens collectibles with unique keys and valid videos', () => {
    assert.equal(CATALOG.length, 699);
    assert.equal(new Set(CATALOG.map(entry => `${entry.type}:${entry.key}`)).size, 699);
    assert.deepEqual(new Set(CATALOG.map(entry => entry.type)), new Set(COLLECTIBLE_TYPES.map(info => info.type)));
    for (const entry of CATALOG) {
        if (entry.video !== undefined) {
            assert.match(GUIDE_VIDEOS[entry.video], /^[A-Za-z0-9_-]{11}$/);
            assert.ok(Number.isInteger(entry.time) && entry.time >= 0);
        }
    }
    const pages = CATALOG.filter(entry => ['Flying', 'Moth', 'Brazier', 'Statue'].includes(entry.type));
    assert.ok(pages.every(entry => entry.object && entry.key.startsWith('Collect_')));
    assert.equal(CATALOG.filter(entry => entry.page).length, 8);
});

test('reads found, missing and undetectable items per type', async () => {
    const db = await fixture();
    const items = byKey(db);
    assert.equal(items.get(revelio.key).status, 'missing');
    assert.equal(items.get(flying.key).status, 'missing');
    assert.equal(items.get(merlin.key).status, 'found');
    assert.ok(items.get(revelio.key).addable && items.get(statue.key).addable);
    assert.equal(items.get(merlin.key).addable, false);
    // Map points absent from this save and tables absent from it are never addable.
    assert.equal(items.get(first('Moth').key).addable, false);
    assert.equal(items.get(first('DaedalianKey').key).status, 'missing');
    for (const type of ['ButterflyChest', 'VivariumChest', 'FinishingTouchEnemy']) {
        assert.equal(items.get(first(type).key).status, 'undetectable');
    }
});

test('adding writes exactly the recipe rows', async () => {
    const db = await fixture();
    assert.equal(addCollectibles(db, [revelio.key, flying.key, brazier.key, statue.key]), 4);
    const items = byKey(db);
    for (const entry of [revelio, flying, brazier, statue]) {
        assert.equal(items.get(entry.key).status, 'found');
    }
    const states = Object.fromEntries(db.exec('SELECT WorldObjectUID, EInteractiveState FROM WorldObjectDynamic')[0].values);
    assert.deepEqual(states, {
        [brazier.object.uid]: brazier.object.state,
        [statue.object.uid]: statue.object.state,
        [flying.object.uid]: flying.object.state
    });
    assert.deepEqual(db.exec('SELECT DataName, DataValue FROM MiscDataDynamic ORDER BY DataName')[0].values, [
        [`PageCollected${brazier.page}`, '1'], [`PageSpawned${brazier.page}`, '1']
    ]);
    assert.equal(db.exec("SELECT COUNT(*) FROM MapLocationDataDynamic WHERE State = 11")[0].values[0][0], 3);
});

test('refuses unknown or read-only items without changing the save', async () => {
    const db = await fixture();
    const before = dump(db);
    assert.throws(() => addCollectibles(db, ['nope']), /Unknown collectible/);
    assert.throws(() => addCollectibles(db, [flying.key, merlin.key]), /cannot be marked/);
    assert.equal(dump(db), before);
});

test('rolls back every write when one fails', async () => {
    const db = await fixture();
    db.run(`CREATE TRIGGER fail BEFORE INSERT ON WorldObjectDynamic BEGIN SELECT RAISE(ABORT, 'boom'); END`);
    const before = dump(db);
    assert.throws(() => addCollectibles(db, [revelio.key, statue.key]), /boom/);
    assert.equal(dump(db), before);
});
