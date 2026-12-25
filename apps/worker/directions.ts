import type { ApprovedBreakdown, Region } from '../../libs/contracts/index.ts';
import type { Subject } from './build-art.ts';

// FLUX paints whatever a prompt mentions, including things it is told to omit.
// Split the concept text into a setting, a frame finish and one object per
// side, then give each layer only the part it should paint.
const genericProp = /^(?:(left|right)\s+)?(?:subject|prop)$/i;
const noteBreak = /(?<=[.!?])\s+|[;\r\n]+/;
const detailBreak = /\s+(?:with|featuring)\s+/i;
const command = /^(?:and\s+)?(?:add|arrange|cent(?:er|re)|include|keep|place|position|put|set|show)\b\s*/i;
const placementCommand = /^(?:arrange|cent(?:er|re)|place|position|put)\b/i;
const near = '(?:the\\s+)?(?:(?:far|upper|lower)\\s+)*';
const sidePosition = new RegExp(`\\b(?:on|at|to)\\s+${near}(left|right)\\b(?:\\s+side\\b)?(?:\\s+of\\s+the\\s+(?:reel\\s+)?(?:frame|reels?)\\b)?`, 'gi');
const sideLead = new RegExp(`(?:^|,\\s*|\\s+and\\s+)(?:and\\s+)?(?:(left|right)\\s*:\\s*|(?:on|at|to)\\s+${near}(left|right)\\b(?:\\s+side\\b)?`
  + '(?:\\s*,\\s*|\\s+(?=(?:an?|one|the|stands?|sits?|rests?|is|lies)\\b)))', 'gi');
const onePerSide = new RegExp(`(?:[.;,]\\s*|\\s+)one\\s+(?:on|at|to)\\s+${near}(?:left|right)\\b(?:\\s+of\\s+the\\s+reels?)?`
  + `,?\\s+(?:and\\s+)?(?:the\\s+other|one|another)\\s+(?:on|at|to)\\s+${near}(?:left|right)\\b(?:\\s+side\\b)?`, 'gi');
const pairPlacement = new RegExp('\\s*(?:,\\s*)?(?:\\b(?:one|stand|sit|rest|standing|sitting|resting|placed|set)\\s+)?(?:'
  + '\\b(?:on|at|to|in)\\s+(?:the\\s+)?(?:(?:each|either|both|opposite)\\s+(?:(?:far|upper|lower)\\s+)?(?:sides?|corners?|ends?)'
  + '|(?:lower|bottom|front)\\s+corners?)\\b(?:\\s+of\\s+the\\s+(?:reel\\s+)?(?:frame|reels?)\\b)?'
  + '|\\bflank(?:s|ing)?\\s+(?:the\\s+)?(?:[\\w-]+\\s+){0,3}?(?:frame|reels?|opening|scene|sides?)\\b)', 'i');
const flankedBy = /,?\s*\bflanked\s+by\s+([^,.]+)/i;
const pairCount = /\b(?:two|twin|paired|matching|a\s+(?:match(?:ed|ing)\s+)?pair\s+of)\s+/gi;
// "with two statues" names the props even when it gives no position. Features
// of the place that come in twos, or sit somewhere in it, stay in the scenery.
const countedPair = /(?:^(?:and\s+)?|\s+(?:with|and|featuring)\s+)((?:two|twin|(?:a\s+)?(?:match(?:ed|ing)\s+)?pair\s+of)\s+.+)$/i;
const sceneFeature = new RegExp('\\b(?:moon|sun|planet|star|cloud|mountain|peak|hill|cliff|island|valley|river|waterfall|lake|tree|palm|tower|spire|temple|castle'
  + '|house|building|pyramid|bridge|wall|window|door|doorway|arch|gate|column|pillar|level|floor|staircase|path|road|ship|boat|reel|row|rail|frame)(?:e?s)?\\b'
  + '|\\bdistant\\b|\\b(?:in|over|above|behind|beyond|under|beneath|across|along|through|near|by|at)\\b|\\bon\\s+(?:an?|the)\\b', 'i');
const lighting = /\b(?:light|sunlight|moonlight|lighting|illumination|shadows?|glow|highlights?|lit)\b/i;
const placement = /\b(?:centered|centred|flanks?|flanked|in the (?:cent(?:er|re)|middle))\b/i;
const sceneRoles = /\b(?:reels?|slot symbols?|(?:foreground )?props?|foreground (?:objects?|subjects?))\b|\b(?:left|right|frame)\s*:/i;
const layoutNote = new RegExp([
  '^(?:and\\s+)?(?:no|without|leave|remove|separate\\s+(?:both|the)|zoom)\\b',
  '\\b(?:both|all|each|every|either|these|three)\\s+(?:(?:two|three|four|complete|separate|of|the)\\s+)*(?:statues?|props?|objects?|subjects?|bases?)\\b',
  '\\b(?:four|top|bottom|side|lower|upper|left|right|continuous|horizontal|straight|molded|complete|uninterrupted)\\b.*\\b(?:rails?|(?:cross)?bars?|sill)\\b',
  '\\b(?:its|the|an?|empty|clear|rectangular)\\s+(?:[\\w-]+\\s+){0,3}opening\\b',
  '\\b(?:beside|between|from|around|of|and|near)\\s+(?:the\\s+)?(?:reel\\s+|picture\\s+)?frame\\b',
  '\\b(?:full|crisp)\\s+silhouettes?\\b|\\b(?:clean|clear|empty)\\s+(?:gaps?|margins?|space)\\b|\\bseparate\\s+from\\b',
  '^(?:an?\\s+)?(?:open|empty|freestanding)$|\\b(?:image|painting)\\s+edges?\\b|\\binside\\s+the\\s+(?:image|painting)\\b',
].join('|'), 'i');
const underSubjects = /\s+(?:under|around|between|behind|beneath)\s+(?:all|both|each|every)\b.*$/i;
const size = /\b\d+\s*(?:[×x:]|by)\s*\d+\b/gi;
const frameGeometry = /\b(?:opening|aperture|grid|rails?)\b/i;
const frameNoun = /(?<![\p{L}\p{N}-])(?:(?:reel|picture)\s+)?frame(?:\s+rails)?(?![\p{L}\p{N}-])/iu;
const frameAdjectives = /^(?:[\p{L}\p{N}'’-]+\s+){0,8}$/u;
const frameRelation = /\b(?:beside|near|next|in|on|at|to|of|for|above|beneath|under|around|between|and|or)\b/i;
const frameStyle = /\b(?:arched|ornate|decorative|rectangular|carved|engraved|gilded|lacquered|wooden|metal|golden)\b/i;
const materials = '(?:acrylic|alabaster|brass|bronze|ceramic|chrome|copper|enamel|glass|gold|iron|ivory|jade|lacquer|marble|oak|pearl|porcelain|silver|steel|stone|wood)';
const frameMaterial = new RegExp(`\\b${materials}[.!?]?$`, 'i');
const pairedMaterials = new RegExp(`\\b(${materials})\\s+and\\s+(?=${materials}\\b)`, 'gi');
const frameOrnament = /^(?:[\p{L}\p{N}'’-]+\s+){0,4}(?:beading|carvings?|filigree|gears?|inlays?|moldings?|ornaments?|portholes?|reliefs?|scrollwork|studs?|trim)\b/iu;
const artStyle = new RegExp('\\b(?:(?!(?:an?|in|of|the|with)\\s)[\\p{L}-]+\\s+){1,2}styled?\\b'
  + '|\\b(?:polished\\s+)?cartoon(?:y|ish)?(?:\\s+realism)?\\b|\\b(?:ukiyo-e|watercolou?r|gouache|pixel[ -]art|ink[ -]wash|low[ -]poly|photo-?realis(?:m|tic)'
  + '|art (?:deco|nouveau)|screen[ -]print|oil painting|comic[ -]book|anime|claymation|paper[ -]cut)\\b', 'iu');

type Sides = Record<'left' | 'right', string | undefined>;

function compositionDetail(text: string) {
  return placementCommand.test(text) || text.search(sidePosition) >= 0 || placement.test(text) || sceneRoles.test(text)
    || layoutNote.test(text) || (frameGeometry.test(text) && text.search(size) >= 0);
}

function subjectName(text: string) {
  let subject = text.trim().replace(/^[,:\s]+/, '').replace(/^(?:and|with)\s+/i, '');
  // "Keep just two props: a lamp" introduces the object after its colon.
  subject = subject.slice(subject.lastIndexOf(':') + 1).trim().replace(command, '')
    .replace(/^(?:stands?|sits?|rests?|is|lies)\s+/i, '').replace(/^(?:just|only|exactly)\s+/i, '')
    .replace(/^((?:(?:an?|one|the)\s+)?)separate\s+/i, '$1').replace(/^\p{Lu}(?=[\p{Ll}\s])/u, first => first.toLowerCase())
    .replace(/[,.!?\s]+$/, '')
    .replace(/\s+(?:stands?|standing|sits?|sitting|rests?|resting|is|lies)(?:\s+(?:on|upon)\s+the\s+[\w-]+)?$/i, '');
  return subject && !lighting.test(subject.split(detailBreak)[0]!) && !compositionDetail(subject) ? subject : undefined;
}

function singular(noun: string) {
  if (/(?:ss|us|is)$/i.test(noun)) return noun;
  return noun.replace(/ies$/i, 'y').replace(/(ss|sh|ch|x|zz)es$/i, '$1').replace(/(?<=[a-z])s$/i, '');
}

// Both sides share the identity of a matched pair. Each prop paints one of it.
function pairMember(text: string) {
  const plural = subjectName(text.replace(pairCount, '').trim().replace(/^(?:(?:an?|one|the|separate|distinct|identical|matching|individual)\s+)+/i, ''));
  if (!plural) return;
  const [, head = '', tail = ''] = /^(.*?)((?:\s+(?:on|atop|upon|with|of|in|that|which|holding|from|made|under)\b.*)?)$/is.exec(plural) ?? [];
  const one = (noun: string) => (/^[aeiou]/i.test(noun) ? 'an ' : 'a ') + noun.replace(/[\w-]+$/, singular);
  // Each member of the pair stands on one base of its own.
  return one(head) + tail.replace(/^(\s+(?:that|which))\s+are\b/i, '$1 is')
    .replace(/^(\s+(?:on|atop|upon)\s+)((?!(?:an?|the|its|their)\b)[\w\s-]*s)$/i, (_, on: string, base: string) => on + one(base));
}

function takePair(note: string) {
  const flanked = flankedBy.exec(note);
  if (flanked) {
    return { rest: note.slice(0, flanked.index) + note.slice(flanked.index + flanked[0].length), subject: pairMember(flanked[1]!) };
  }
  const placed = pairPlacement.exec(note);
  if (!placed) return;
  const before = note.slice(0, placed.index);
  const counted = [...before.matchAll(pairCount)].at(-1)?.index;
  const details = [...before.matchAll(/\s+(?:with|featuring)\s+|,\s*(?:and\s+)?|\s+and\s+/gi)].at(-1);
  const start = counted ?? (details ? details.index + details[0].length : 0);
  const subject = pairMember(before.slice(start));
  const lead = before.slice(0, start).replace(/[,\s]*(?:\b(?:and|with|featuring|add|show|place|put|keep)\s+)?$/i, '');
  return { rest: lead + note.slice(placed.index + placed[0].length), subject };
}

function takeSides(note: string, opening: boolean): { rest: string; sides: Sides } {
  const sides: Sides = { left: undefined, right: undefined };
  const leads = [...note.matchAll(sideLead)];
  for (const [i, match] of leads.entries()) {
    const side = (match[1] ?? match[2])!.toLowerCase() as keyof Sides;
    sides[side] ??= subjectName(note.slice(match.index + match[0].length, leads[i + 1]?.index));
  }
  const text = note.slice(0, leads[0]?.index);
  let rest = '', start = 0;
  for (const match of text.matchAll(sidePosition)) {
    const before = text.slice(start, match.index);
    start = match.index + match[0].length;
    // Only the opening sentence sets the scene "with" its objects. Elsewhere
    // "with" describes the object, as it does before a finite verb.
    const finite = /\s(?:stands?|sits?|rests?|is|lies)(?:\s+(?:on|upon)\s+the\s+[\w-]+)?\s*$/i.test(before);
    const phrase = [...before.matchAll(/,\s*(?:and\s+)?(?=(?:an?|one|the)\s)/gi)].at(-1);
    let from = phrase ? phrase.index + phrase[0].length : 0;
    if (opening && !finite && !command.test(before.slice(from))) {
      const detail = [...before.slice(from).matchAll(/\s+(?:with|featuring)\s+/gi)].at(-1);
      if (detail) from += detail.index + detail[0].length;
    }
    sides[match[1]!.toLowerCase() as keyof Sides] ??= subjectName(before.slice(from));
    const kept = before.slice(0, from).replace(/[,\s]*(?:\b(?:and|with|featuring)\s*)?$/i, '');
    if (kept && !command.test(kept)) rest += kept;
    else if (kept) rest += kept.replace(/^(?:and\s+)?(?:keep|show)\s+/i, '');
  }
  return { rest: rest + text.slice(start), sides };
}

function finishDetail(text: string) {
  const detail = text.replace(/^(?:and\s+)?(?:with\s+)?/i, '');
  const head = detail.split(/\s+(?:of|from|with|featuring)\s+/i, 1)[0]!;
  return !compositionDetail(detail) && (frameMaterial.test(head) || frameOrnament.test(head));
}

function framePhrase(clause: string) {
  const noun = frameNoun.exec(clause);
  if (!noun) return;
  const before = clause.slice(0, noun.index);
  const after = clause.slice(noun.index + noun[0].length);
  const boundary = [...before.matchAll(/\s+(?:with|featuring|behind)\s+/gi)].at(-1);
  const start = boundary ? boundary.index + boundary[0].length : 0;
  const adjectives = before.slice(start);
  // A noun phrase may follow the setting. Reject descriptive verbs, compounds
  // and references where a different object is positioned beside the frame.
  if (!frameAdjectives.test(adjectives) || frameRelation.test(adjectives.replace(pairedMaterials, '$1 '))
    || /^\s+(?:an?|the)\b/i.test(after)) return;
  const identified = noun[0].toLowerCase() !== 'frame' || /^\s*:/.test(after) || /^(?:an?|the)\s+/i.test(adjectives)
    || frameStyle.test(adjectives) || frameMaterial.test(adjectives.trimEnd());
  if (!identified) return;
  const joins = [...after.matchAll(/\s+and\s+/gi)];
  const companion = joins.find((match, i) => !finishDetail(after.slice(match.index + match[0].length, joins[i + 1]?.index)));
  const end = companion ? noun.index + noun[0].length + companion.index : clause.length;
  return { setting: clause.slice(0, boundary?.index ?? 0), finish: clause.slice(start, end),
    companion: companion && after.slice(companion.index + companion[0].length) };
}

function readNote(note: string) {
  const setting: string[] = [];
  const finish: string[] = [];
  let pair: string | undefined;
  let afterFrame = false;
  const directed = placementCommand.test(note);
  for (const clause of note.replace(command, value => directed ? '' : value).split(/,\s*/)) {
    const phrase = framePhrase(clause);
    if (phrase) {
      if (phrase.setting && !directed) setting.push(phrase.setting);
      finish.push(phrase.finish);
      if (phrase.companion && phrase.companion.search(pairCount) === 0) pair = pairMember(phrase.companion);
      afterFrame = true;
    } else if (afterFrame && finishDetail(clause)) {
      finish.push(clause);
    } else if (!directed) {
      const counted = countedPair.exec(clause);
      const subject = counted && !sceneFeature.test(counted[1]!) ? pairMember(counted[1]!) : undefined;
      if (subject) pair ??= subject;
      setting.push(subject ? clause.slice(0, counted!.index) : clause);
      afterFrame = false;
    }
  }
  return { setting: contextNote(setting), finish: finish.join(', '), pair };
}

function contextNote(clauses: string[]) {
  return clauses.map(part => {
    const details = part.trim().replace(underSubjects, '').split(detailBreak);
    const lead = details[0]!;
    const theme = lead.replace(/\b\d+-reels?\s+/gi, '')
      .replace(/\s+reels?\s+(?=(?:in|at|under|amid)\b)/gi, ' style ');
    if (theme !== lead) details[0] = theme.replace(/\s+slot\b/i, '');
    const conflict = details.findIndex(compositionDetail);
    const appearance = conflict < 0 ? details.length === 1 ? details[0]! : [details[0], part.trim().replace(underSubjects, '')
      .slice(lead.length)].join('') : details.slice(0, conflict).join(' with ');
    return appearance.replace(size, '').replace(/\s+slot(?:\s+(?:game|scene|backdrop))?(?=[.!?]?$)/i, '').replace(/\s{2,}/g, ' ').trim();
  }).filter(part => /[\p{L}\p{N}]/u.test(part)).join(', ');
}

export function readDirection(direction: string) {
  const setting: string[] = [];
  const finish: string[] = [];
  const sides: Sides = { left: undefined, right: undefined };
  let pair: string | undefined;
  const notes = direction.replace(onePerSide, ', one on each side').split(noteBreak).map(note => note.trim()).filter(Boolean);
  for (const [index, note] of notes.entries()) {
    if (/^(?:no|without|remove)\b/i.test(note)) continue;
    const matched = takePair(note);
    if (matched) pair ??= matched.subject;
    const placed = takeSides(matched?.rest ?? note, index === 0);
    sides.left ??= placed.sides.left;
    sides.right ??= placed.sides.right;
    const layer = readNote(placed.rest.replace(/^[,\s]+/, ''));
    pair ??= layer.pair;
    if (layer.setting) setting.push(layer.setting);
    if (layer.finish) finish.push(layer.finish.replace(size, '').replace(/\s{2,}/g, ' ').trim());
  }
  return { setting: setting.map((text, i) => i < setting.length - 1 && !/[.!?]$/.test(text) ? text + '.' : text).join(' '), finish: finish.join(' '), left: sides.left ?? pair, right: sides.right ?? pair, pair };
}

function borrowsContext(label: string) {
  return label.split(/\s+/).length <= 4 && !/[,;\r\n]|[.!?]\s+/.test(label);
}

export function sceneryDirection(name: string, artDirection: string) {
  const label = name.trim();
  // Only short labels borrow the concept's setting. Descriptive names stand alone.
  const setting = borrowsContext(label) ? readDirection(artDirection).setting : '';
  return 'Paint an empty, unobstructed scenic environment edge to edge, with continuous ground and open foreground. '
    + 'Omit foreground subjects, frames, reels, slot symbols, signage and text.'
    + (/^(background|scenery)$/i.test(label) ? '' : `\nApproved background: ${label}.`)
    + (setting ? `\nSetting, palette, lighting and style reference (use only details compatible with this layer): ${setting}` : '');
}

export function frameDirection(name: string, region: Region, opening: ApprovedBreakdown['grid']['opening'], artDirection: string) {
  const label = name.trim();
  const named = !/^(reel )?frame$/i.test(label);
  const { x, y, width, height } = opening;
  const left = x - region.x, top = y - region.y;
  const right = region.width - left - width, bottom = region.height - top - height;
  const finish = named ? '' : readDirection(artDirection).finish;
  return 'Paint one isolated, straight-on rectangular reel frame with four complete rails and all outer edges in view. '
    + `Its single empty central opening has a ${width}:${height} width-to-height ratio. `
    + `In a ${region.width} by ${region.height} crop, place the opening ${left} pixels from the left and ${top} from the top. `
    + `Fit the rail thicknesses to the approved margins of ${top} top, ${right} right, ${bottom} bottom and ${left} left pixels. `
    + 'Align all four inner rails to the opening edges. '
    + 'Use a plain solid neutral backdrop, also visible through the opening. '
    + 'Omit scenery, props, reels, symbols and text.'
    + (named ? `\nApproved frame: ${label}.` : '')
    + (finish ? `\nFrame material and ornament reference: ${finish}` : '');
}

export function propDirection({ name, region }: Pick<Subject, 'name' | 'region'>, artDirection: string, primary: boolean) {
  const label = name.trim().replace(/[.!?]+$/, '');
  const generic = genericProp.exec(label);
  const direction = readDirection(artDirection);
  const side = generic?.[1]?.toLowerCase() as keyof Sides | undefined;
  const identity = generic ? side ? direction[side] : direction.pair : label;
  const style = artStyle.exec(artDirection)?.[0];
  // A name that states its own style overrides the concept's.
  const medium = !generic && artStyle.test(label) ? 'Game asset illustration'
    : (style ? style.charAt(0).toUpperCase() + style.slice(1) + (/styled?$/i.test(style) ? '' : ' style') : 'Stylized painted')
      + ' game asset illustration';
  // An image model cannot choose a subject. Name a concrete object for it.
  const keepsake = primary ? 'one freestanding ornamental object' : 'one decorated vessel with a lid and a wide foot';
  return `${medium} of ${identity ?? keepsake}. `
    + 'One single object, shown whole from its top to its base, centered with clear empty space on every side, '
    + `its ${region.width > region.height ? 'width' : 'height'} filling three quarters of the image, `
    + 'isolated on a plain flat light gray studio backdrop.'
    + (!identity && direction.setting ? ` It is a keepsake that symbolizes this theme: ${direction.setting}` : '');
}
