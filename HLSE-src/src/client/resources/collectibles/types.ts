export type CollectibleType =
    | 'Revelio' | 'Flying' | 'Moth' | 'Brazier' | 'Statue' | 'DaedalianKey' | 'Demiguise' | 'Balloon'
    | 'Landing' | 'Merlin' | 'Astronomy' | 'AncientMagic' | 'Foe' | 'ButterflyChest' | 'VivariumChest'
    | 'MiscWandChest' | 'MiscConjChest' | 'ArithmancyChest' | 'DungeonChest' | 'CampChest' | 'FinishingTouchEnemy';

/** World object row a map-keyed Field Guide page has once collected (from a 100% reference save). */
export interface WorldObjectRow {
    id: string;
    uid: number;
    parent: number;
    state: number;
    name: string;
    level: string;
    x: number;
    y: number;
    z: number;
    rot: number;
}

export interface CatalogEntry {
    type: CollectibleType;
    /** Save key: CollectionDynamic ItemID, MapLocationID, MiscData DataName, puzzle GUID or loot id. */
    key: string;
    region: string;
    name: string;
    /** Index into GUIDE_VIDEOS and seconds into that video, when the location is known. */
    video?: number;
    time?: number;
    object?: WorldObjectRow;
    /** Page id written as PageSpawned/PageCollected rows, for the pages linked with certainty. */
    page?: string;
}

export type CollectibleStatus = 'found' | 'missing' | 'undetectable';

export interface CollectibleItem extends CatalogEntry {
    status: CollectibleStatus;
    /** True when this missing item can be marked as found by a verified recipe. */
    addable: boolean;
}
