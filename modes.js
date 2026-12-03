'use strict';
// Pause menu, last-ball replay, practice, the tutorial, loadouts and rewards.
(function () {
  const $ = id => document.getElementById(id);
  const make = (tag, text_, parent, click) => {
    const node = document.createElement(tag);
    node.textContent = text_;
    if (click) node.addEventListener('click', click);
    parent.appendChild(node);
    return node;
  };
  const fill = (select, entries) => { select.textContent = ''; return entries.map(([value, label]) => { const o = make('option', label, select); o.value = value; return o; }); };
  const inMatch = () => mode === 'duo' && !!duo;
  // keep the keyboard for the game after a button or list has been used
  document.addEventListener('click', e => { const b = e.target.closest && e.target.closest('button'); if (b && e.detail > 0) b.blur(); });
  for (const s of document.querySelectorAll('select')) s.addEventListener('change', () => s.blur());

  // ---------- pause ----------
  function setPaused(on) {
    if (on === paused) return;
    paused = on;
    $('pause').hidden = !on;
    $('pauseSound').textContent = opts.sound ? 'Sound on' : 'Sound off';
    stepKeys.clear();
    if (crowdGain && audio) { if (on) audio.suspend(); else audio.resume(); }
    if (on) $('resume').focus();
  }
  function restart() {
    setPaused(false);
    stopReplay();
    if (inMatch()) {
      const c = duo.cfg;
      if (c.rng) c.rng = mulberry(c.seed);
      duoNew(c);
      if (c.tutorial) coachStart();
    } else if (mode === 'solo') setFielders();
  }
  $('pauseBtn').addEventListener('click', () => setPaused(true));
  $('resume').addEventListener('click', () => setPaused(false));
  $('restart').addEventListener('click', restart);
  $('pauseSound').addEventListener('click', () => { $('sound').click(); $('pauseSound').textContent = $('sound').textContent; if (opts.sound && audio) audio.resume(); });
  addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (e.repeat || e.ctrlKey || e.metaKey || (e.target && e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range')) return;
    if (k === 'p' || k === 'escape') setPaused(!paused);
    else if (k === 'r' && !paused) watchAgain();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden && inMatch() && ['runup', 'bowl', 'live'].includes(duo.phase)) setPaused(true); });

  // Tab goes round the buttons of an open dialog instead of wandering behind it
  function holdFocus(box, e) {
    if (e.key !== 'Tab') return;
    const items = [...box.querySelectorAll('button, input')].filter(n => n.getClientRects().length);
    if (!items.length) return;
    const at = items.indexOf(document.activeElement), step = e.shiftKey ? -1 : 1;
    e.preventDefault();
    items[at < 0 ? 0 : (at + step + items.length) % items.length].focus();
  }
  $('pause').addEventListener('keydown', e => holdFocus($('pause'), e));

  // ---------- names ----------
  const fields = ['name0', 'name1', 'nameBowler'];
  let resumeAfter = false;
  function showRunNames() {
    for (const [i, span] of [...document.querySelectorAll('#runs>span')].entries()) span.firstChild.textContent = batterName(i, `Player ${i + 1}`) + ' ';
  }
  function openNames() {
    resumeAfter = !paused;
    setPaused(true);
    $('pause').hidden = true;                // only the names box on show
    [names.bat[0], names.bat[1], names.bowler].forEach((v, i) => { $(fields[i]).value = v; });
    $('names').hidden = false;
    $('name0').focus();
  }
  function closeNames(save) {
    if (save) {
      const [a, b, bowler] = fields.map(id => cleanName($(id).value));
      names.bat = [a, b]; names.bowler = bowler;
      storeNames(); showRunNames();
    }
    $('names').hidden = true;
    document.activeElement.blur();
    if (resumeAfter) setPaused(false); else $('pause').hidden = !paused;
  }
  $('namesBtn').addEventListener('click', openNames);
  $('cornerNames').addEventListener('click', openNames);
  $('namesCancel').addEventListener('click', () => closeNames(false));
  $('names').querySelector('form').addEventListener('submit', e => { e.preventDefault(); closeNames(true); });
  // typing a name must not play the game (L, F, B, P, R, the space bar and so on)
  for (const kind of ['keydown', 'keyup']) $('names').addEventListener(kind, e => {
    e.stopPropagation();
    if (kind === 'keydown' && e.key === 'Escape') closeNames(false);
    if (kind === 'keydown') holdFocus($('names'), e);
  });
  showRunNames();

  // ---------- replay ----------
  function watchAgain() { if (inMatch()) startReplay(); }
  $('replayBtn').addEventListener('click', watchAgain);

  // ---------- practice and tutorial ----------
  const drill = $('drill');
  fill(drill, [['random', 'Any delivery'], ...DELIVERIES.map(d => [d.name, `${d.name} (${d.kind.toLowerCase()})`])]);
  let drillMode = 'bat';
  function practise(kind = drillMode) {
    drillMode = kind;
    endCoach();
    $('tutorial').className = '';
    if (kind === 'field') window.menuPlay({ fielding: true, name: 'Fielding practice', wickets: 999 });
    else window.menuPlay({ practice: true, name: 'Practice', wickets: 999, drill: drill.value });
    $('drills').hidden = false;
    $('drillBat').className = kind === 'bat' ? 'on' : '';
    $('drillField').className = kind === 'field' ? 'on' : '';
    $('shots').hidden = kind === 'field';
    $('runs').hidden = kind === 'field';
    $('throws').hidden = kind !== 'field';
    $('careerBtn').className = '';
    $('practice').className = 'on';
  }
  $('practice').addEventListener('click', () => practise('bat'));
  $('drillBat').addEventListener('click', () => practise('bat'));
  $('drillField').addEventListener('click', () => practise('field'));
  drill.addEventListener('change', () => {
    if (!inMatch() || !duo.cfg.practice) return;
    duo.cfg.drill = drill.value;
  });

  const throwBar = $('throws');
  [[0, "Striker's end", ['q', 'w', 'e']], [PITCH, "Bowler's end", ['z', 'x', 'c']]].forEach(([end, label, keys]) => {
    const group = make('span', `${label}: `, throwBar);
    Object.entries(THROWS).forEach(([kind, t], i) => {
      const b = make('button', `${t.name} [${keys[i].toUpperCase()}]`, group);
      onPress(b, () => chooseThrow(kind, end));
      addEventListener('keydown', e => { if (e.key.toLowerCase() === keys[i] && !e.repeat && inMatch() && duo.cfg.fielding) chooseThrow(kind, end); });
    });
  });

  // The tutorial: five short things to do, each one ticked off by doing it
  const LESSONS = [
    [() => buttonsOn() ? '1/5  Tap the pitch (or press space) to be bowled a slow ball.' : '1/5  Click the picture (or press space) to be bowled a slow ball.', () => duo.phase !== 'ready'],
    [() => buttonsOn() ? '2/5  Press Front foot (F) or Back foot (B) just before the ball reaches the bat.' : '2/5  Move to put the white ring on the yellow ring, then click just before the ball gets there.', () => duo.did.contact],
    [() => buttonsOn() ? '3/5  Drag the round joystick (bottom left) to choose where to hit.' : '3/5  Between balls, tap the round field map (top right) to choose where to hit.', () => duo.did.aim],
    ['4/5  Hit another one, then press Run 1 [1].', () => duo.did.run],
    ['5/5  Hit again, press Run 1 [1], then Turn back [4].', () => duo.did.back],
    ['That is it. The coloured strip near the top shows how risky a run is. Press 1 player for a real innings.', () => false]
  ];
  let lesson = -1;
  function coachStart() { lesson = 0; duo.did = {}; showCoach(); }
  function showCoach() {
    $('coach').hidden = lesson < 0;
    if (lesson >= 0) $('coachText').textContent = typeof LESSONS[lesson][0] === 'function' ? LESSONS[lesson][0]() : LESSONS[lesson][0];
    $('coachSkip').textContent = lesson === LESSONS.length - 1 ? 'Play a match' : 'Skip tutorial';
  }
  function endCoach() { lesson = -1; showCoach(); }
  $('tutorial').addEventListener('click', () => {
    window.menuPlay({ tutorial: true, name: 'Tutorial', wickets: 999 });
    $('careerBtn').className = '';
    $('tutorial').className = 'on';
    coachStart();
  });
  $('coachSkip').addEventListener('click', () => { endCoach(); window.menuQuick(); });

  // ---------- settings, rewards and loadouts ----------
  const preset = $('preset');
  fill(preset, Object.entries(PRESETS));
  preset.value = prefs.preset;
  preset.addEventListener('change', () => {
    prefs.preset = preset.value; storePrefs();
    if (!duo) return;
    if (duo.phase === 'ready' && !duo.cfg.challenge && !duo.cfg.fielding) duo.field = newField();
    else cue('New field from the next ball', '#ffd166');
  });
  $('level').value = prefs.level;
  $('level').addEventListener('change', e => {
    prefs.level = e.target.value; storePrefs();
    const aimOnly = prefs.level === 'easy' && !buttonsOn();
    cue(aimOnly ? 'Easy needs the on-screen buttons' : `${prefs.level === 'easy' ? 'Easy' : 'Normal'} from the next ball`, '#ffd166');
  });
  $('trail').value = prefs.trail;
  $('trail').addEventListener('change', e => { prefs.trail = e.target.value; storePrefs(); });
  $('guide').checked = prefs.guide;
  $('guide').addEventListener('change', e => { prefs.guide = e.target.checked; storePrefs(); e.target.blur(); });
  $('standard').checked = rewards.standard;
  $('standard').addEventListener('change', e => { rewards.standard = e.target.checked; storeRewards(); e.target.blur(); });
  for (const [id, key] of [['stance', 'stance'], ['gloves', 'glove'], ['batsound', 'sound']])
    $(id).addEventListener('change', e => { rewards[key] = e.target.value; storeRewards(); });

  function refresh() {
    const locked = (select, kind, names) => {
      fill(select, names.map(n => [n, unlocked(kind, n) ? n : `${n} (locked)`])).forEach(o => { o.disabled = !unlocked(kind, o.value); });
    };
    locked($('stance'), 'stance', STANCES); $('stance').value = rewards.stance;
    locked($('gloves'), 'glove', Object.keys(GLOVES)); $('gloves').value = rewards.glove;
    locked($('batsound'), 'sound', Object.keys(BAT_SOUNDS)); $('batsound').value = rewards.sound;
    [0, 1].forEach(p => {
      if (!unlocked('kit', KITS[wearing[p]].name)) wearing[p] = p ? 3 : 0;
      for (const o of $('kit' + p).options) {
        const k = KITS[+o.value], open_ = unlocked('kit', k.name);
        o.disabled = !open_; o.textContent = open_ ? k.name : `${k.name} (locked)`;
      }
      $('kit' + p).value = wearing[p];
    });
    const goals = $('goals');
    goals.textContent = '';
    make('b', 'Shot challenges:', goals);
    for (const q of GOALS) {
      const have = rewards.progress[q.id] || 0;
      make('span', `${have >= q.need ? '✔' : `${have}/${q.need}`} ${q.text} → ${q.item} ${q.kind}`, goals);
    }
  }
  onUnlock = refresh;

  const LOADOUT = ['shot', 'loft', 'foot', 'intent', 'grip'];
  function saveLoadout(i) {
    rewards.loadouts[i] = { shot: opts.shot, loft: opts.loft, foot: play3.foot, intent: play3.intent, grip: play3.grip,
      bat: save.bat, stance: rewards.stance, glove: rewards.glove, sound: rewards.sound, kit: wearing[0] };
    storeRewards(); loadoutBar();
  }
  function useLoadout(i) {
    const l = rewards.loadouts[i];
    if (!l) return;
    if (Number.isInteger(l.shot) && SHOTS[l.shot]) { $('shot').value = l.shot; opts.shot = l.shot; }
    if (!!l.loft !== opts.loft) $('loft').click();
    for (const id of ['foot', 'intent', 'grip']) if ([...$(id).options].some(o => o.value === l[id])) { $(id).value = l[id]; play3[id] = l[id]; }
    loadCareer();
    if (save.bats.includes(l.bat)) { save.bat = l.bat; store(); }
    if (STANCES.includes(l.stance) && unlocked('stance', l.stance)) rewards.stance = l.stance;
    if (own(GLOVES, l.glove) && unlocked('glove', l.glove)) rewards.glove = l.glove;
    if (own(BAT_SOUNDS, l.sound) && unlocked('sound', l.sound)) rewards.sound = l.sound;
    if (Number.isInteger(l.kit) && KITS[l.kit] && unlocked('kit', KITS[l.kit].name)) wearing[0] = l.kit;
    storeRewards(); refresh();
  }
  function loadoutBar() {
    const bar = $('loadouts');
    bar.textContent = '';
    make('b', 'Loadouts:', bar);
    [0, 1, 2].forEach(i => {
      make('button', `Save ${i + 1}`, bar, () => saveLoadout(i));
      make('button', `Use ${i + 1}`, bar, () => useLoadout(i)).disabled = !rewards.loadouts[i];
    });
  }
  loadoutBar();
  refresh();

  // leaving practice or the tutorial for another mode tidies their bars away
  for (const id of ['quick', 'solo', 'duo', 'tutorial']) $(id).addEventListener('click', () => {
    $('drills').hidden = $('throws').hidden = true;
    $('practice').className = '';
    if (id !== 'tutorial') { endCoach(); $('tutorial').className = ''; }
    setPaused(false);
  });

  // a few times a second: tick off tutorial lessons, light up the replay button and read out results
  setInterval(() => {
    const said = !inMatch() ? '' : duo.phase === 'over' ? duo.verdict || '' : duo.msg ? `${duo.msg} Score ${duo.score} for ${duo.wickets}.` : '';
    if ($('announce').textContent !== said) $('announce').textContent = said;
    if (lesson >= 0 && (!duo || !duo.cfg.tutorial)) { endCoach(); $('tutorial').className = ''; }
    if (lesson >= 0 && !paused && LESSONS[lesson][1]()) { lesson++; showCoach(); }
    const can = inMatch() && canReplay();
    $('replayBar').hidden = !(inMatch() && replay);
    $('replayBtn').disabled = !can;
    $('replayBtn').className = can && /^(SIX|FOUR|Bowled|Caught|Run out)/.test(duo.last.why) ? 'on' : '';
  }, 150);
})();
