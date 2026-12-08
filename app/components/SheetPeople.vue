<script setup lang="ts">
export interface SheetPerson { id: number, name: string, picture: string | null }

defineProps<{
  people: SheetPerson[]
  busy?: Set<number>
  done?: Set<number>
}>()
defineEmits<{ pick: [person: SheetPerson] }>()
</script>

<template>
  <ul class="sheet-people">
    <li v-for="person in people" :key="person.id">
      <button
        type="button"
        class="sheet-person"
        :class="{ done: done?.has(person.id) }"
        :aria-disabled="busy?.has(person.id) || done?.has(person.id) || undefined"
        @click="$emit('pick', person)"
      >
        <span class="sheet-person-picture">
          <PersonPicture :person="person" />
          <AppIcon v-if="done?.has(person.id)" name="check" />
        </span>
        <span class="sheet-person-name">{{ person.name }}</span>
      </button>
    </li>
  </ul>
</template>
