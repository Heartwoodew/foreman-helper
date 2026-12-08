import { useState } from 'react';
import { mergeIntoProject } from '../lib/project-merge.ts';
import { projectLabel, writeDeviceProjectId } from '../lib/projects.ts';
import { useAppState } from '../state-context.tsx';

/** Pick another project, confirm, then move this project's records onto it. */
export function MergeProject({ sourceId }: { sourceId: string }) {
  const { state, update } = useAppState();
  const source = state.projects.find((project) => project.id === sourceId);
  const others = state.projects.filter((project) => project.id !== sourceId);
  const [targetId, setTargetId] = useState(others[0]?.id ?? '');
  if (!source || others.length === 0) return null;
  const target = others.find((project) => project.id === targetId) ?? others[0];

  function merge() {
    const from = projectLabel(source!);
    const into = projectLabel(target);
    const message = `Merge ${from} into ${into}? Diary, logs, photos, checklists and map marks move across. A day that already has a log is combined. ${from} is then removed.`;
    if (!window.confirm(message)) return;
    writeDeviceProjectId(target.id);
    update((prev) => mergeIntoProject(prev, source!.id, target.id));
    if (window.location.hash.startsWith('#/projects/')) window.location.hash = '#/project';
  }

  return (
    <section className="card stack">
      <h2>Merge into another project</h2>
      <p>
        Moves the diary, logs, photos and map marks from {projectLabel(source)} onto the project you pick, then removes {projectLabel(source)}.
      </p>
      <div className="field">
        <label htmlFor={`merge-target-${source.id}`}>Move into</label>
        <select id={`merge-target-${source.id}`} value={target.id} onChange={(event) => setTargetId(event.target.value)}>
          {others.map((project) => (
            <option key={project.id} value={project.id}>
              {projectLabel(project)}
            </option>
          ))}
        </select>
      </div>
      <button type="button" className="btn danger block" onClick={merge}>
        Merge into another project
      </button>
    </section>
  );
}
