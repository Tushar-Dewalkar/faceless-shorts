// Topic-aware $0 local script & scene choreography helpers for Faceless Shorts PC Worker.

const THEME_PATTERNS = [
  {
    id: 'pillow_hygiene',
    re: /\b(pillow|pillowcase|bedsheet|bed|sheets|mattress|laundry|wash|towel|bacteria|dust mite|acne|skin|hygiene)\b/i,
  },
  {
    id: 'yawn_breath',
    re: /\b(yawn|yawning|oxygen|lungs|breathe|breathing|sigh|sleepy|drowsy)\b/i,
  },
  {
    id: 'sleep_brain',
    re: /\b(sleep|insomnia|dream|brain|memory|tired|exhausted|melatonin|nap|night)\b/i,
  },
  {
    id: 'screen_vision',
    re: /\b(phone|screen|scroll|scrolling|doomscroll|blue light|eyes|blink|glasses|social media)\b/i,
  },
  {
    id: 'cardio_caffeine',
    re: /\b(coffee|caffeine|energy drink|heart|heartbeat|blood|adrenaline|pulse|stress|panic|sugar)\b/i,
  },
  {
    id: 'digestion_water',
    re: /\b(stomach|gum|swallow|eat|food|digest|digestion|acid|water|dehydrated|hungry|fasting)\b/i,
  },
  {
    id: 'space_cosmos',
    re: /\b(space|black hole|planet|mars|moon|sun|star|gravity|earth|orbit|asteroid|universe)\b/i,
  },
  {
    id: 'money_finance',
    re: /\b(bank|money|dollar|rich|billion|tax|scam|loan|stock|gold|coin|millionaire|vault)\b/i,
  },
  {
    id: 'survival_hazard',
    re: /\b(power|outage|blackout|fire|earthquake|storm|lightning|flood|cold|freeze|heat|trapped|lost|survive)\b/i,
  },
  {
    id: 'history_event',
    re: /\b(history|war|king|queen|empire|ship|london|1666|rome|ancient|plane|mystery|vanished|disappeared)\b/i,
  },
];

export function detectTheme(text) {
  for (const t of THEME_PATTERNS) {
    if (t.re.test(text)) return t.id;
  }
  return 'science_general';
}

function cleanSubject(topic) {
  let s = topic
    .trim()
    .replace(/^(what happens if|what if|why do we|why do people|why do|why does|how did|how does|the story of)\s+/i, '')
    .replace(/[?!.]+$/, '')
    .trim();
  if (!s || /^(you|we|they|people)\b/i.test(s)) return 'this';
  return s;
}

function fitToDuration(lines, duration) {
  const target = duration <= 20 ? 6 : duration <= 35 ? 9 : duration <= 45 ? 11 : lines.length;
  if (lines.length <= target) return lines;
  const headCount = Math.max(2, target - 2);
  const head = lines.slice(0, headCount);
  const lastHead = head[head.length - 1];
  if (lastHead && lastHead.endsWith(',')) {
    head[head.length - 1] = lastHead.slice(0, -1) + '.';
  }
  return [...head, ...lines.slice(-2)];
}

export function generateTopicLines(topic, duration) {
  const clean = topic.trim().replace(/\s+/g, ' ');
  const firstChunk = clean.split(/\r?\n|(?<=[.!?])\s+/)[0].trim();
  const isQuestion = /\?$/.test(firstChunk) || /^(what|why|how)\b/i.test(firstChunk);
  const hook = isQuestion ? firstChunk.replace(/[?!.]*$/, '?') : `Here is what really happens with ${cleanSubject(firstChunk)}.`;
  const theme = detectTheme(clean);

  const banks = {
    pillow_hygiene: [
      hook,
      'Every night while you sleep, your face sheds dead skin cells and natural oils,',
      'soaking straight into the cotton fibers beneath your cheek.',
      'Warm sweat turns that pillowcase into a thriving incubator,',
      'where microscopic dust mites and bacteria multiply rapidly.',
      'Within just one week, the surface holds more germs than a bathroom doorknob.',
      'Pressing your face against that buildup clogs your pores overnight,',
      'triggering sudden breakouts, itchiness, and morning allergy sniffles.',
      'Even your hair oils feed the colony while the fabric looks clean.',
      'Swap it for a fresh pillowcase every seven days,',
      'and wash it in hot water so your skin actually rests clean.',
      'Sometimes the easiest glow-up starts right under your head.',
      'Fresh fabric tonight means calmer skin tomorrow.',
    ],
    yawn_breath: [
      hook,
      'For decades people thought you yawn simply because your lungs need extra oxygen,',
      'yet scientists proved that theory completely wrong.',
      'You actually yawn because your brain is running too warm.',
      'When you feel bored, stressed, or exhausted, brain temperature creeps upward.',
      'Stretching your jaw wide pulls cool room air across blood vessels in your mouth,',
      'while speeding up your heart rate to pump cooler blood upstairs.',
      'Even seeing someone else yawn triggers mirror neurons inside your cortex,',
      'keeping the whole group alert and synced together.',
      'Cool your brain down with cold water or deep nose breathing,',
      'and that sudden urge to yawn vanishes almost immediately.',
      'Your body was never lazy, it was just running its own cooling fan.',
      'Try paying attention right now without triggering one yourself.',
    ],
    sleep_brain: [
      hook,
      'Skipping even one night of proper sleep flips your brain into survival mode.',
      'Your prefrontal cortex slows down first, blurring focus and reaction speed,',
      'while your amygdala fires harder, making small problems feel huge.',
      'Deep sleep is the only window when brain cells shrink slightly,',
      'letting cleansing fluid wash out toxic proteins left behind all day.',
      'Without that nightly rinse, stress hormones spike before sunrise,',
      'and your short-term memory stops saving fresh details.',
      'Even caffeine only hides the fatigue signal without fixing the debt.',
      'Protect seven to eight hours in a cool, dark room,',
      'so tomorrow your brain runs sharp instead of running on fumes.',
      'Sleep is not lost time, it is the maintenance crew.',
      'Turn off the bright lights early tonight and feel the difference.',
    ],
    screen_vision: [
      hook,
      'Staring closely at a glowing screen cuts your normal blink rate almost in half.',
      'Within twenty minutes, the thin tear film across your eyes begins drying out,',
      'leaving tiny nerve endings irritated and blurry.',
      'At night, bright blue wavelengths trick your retina into thinking it is noon,',
      'blocking melatonin right when your brain expects darkness.',
      'Your focus muscles stay locked at close range for hours,',
      'causing tension headaches right behind your brow.',
      'Follow the twenty-twenty-twenty rule every hour:',
      'look twenty feet away for twenty seconds to relax your eye lenses.',
      'Drop brightness before bed, and let your eyes finally reset.',
      'Small habits protect your vision way better than expensive drops.',
      'Give your eyes a quick window break right after this.',
    ],
    cardio_caffeine: [
      hook,
      'Within ten minutes of your first sip, caffeine slips straight into your bloodstream.',
      'By twenty minutes, it blocks adenosine receptors in your brain,',
      'tricking tiredness signals into hiding instead of disappearing.',
      'Adrenaline rises next, pushing your heart to pump faster,',
      'and sharpening alertness while narrowing tiny blood vessels.',
      'For three to five hours you ride a steady wave of false energy,',
      'even while adenosine keeps piling up quietly behind the dam.',
      'Once the caffeine wears off, all that stored fatigue crashes at once,',
      'leaving your mood flat and your focus scattered.',
      'Wait ninety minutes after waking before your first cup,',
      'and you avoid the afternoon crash completely.',
      'Timing beats an extra shot every single day.',
    ],
    digestion_water: [
      hook,
      'Seconds after you take a bite or sip, smooth muscles push it down your esophagus.',
      'Even before it lands, your stomach starts swirling hydrochloric acid,',
      'strong enough to break down tough fibers and kill stray microbes.',
      'Special digestive enzymes rush in to slice nutrients into tiny molecules,',
      'while thick mucus shields your stomach lining from digesting itself.',
      'Next, everything passes through twenty feet of winding intestine,',
      'where millions of microscopic villi pull water and fuel into your blood.',
      'Drink steady water throughout the day and chew slowly,',
      'so digestion stays smooth instead of causing bloated cramps.',
      'Your gut operates like a quiet chemistry lab every single meal.',
      'Take care of what goes in, and your energy follows fast.',
      'What feels simple on your plate takes hours of precision inside.',
    ],
    space_cosmos: [
      hook,
      'Out beyond Earth atmosphere, silence is total because there is no air for sound.',
      'Gravity twists straight paths into giant cosmic orbits,',
      'while radiation sweeps across empty space unchecked.',
      'Without a pressurized suit, water boils off your tongue in seconds,',
      'not from heat, but from near-zero surrounding pressure.',
      'Near massive stars or black holes, gravity bends time itself,',
      'slowing every ticking second compared to clocks back on Earth.',
      'Sunlight still races past at nearly three hundred thousand kilometers per second,',
      'yet even at light speed, crossing between galaxies takes millions of years.',
      'Everything you see above tonight already happened long ago,',
      'making the night sky a living time machine.',
      'Space proves how wild physics gets outside our tiny blue bubble.',
    ],
    money_finance: [
      hook,
      'Most people focus on one headline number and completely miss the hidden loophole.',
      'In big deals and everyday budgets, tiny rules decide who wins or loses,',
      'because fees, interest, and timing quietly compound behind closed doors.',
      'Wait one extra month on bad debt and interest stacks on itself,',
      'while steady saving flips that exact math in your favor.',
      'Smart operators always read the fine print before signing anything,',
      'spotting clauses everyone else rushes right past.',
      'Whether it is a clever bank deal or a daily habit,',
      'knowing how value moves puts you steps ahead of the crowd.',
      'Follow the incentives first, and the whole story suddenly makes sense.',
      'Money rarely disappears by accident, it just follows the rules.',
      'Always check the numbers twice before you say yes.',
    ],
    survival_hazard: [
      hook,
      'In the first sixty seconds of any emergency, panic burns more energy than the danger.',
      'Step one: stop moving, breathe slowly, and lock onto your safest exit.',
      'Never waste battery brightness early, conserve your phone on low power mode.',
      'Step two: protect shelter, drinking water, and body heat before darkness hits,',
      'because exposure drains strength faster than hunger ever will.',
      'Keep your shoes on near glass or debris, and leave hazardous rooms fast.',
      'Step three: check simple landmarks and signal steadily instead of wandering blind,',
      'making it ten times easier for help to spot you.',
      'Preparation turns scary surprises into calm, clear steps.',
      'Knowing these three moves ahead of time can save a bad night.',
      'Stay sharp, check twice, and never guess in the dark.',
      'Calm beats speed every single time.',
    ],
    history_event: [
      hook,
      'At first it looked like an ordinary morning nobody would even write down.',
      'Yet one tiny decision triggered a chain reaction across the entire map.',
      'Messengers raced along dusty roads while leaders underestimated the warning,',
      'letting small sparks turn into a historic turning point within hours.',
      'By nightfall, crowds gathered in the streets as rumors outran the truth,',
      'and the old rules stopped working overnight.',
      'Records locked away in archives later revealed the real mistake,',
      'proving how one overlooked detail changed everything.',
      'History rarely flips from giant speeches alone,',
      'it usually pivots on a moment everyone ignored at the start.',
      'Follow the map closely, and the whole puzzle snaps into view.',
      'One spark, one map, and a story still told centuries later.',
    ],
    science_general: [
      hook,
      `Wait until you see what actually happens behind the scenes of ${cleanSubject(firstChunk)}.`,
      'At the start, your intuition guesses one simple outcome,',
      'yet nature pulls a sneaky twist nobody expects.',
      'Within moments, tiny invisible forces begin building up pressure,',
      'shifting the balance step by step right beneath the surface.',
      'Cross one hidden tipping point and everything accelerates fast,',
      'flipping a quiet routine into a dramatic chain reaction.',
      'Then a natural built-in safety switch kicks in to restore order,',
      'protecting the system before things go too far.',
      'Look closer at the clock and the pattern suddenly makes sense.',
      `That is why ${cleanSubject(firstChunk)} is way wilder than people think.`,
      'Once you know the secret behind it, you notice it everywhere.',
    ],
  };

  const chosen = banks[theme] || banks.science_general;
  return fitToDuration(chosen, duration);
}

/**
 * Picks a distinct Canvas visual scene name for each narration line in `inside-out`,
 * ensuring rich variety and NO consecutive duplicate scenes.
 */
export function pickInsideOutScenes(lines, topic) {
  const full = `${topic} ${lines.map((l) => l.text).join(' ')}`.toLowerCase();
  const theme = detectTheme(full);

  const pools = {
    pillow_hygiene: ['bedroom', 'microbes', 'clock_cal', 'myth_fact', 'wash', 'hero_react'],
    yawn_breath: ['yawn', 'lungs_xray', 'brain', 'heart', 'myth_fact', 'hero_react'],
    sleep_brain: ['bedroom', 'brain', 'eye_zoom', 'heart', 'clock_cal', 'screen_night', 'wash'],
    screen_vision: ['screen_night', 'eye_zoom', 'brain', 'clock_cal', 'myth_fact', 'hero_react'],
    cardio_caffeine: ['heart', 'brain', 'clock_cal', 'myth_fact', 'eye_zoom', 'hero_react'],
    digestion_water: ['hero_react', 'food_xray', 'stomach_acid', 'myth_fact', 'clock_cal', 'wash'],
    space_cosmos: ['space', 'clock_cal', 'brain', 'myth_fact', 'hero_react'],
    money_finance: ['money', 'clock_cal', 'myth_fact', 'hero_react'],
    survival_hazard: ['screen_night', 'myth_fact', 'clock_cal', 'heart', 'bedroom', 'hero_react'],
    history_event: ['clock_cal', 'myth_fact', 'money', 'hero_react'],
    science_general: ['hero_react', 'brain', 'heart', 'clock_cal', 'myth_fact', 'eye_zoom'],
  };
  const pool = pools[theme] || pools.science_general;

  const pickPreferred = (lineText, idx) => {
    const line = lineText.toLowerCase();
    if (/\b(swallow|chew|gum|stomach|acid|digest|gut|enzyme|meal)\b/.test(line)) {
      return /\b(acid|stomach|enzyme|digest)\b/.test(line) ? 'stomach_acid' : 'food_xray';
    }
    if (/\b(prefrontal|amygdala|brain|neuron|cortex|memory|temperature|warm)\b/.test(line)) return 'brain';
    if (/\b(blur|blurring|focus|eye|eyes|blink|retina|tear|vision|lenses)\b/.test(line)) return 'eye_zoom';
    if (/\b(heart|pulse|blood|adrenaline|caffeine|pump|vessel|stress|survival)\b/.test(line)) return 'heart';
    if (/\b(dust mite|bacteria|germ|microbe|colony|pore|skin cell|oil|fiber|soaking|sweat)\b/.test(line)) return 'microbes';
    if (/\b(wash|swap|fresh|clean|rinse|reset|difference|maintenance)\b/.test(line)) return idx === lines.length - 1 ? 'wash' : 'hero_react';
    if (/\b(bright light|phone|screen|blue light|scroll|app)\b/.test(line)) return 'screen_night';
    if (/\b(lungs|oxygen|air|breath)\b/.test(line)) return 'lungs_xray';
    if (/\b(yawn|jaw|cooling fan)\b/.test(line)) return 'yawn';
    if (/\b(minute|hour|hours|four|day|days|week|month|year|clock|time|twenty|seven|sixty|wait|tonight)\b/.test(line)) return 'clock_cal';
    if (/\b(space|planet|orbit|gravity|black hole|sun|star|moon|galaxy|light speed)\b/.test(line)) return 'space';
    if (/\b(bank|money|dollar|fee|interest|debt|saving|price|profit|budget)\b/.test(line)) return 'money';
    if (/\b(myth|wrong|proved|mistake|trick|actually|truth|warning|danger|panic|emergency|slams)\b/.test(line)) return 'myth_fact';
    if (/\b(pillow|pillowcase|bed|sheet|sleep|overnight|night|bedroom|dark|sunrise)\b/.test(line)) return 'bedroom';
    return pool[idx % pool.length];
  };

  const chosen = [];
  for (let i = 0; i < lines.length; i++) {
    let scene = pickPreferred(lines[i].text, i);
    const prev = chosen[i - 1];
    if ((prev && scene === prev) || chosen.slice(-3).includes(scene)) {
      const recent = new Set(chosen.slice(-4));
      scene =
        pool.find((s) => !recent.has(s)) ||
        pool.find((s) => s !== prev && s !== chosen[i - 2]) ||
        pool.find((s) => s !== prev) ||
        'hero_react';
    }
    chosen.push(scene);
  }
  return chosen;
}

export function pickInsideOutScene(lineText, topic, idx, total) {
  const arr = pickInsideOutScenes(Array.from({ length: total }, (_, k) => ({ text: k === idx ? lineText : '' })), topic);
  return arr[idx];
}
