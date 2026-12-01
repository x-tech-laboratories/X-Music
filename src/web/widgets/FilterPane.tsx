// A filter pane: the values of one field, chosen by the user, picked to narrow the library, on X-Libs' FacetPane.

import { useEffect } from 'react'
import { Select } from '@x-tech-laboratories/x-app/web/react/controls'
import { FacetPane, type FacetValue } from '@x-tech-laboratories/x-app/web/react/facet_pane'
import { use_pref } from '@x-tech-laboratories/x-app/web/react/prefs'
import { Rating } from '@x-tech-laboratories/x-app/web/react/rating'
import { use_resource } from '@x-tech-laboratories/x-app/web/react/states'
import { use_store } from '@x-tech-laboratories/x-app/web/react/store'
import type { GroupRow } from '../../shared/types.ts'
import { field, fields_with, rating_to_stars } from '../../shared/fields.ts'
import { sanitize_pane_field } from '../../shared/viewstate.ts'
import { browse, library, results } from '../stores/library.ts'

const FALLBACK_ROW_HEIGHT = 28

// Halon's row height for the density in force, which the pane's virtual rows are drawn at.
function row_height(): number {
  const height = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--row-height'))
  return Number.isFinite(height) && height > 0 ? height : FALLBACK_ROW_HEIGHT
}

// Every field that can group the library, by name, so no field is second class.
const groupable: [string, string][] = fields_with('groupable')
  .map((descriptor): [string, string] => [descriptor.id, descriptor.name])
  .sort((first, second) => first[1].localeCompare(second[1]))

// The pane's rows: values the user can pick, a rating drawn as stars; tracks with no value have no row, since picking none is not a filter.
export function facet_values(field_id: string, groups: readonly GroupRow[]): FacetValue[] {
  return groups.flatMap((group): FacetValue[] => {
    if (group.label === null || group.label === '') return []
    const value = String(group.label)
    if (field_id !== 'rating') return [{ value, count: group.count }]
    return [{ value, count: group.count, label: <Rating value={rating_to_stars(Number(value))} label={`${rating_to_stars(Number(value))} stars`} /> }]
  })
}

export function FilterPane({ field: default_field = 'genre', id = 'pane' }: { field?: string; id?: string }) {
  // What the user last chose wins over the default, while it still names a real field.
  const [remembered, remember] = use_pref<string>(`x-music.pref.pane.${id}.field`, default_field)
  const current = sanitize_pane_field(remembered, default_field)
  const state = use_store(browse)
  const groups = use_resource(() => library.groups_for(current), [current], { watch: results.watch })
  const values = facet_values(current, groups.data ?? [])
  const selected = state.panes[current] ?? []

  // A remembered pick the library no longer holds would hide every track with no row to undo it, so it is let go.
  const offered = new Set(values.map((each) => each.value))
  const gone = groups.status === 'loaded' && selected.some((value) => !offered.has(value))
  useEffect(() => {
    if (gone) void library.set_pane(current, selected.filter((value) => offered.has(value)))
  }, [gone])

  return (
    <FacetPane
      label={field(current).name}
      heading={<Select bare label="Field to browse by" options={groupable} value={current} on_change={remember} />}
      values={values}
      total={(groups.data ?? []).reduce((sum, group) => sum + group.count, 0)}
      selected={selected}
      on_change={(values) => void library.set_pane(current, values)}
      loading={groups.loading}
      error={groups.error}
      on_retry={() => void groups.reload()}
      virtual={{ row_height: row_height() }}
    />
  )
}
