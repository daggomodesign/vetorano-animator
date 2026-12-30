import { TEMPLATES } from '../content/projects';
import { registerAsset } from '../io/assets';
import { saveProject } from '../io/db';
import { makeThumb } from '../core/store';
import type { Project } from '../core/types';

export async function createFromTemplate(id: string, name?: string): Promise<Project> {
  const tp = TEMPLATES.find((x) => x.id === id)!; const { project, assets } = tp.build();
  if (name) project.name = name; project.category = tp.category;
  for (const a of assets ?? []) registerAsset(a);
  return project;
}
export async function persistNew(p: Project) {
  const { persistAssets } = await import('../io/assets'); const b = await persistAssets(p); await saveProject(p, await makeThumb(p), b);
}

export { default } from './Workspace';
