import AppStateRA from '../resources/appState';
import { GearItem, GearStatEdit, LockState, PlayerData, PlayerResource } from '../interfaces';
import { FastTravelLocks, TransFigurationLocks, SpellLocks, GearLocks, TraitLocks } from '../resources/lists';
import type { CollectibleItem } from '../resources/collectibles';

class SaveGameManager {
    async getPlayerResourceInventory(): Promise<PlayerResource[]> {
        if (!AppStateRA.saveGameDB) {
            return [];
        }

        return AppStateRA.saveGameDB.getPlayerResources();
    }

    async getPlayerCombatResourceInventory(): Promise<PlayerResource[]> {
        if (!AppStateRA.saveGameDB) {
            return [];
        }

        return AppStateRA.saveGameDB.getPlayerCombatResources();
    }

    async getPlayerMissionResources(): Promise<PlayerResource[]> {
        if (!AppStateRA.saveGameDB) {
            return [];
        }

        return AppStateRA.saveGameDB.getPlayerMissionResources();
    }

    async getPlayerPerks(): Promise<string[]> {
        if (!AppStateRA.saveGameDB) {
            return [];
        }

        return AppStateRA.saveGameDB.getPlayerPerks();
    }

    async deletePerk(perkName: string): Promise<void> {
        if (!AppStateRA.saveGameDB) {
            return;
        }

        return AppStateRA.saveGameDB.deletePlayerPerk(perkName);
    }

    async modifyPlayerData(playerData: Partial<PlayerData>): Promise<void> {
        if (!AppStateRA.saveGameDB) {
            throw new Error('Load a save before applying Player changes.');
        }
        await AppStateRA.saveGameDB.modifyPlayerData(playerData);
    }

    async modifyPlayerResource(playerResource: PlayerResource): Promise<void> {
        if (!AppStateRA.saveGameDB) {
            return;
        }

        return AppStateRA.saveGameDB.modifyPlayerResource(playerResource);
    }

    async getPlayerData(): Promise<PlayerData> {
        if (!AppStateRA.saveGameDB) {
            return {
                FirstName: '',
                LastName: '',
                House: '',
                Exp: '',
                Level: '',
                PerkPoints: '',
                BaseInventoryCapacity: ''
            };
        }

        return AppStateRA.saveGameDB.getPlayerData();
    }

    getDatabase(secondary = false): Uint8Array {
        if (!AppStateRA.saveGameData) {
            return new Uint8Array(0);
        }
        if (secondary) {
            return AppStateRA.saveGameData.secondaryDB;
        }
        return AppStateRA.saveGameData.primaryDB;
    }

    async generateSaveFile(db1: Uint8Array | null = null, db2: Uint8Array | null = null): Promise<Uint8Array> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return new Uint8Array(0);
        }

        db1 = db1 ? db1 : await AppStateRA.saveGameDB.getDBBytes();
        db2 = db2 ? db2 : AppStateRA.saveGameData.secondaryDB;

        return AppStateRA.saveGameData.generateSaveFile(db1, db2);
    }

    async unlockFastTravelPoints(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return;
        }
        for (const lockItem of FastTravelLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.insertUpdateLockItem(lockItem.LockID, 0);
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.insertUpdateMapItem(lockItem.LockID);
        }
    }

    async unlockTransfigurationItems(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return;
        }
        for (const lockItem of TransFigurationLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.insertUpdateLockItem(lockItem.LockID, 0);
        }
    }

    async unlockSpells(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return;
        }
        for (const lockItem of SpellLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.insertUpdateLockItem(lockItem.LockID, 0);
        }
    }

    async unlockGear(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return;
        }
        for (const lockItem of GearLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.insertUpdateLockItem(lockItem.LockID, 0);
        }
    }

    async unlockTraits(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return;
        }
        for (const lockItem of TraitLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.insertUpdateLockItem(lockItem.LockID, 0);
        }
    }

    async getPlayerGearInventory(): Promise<GearItem[]> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return [];
        }
        return AppStateRA.saveGameDB.getPlayerGearInventory();
    }

    async updateGearItem(item : GearStatEdit) : Promise<void>
    {
        return this.updateGearItems([ item ]);
    }

    async updateGearItems(items : GearStatEdit[]) : Promise<void>
    {
        if(!AppStateRA.saveGameData || !AppStateRA.saveGameDB)
        {
            throw new Error('Load a save before editing gear.');
        }
        return AppStateRA.saveGameDB.updateGearItems(items);
    }

    async getSpellLocks(): Promise<LockState[]> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return [];
        }
        return AppStateRA.saveGameDB.getLockStates(SpellLocks);
    }

    async getFastTravelLocks(): Promise<LockState[]> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return [];
        }
        return AppStateRA.saveGameDB.getLockStates(FastTravelLocks);
    }

    async getGearLocks(): Promise<LockState[]> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return [];
        }
        return AppStateRA.saveGameDB.getLockStates(GearLocks);
    }

    async getTraitLocks(): Promise<LockState[]> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return [];
        }
        return AppStateRA.saveGameDB.getLockStates(TraitLocks);
    }

    async getTransfigurationLocks(): Promise<LockState[]> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return [];
        }
        return AppStateRA.saveGameDB.getLockStates(TransFigurationLocks);
    }

    async updateLockState(lockItem: LockState): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return;
        }
        return AppStateRA.saveGameDB.updateLockState(lockItem);
    }

    async updateLockStateMap(lockItem: LockState): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return;
        }
        await AppStateRA.saveGameDB.updateLockState(lockItem);
        await AppStateRA.saveGameDB.insertUpdateMapItem(
            lockItem.LockID,
            lockItem.LockValue === '1' ? 8 : 9
        );
    }

    async unlockAllConjurations(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) {
            return;
        }
        await AppStateRA.saveGameDB.unlockAllConjurations();
    }

    async unlockAppearances(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.unlockAppearances();
    }

    async unlockRevelioPages(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.unlockRevelioPages();
    }

    async getCollectibles(): Promise<CollectibleItem[]> {
        return AppStateRA.saveGameDB ? AppStateRA.saveGameDB.getCollectibles() : [];
    }

    async addCollectibles(keys: readonly string[]): Promise<number> {
        if (!AppStateRA.saveGameDB) {
            throw new Error('Load a save before marking collectibles as found.');
        }
        return AppStateRA.saveGameDB.addCollectibles(keys);
    }

    async unlockWandHandles(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.unlockWandHandles();
    }

    async unlockCollectionTraits(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.unlockTraits();
    }

    // --- Lock All Methods (Abilities) ---

    async lockFastTravelPoints(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        for (const lockItem of FastTravelLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.updateLockState({ LockID: lockItem.LockID, LockValue: '1', RecordExists: true });
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.insertUpdateMapItem(lockItem.LockID, 8);
        }
    }

    async lockTransfigurationItems(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        for (const lockItem of TransFigurationLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.updateLockState({ LockID: lockItem.LockID, LockValue: '1', RecordExists: true });
        }
    }

    async lockSpells(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        for (const lockItem of SpellLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.updateLockState({ LockID: lockItem.LockID, LockValue: '1', RecordExists: true });
        }
    }

    async lockGear(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        for (const lockItem of GearLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.updateLockState({ LockID: lockItem.LockID, LockValue: '1', RecordExists: true });
        }
    }

    async lockTraits(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        for (const lockItem of TraitLocks) {
            // eslint-disable-next-line no-await-in-loop
            await AppStateRA.saveGameDB.updateLockState({ LockID: lockItem.LockID, LockValue: '1', RecordExists: true });
        }
    }

    // --- Lock All Methods (Collections) ---

    async lockAllConjurations(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.lockAllConjurations();
    }

    async lockAppearances(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.lockAppearances();
    }

    async lockRevelioPages(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.lockRevelioPages();
    }

    async lockWandHandles(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.lockWandHandles();
    }

    async lockCollectionTraits(): Promise<void> {
        if (!AppStateRA.saveGameData || !AppStateRA.saveGameDB) { return; }
        await AppStateRA.saveGameDB.lockTraits();
    }
}

export default new SaveGameManager();
