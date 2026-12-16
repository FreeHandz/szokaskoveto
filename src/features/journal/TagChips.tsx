import { useState } from 'react';
import { createTag, toggleTag } from '../../db/journal';
import type { Tag } from '../../db/types';
import { groupTags, TAG_GROUP_ORDER } from './useJournal';

/** Csoportosított címkék, egy koppintással ki-be; a végén „+ új címke”. */
export function TagChips({ tags, selected, date }: { tags: Tag[]; selected: string[]; date: string }) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [group, setGroup] = useState(TAG_GROUP_ORDER[0]);
  const groups = groupTags(tags);

  return (
    <div className="tags" aria-label="Címkék">
      {groups.map(([g, ts]) => (
        <span key={g} className="tag-group" role="group" aria-label={g}>
          <span className="tag-sep" aria-hidden="true" title={g} />
          {ts.map((t) => {
            const on = selected.includes(t.id);
            return (
              <button key={t.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => toggleTag(date, t.id)}>
                {t.name}
              </button>
            );
          })}
        </span>
      ))}
      {adding ? (
        <form
          className="tag-add"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!name.trim()) return;
            const t = await createTag(name, group);
            if (!selected.includes(t.id)) await toggleTag(date, t.id);
            setName('');
            setAdding(false);
          }}
        >
          <input type="text" autoFocus value={name} placeholder="Új címke" maxLength={30} onChange={(e) => setName(e.target.value)} aria-label="Új címke neve" />
          <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Csoport">
            {[...new Set([...TAG_GROUP_ORDER, ...groups.map(([g]) => g)])].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          <button className="btn btn-small btn-primary" type="submit">
            Hozzáadás
          </button>
          <button className="btn btn-small btn-ghost" type="button" onClick={() => setAdding(false)}>
            Mégse
          </button>
        </form>
      ) : (
        <button type="button" className="chip chip-add" onClick={() => setAdding(true)}>
          + új címke
        </button>
      )}
    </div>
  );
}
