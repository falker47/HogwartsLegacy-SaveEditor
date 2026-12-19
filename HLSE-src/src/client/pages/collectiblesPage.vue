<script setup lang="ts">
  import { computed, onBeforeMount, ref } from 'vue';
  import SaveGameManager from '../managers/saveGame';
  import { COLLECTIBLE_TYPES, GUIDE_VIDEOS, CollectibleItem } from '../resources/collectibles';

  const items = ref<CollectibleItem[]>([]);
  const selected = ref<string[]>([]);
  const typeFilter = ref<string | null>(null);
  const regionFilter = ref<string | null>(null);
  const missingOnly = ref(true);
  const message = ref('');
  const showMessage = ref(false);

  async function refreshData() {
    items.value = await SaveGameManager.getCollectibles();
    selected.value = [];
  }
  onBeforeMount(refreshData);

  const detectable = computed(() => items.value.filter(item => item.status !== 'undetectable'));
  const foundCount = computed(() => detectable.value.filter(item => item.status === 'found').length);
  const regions = computed(() => [...new Set(items.value.map(item => item.region))].sort());
  const typeOptions = COLLECTIBLE_TYPES.map(info => ({ title: info.label, value: info.type }));

  // Per-type totals change only when the save is reread; the filters only narrow the shown rows.
  const totals = computed(() => COLLECTIBLE_TYPES.map(info => {
    const all = items.value.filter(item => item.type === info.type);
    return {
      ...info,
      all,
      found: all.filter(item => item.status === 'found').length,
      undetectable: all.length > 0 && all.every(item => item.status === 'undetectable'),
      addable: all.filter(item => item.addable).map(item => item.key)
    };
  }).filter(group => group.all.length > 0));

  const groups = computed(() => totals.value
    .filter(group => !typeFilter.value || group.type === typeFilter.value)
    .map(group => ({
      ...group,
      shown: group.all.filter(item => (!regionFilter.value || item.region === regionFilter.value)
        && (!missingOnly.value || item.status === 'missing'))
    })));

  async function add(keys: string[]) {
    try {
      const count = await SaveGameManager.addCollectibles(keys);
      message.value = `${count} marked as found. Download to write them to the save.`;
      await refreshData();
    } catch (error) {
      message.value = error instanceof Error ? error.message : String(error);
    }
    showMessage.value = true;
  }

  // In the manager the Python bridge opens the browser (catalog ids only); standalone, a new tab.
  function openGuide(item: CollectibleItem) {
    const videoId = GUIDE_VIDEOS[item.video as number];
    const api = (window as any).pywebview?.api;
    if (api?.open_guide_video) {
      api.open_guide_video(videoId, item.time);
    } else {
      window.open(`https://www.youtube.com/watch?v=${videoId}&t=${item.time}s`, '_blank', 'noopener');
    }
  }
</script>

<template>
  <div class="d-flex flex-column ma-5">
    <v-card class="mb-5 bg-grey-darken-4">
      <v-card-title class="text-h5 d-flex">
        Collectibles
        <v-spacer />
        <span class="text-body-1">{{ foundCount }} / {{ detectable.length }} found</span>
      </v-card-title>
      <v-card-subtitle>
        Find what you are missing, with a guide video. Locations and videos come from Legilimens by Malin001.
      </v-card-subtitle>
      <v-card-text>
        <v-alert type="info" variant="tonal" class="mb-4">
          <strong>Add</strong> marks Field Guide pages as found: they count in the Guide and leave the map.
          It grants no XP or other rewards. Other types are listed only.
          Changes are written when you <strong>Download</strong>.
        </v-alert>
        <div class="d-flex flex-wrap ga-4 align-center">
          <v-select v-model="typeFilter" :items="typeOptions" label="Type" clearable density="compact"
            hide-details style="max-width: 320px" />
          <v-select v-model="regionFilter" :items="regions" label="Region" clearable density="compact"
            hide-details style="max-width: 260px" />
          <v-switch v-model="missingOnly" label="Missing only" color="secondary" hide-details />
          <v-spacer />
          <v-btn color="secondary" variant="tonal" :disabled="!selected.length" prepend-icon="mdi-check-all"
            @click="add(selected)">
            Add selected ({{ selected.length }})
          </v-btn>
        </div>
      </v-card-text>
    </v-card>

    <v-expansion-panels multiple>
      <v-expansion-panel v-for="group in groups" :key="group.type">
        <v-expansion-panel-title>
          <span class="flex-grow-1">{{ group.label }}</span>
          <span v-if="group.undetectable" class="text-grey me-4">can't be detected in this save</span>
          <span v-else class="me-4">
            {{ group.found }} / {{ group.all.length }}
            <v-icon v-if="group.found === group.all.length" color="success" size="small">mdi-check</v-icon>
          </span>
        </v-expansion-panel-title>
        <v-expansion-panel-text>
          <v-btn v-if="group.addable.length" class="mb-2" size="small" color="secondary" variant="tonal"
            @click="add(group.addable)">
            Add all missing ({{ group.addable.length }})
          </v-btn>
          <div v-if="!group.shown.length" class="text-grey">Nothing to show with these filters.</div>
          <v-list density="compact">
            <v-list-item v-for="item in group.shown" :key="item.key">
              <template v-slot:prepend>
                <v-checkbox-btn v-if="item.addable" v-model="selected" :value="item.key" density="compact" />
                <v-icon v-else :color="item.status === 'found' ? 'success' : 'grey'" class="mx-2">
                  {{ item.status === 'found' ? 'mdi-check-circle' : 'mdi-circle-outline' }}
                </v-icon>
              </template>
              <v-list-item-title>{{ item.region }} {{ item.name }}</v-list-item-title>
              <template v-slot:append>
                <v-btn v-if="item.video !== undefined" size="small" variant="text" prepend-icon="mdi-play"
                  @click="openGuide(item)">Where</v-btn>
              </template>
            </v-list-item>
          </v-list>
        </v-expansion-panel-text>
      </v-expansion-panel>
    </v-expansion-panels>

    <v-snackbar v-model="showMessage" timeout="4000">
      {{ message }}
      <template v-slot:actions>
        <v-btn variant="text" @click="showMessage = false">Close</v-btn>
      </template>
    </v-snackbar>
  </div>
</template>
