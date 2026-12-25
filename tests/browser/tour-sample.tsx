import { createRoot } from 'react-dom/client';
import { saffronPictures } from '../../apps/editor/tours/pictures.ts';
import { redesignSample } from '../../apps/editor/tours/redesign.ts';
import { SampleScene } from '../../apps/editor/tours/Sample.tsx';
import { createSample, type Sample } from '../../apps/editor/tours/sample.ts';
import { Button } from '../../libs/ui/index.tsx';

const input = redesignSample(await saffronPictures());
const root = createRoot(document.body.appendChild(document.createElement('div')));
let sample: Sample | undefined;
let count = 0;
function start() {
  sample?.close();
  sample = createSample(input, { confirm: question => window.confirm(question) });
  root.render(<SampleScene key={++count} sample={sample} status={<Button onClick={start}>Start again</Button>} />);
}
start();
