// Build-time only: reuse the web catalog's normalization, translations and stable IDs.
import { lessons, lessonTranslations, version } from '../lib/content';
import { puzzles } from '../lib/puzzles';
import { openings, allOpeningLines } from '../src/features/opening-practice/data/openingData';
import { buildOpeningGraph } from '../src/features/opening-practice/engine/practiceEngine';
const pair = (en:string, vi:string) => ({ en, vi });
const course = lessons.map(({id, chapter, title, steps, hint, why}) => {
  const tr = lessonTranslations[id];
  return {id, chapter:pair(chapter,tr.chapter), title:pair(title,tr.title),
    text:pair(steps[0].text,tr.text), task:pair(steps[1].text,tr.task),
    hint:pair(hint,tr.hint), why:pair(why,tr.why), fen:steps[0].fen, expected:steps[1].move};
});
const tactics = puzzles.map(({title, titleVi, hint, hintVi,...p})=>({...p,title:pair(title,titleVi),hint:pair(hint,hintVi)}));
const variations = allOpeningLines.map(({id,name,nameVi,openingId,rootNodeId,nodes})=>({
  id, name:pair(name,nameVi), openingId, rootNodeId, nodes:nodes.map(n=>n.id)
}));
process.stdout.write(JSON.stringify({version,course,tactics,openings,variations,graph:buildOpeningGraph(allOpeningLines)}));
