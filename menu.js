'use strict';
// Menus for career modes, shop, challenge links and the one-thumb pad.
(function () {
  const $ = id => document.getElementById(id);
  const make = (tag, text, parent, click) => {
    const node = document.createElement(tag);
    node.textContent = text;
    if (click) node.addEventListener('click', click);
    parent.appendChild(node);
    return node;
  };

  function play(cfg) {
    setMode('duo', true);
    duoNew({ solo: true, wickets: 3, ...cfg });
    $('career').hidden = true;
    $('drills').hidden = $('throws').hidden = true;
    $('practice').className = '';
    layout(true);
  }

  function challenge(overs, seed = Math.floor(Math.random() * 1e9), target = 0, fields = fielderCount) {
    $('fielders').value = fields; fielderCount = fields; $('count').textContent = fields;
    play({ challenge: true, seed, overs, rng: mulberry(seed), target: target || undefined, name: target ? 'Chase' : 'Set a score' });
  }

  addEventListener('storage', () => { if (loadCareer() && !$('career').hidden) shop(); });

  function shop() {
    loadCareer();
    const box = $('career');
    box.textContent = '';
    box.hidden = false;
    const row = title => { const d = make('div', '', box); d.className = 'bar'; make('b', title, d); return d; };

    let r = row('Play');
    SCENARIOS.forEach(s => make('button', s.name, r, () => play(s)));
    make('button', 'Mystery box: 3 overs', r, () => play({ name: 'Mystery box', mystery: true, overs: 3 }));
    make('button', 'Net survival', r, () => play({ name: 'Net survival', wickets: 1, ramp: true, zones: true }));
    make('button', 'Challenge a friend: 2 overs', r, () => challenge(2));
    make('button', 'Challenge a friend: 5 overs', r, () => challenge(5));

    r = row('League');
    if (!league || league.over) {
      if (league) make('span', league.over, r);
      const picked = [];
      make('span', 'Draft 3 batters:', r);
      SQUAD.forEach(p => {
        const b = make('button', p.name, r, () => {
          if (picked.includes(p)) return;
          picked.push(p); b.className = 'on';
          if (picked.length === 3) { league = { squad: picked, match: 0, wins: 0 }; shop(); }
        });
      });
    } else {
      const stage = ['Group 1', 'Group 2', 'Group 3', 'Semi-final', 'Final'][league.match];
      const team = TEAMS[league.match], target = 18 + league.match * 4;
      make('button', `${stage} v ${team}: score ${target} in 2 overs`, r,
        () => play({ name: `${stage} v ${team}`, league: true, squad: league.squad, target, overs: 2 }));
    }

    r = row(`Coins: ${save.coins}`);
    STATS.forEach((name, i) => {
      const level = save.stats[i], cost = 40 * (level + 1);
      const b = make('button', level >= 5 ? `${name} max` : `${name} ${level}/5 (${cost})`, r, () => {
        loadCareer();
        if (save.coins < cost || save.stats[i] !== level) return shop();
        save.coins -= cost; save.stats[i]++; store(); shop();
      });
      b.disabled = level >= 5 || save.coins < cost;
    });

    const items = (title, list, owned, key) => {
      const d = row(title);
      list.forEach((item, i) => {
        const have = save[owned].includes(i);
        const b = make('button', have ? item.name : `${item.name} (${item.cost})`, d, () => {
          loadCareer();
          if (!save[owned].includes(i)) {
            if (save.coins < item.cost) return shop();
            save.coins -= item.cost; save[owned].push(i);
          }
          save[key] = i; store(); shop();
        });
        b.className = save[key] === i ? 'on' : '';
        b.disabled = !have && save.coins < item.cost;
      });
    };
    items('Bats', BATS, 'bats', 'bat');
  }

  window.shareChallenge = function () {
    const c = duo.cfg, mine = duo.score;
    if (c.target) return;              // the chaser has nothing to send on
    const url = `${location.origin}${location.pathname}?seed=${c.seed}&overs=${c.overs}&target=${mine + 1}&f=${fielderCount}&g=${$('venue').value}&w=${opts.weather}`;
    $('share').hidden = false;
    $('link').value = url;
  };

  const portrait = () => window.matchMedia && matchMedia('(orientation:portrait) and (pointer:coarse)').matches;
  function layout(inMatch) {
    $('shots').hidden = !inMatch;
    $('pad').hidden = !portrait();
    const solo = duo && duo.cfg.solo;
    $('p2').hidden = !!solo;
    $('runs').hidden = !inMatch;
    $('help').hidden = !inMatch || !!solo;
    const quick = duo && duo.cfg.quick;
    $('quick').className = quick && inMatch ? 'on' : '';
    if (solo && inMatch) { $('duo').className = ''; $('careerBtn').className = quick ? '' : 'on'; } else $('careerBtn').className = '';
  }
  window.menuLayout = layout;
  window.menuPlay = play;
  window.menuQuick = () => quick();

  const quick = () => play({ quick: true, name: 'Bat until you are out', wickets: 1 });
  $('quick').addEventListener('click', quick);
  $('solo').addEventListener('click', () => { $('career').hidden = true; layout(false); });
  $('duo').addEventListener('click', () => { $('career').hidden = true; layout(true); $('p2').hidden = false; });
  // the panel sits over whatever is being played: opening or closing it never throws an innings away
  window.openCareer = shop;
  $('careerBtn').addEventListener('click', () => { if ($('career').hidden) shop(); else $('career').hidden = true; });

  $('loft').addEventListener('click', () => { opts.loft = !opts.loft; $('loft').textContent = opts.loft ? 'Lofted' : 'Along the ground'; });
  SHOTS.forEach((s, i) => make('option', s.name, $('shot')).value = i);
  $('shot').addEventListener('change', e => { opts.shot = +e.target.value; });
  $('weather').addEventListener('change', e => { opts.weather = e.target.value; });
  $('sound').addEventListener('click', () => {
    opts.sound = !opts.sound;
    $('sound').textContent = opts.sound ? 'Sound on' : 'Sound off';
    if (opts.sound) crowd(0.04); else if (crowdGain) crowdGain.gain.value = 0;
  });
  addEventListener('keydown', e => {
    if (e.key === 'l') $('loft').click();
    if (buttonsOn()) return;            // F and B play the shot there
    if (e.key === 'f') pick('foot', play3.foot === 'front' ? 'none' : 'front');
    if (e.key === 'b') pick('foot', play3.foot === 'back' ? 'none' : 'back');
  });
  function pick(id, value) { $(id).value = value; play3[id] = value; if (id === 'foot' && stance) stance.stepped = false; }
  for (const id of ['foot', 'intent', 'grip', 'camera']) $(id).addEventListener('change', e => { pick(id, e.target.value); e.target.blur(); });
  $('camera').addEventListener('change', e => { prefs.camera = e.target.value; storePrefs(); });
  for (const [key, v] of Object.entries(VENUES)) make('option', v.name, $('venue')).value = key;
  let chosen = 'lords';
  try { chosen = localStorage.getItem('wobbleVenue') || chosen; } catch (e) {}
  const setVenue = key => { if (!Object.prototype.hasOwnProperty.call(VENUES, key)) key = 'lords'; venue = VENUES[key]; $('venue').value = key; try { localStorage.setItem('wobbleVenue', key); } catch (e) {} };
  $('venue').addEventListener('change', e => setVenue(e.target.value));
  setVenue(chosen);
  [0, 1].forEach(p => {
    const list = $('kit' + p);
    KITS.forEach((k, i) => { make('option', k.name, list).value = i; });
    list.value = wearing[p];
    list.addEventListener('change', e => {
      wearing[p] = +e.target.value;
      try { localStorage.setItem('wobbleKits', JSON.stringify(wearing)); } catch (err) {}
    });
  });
  $('aerial').addEventListener('click', () => { aerial = !aerial; $('aerial').textContent = aerial ? 'Back to batting' : 'View ground'; });

  // One thumb: drag on the pad to move the bat
  const pad = $('pad');
  const move = e => {
    const r = pad.getBoundingClientRect();
    if (mode === 'duo') {
      if (stance && duo && duo.phase !== 'live' && !stance.swing)
        stance.aim = { x: -0.8 + (e.clientX - r.left) / r.width * 1.7, y: 1.9 - (e.clientY - r.top) / r.height * 1.85 };
      return;
    }
    mouse.x = 40 + (e.clientX - r.left) / r.width * 340;
    mouse.y = 220 + (e.clientY - r.top) / r.height * 240;
  };
  pad.addEventListener('pointerdown', e => {
    move(e);
    pointer.x = pointer.y = 0;       // a pad tap never counts as aiming on the map
    if (mode === 'duo') duoClick(); else if (state === 'title' || (state === 'over' && wait <= 0)) start();
  });
  pad.addEventListener('pointermove', move);
  layout(false);

  // Opened from a friend's challenge link
  const q = new URLSearchParams(location.search);
  const num = (key, lo, hi) => { const n = Number(q.get(key)); return Number.isInteger(n) && n >= lo && n <= hi ? n : null; };
  const seed = num('seed', 0, 1e9), overs = num('overs', 1, 5), target = num('target', 1, 999), f = num('f', 0, 9);
  if (seed !== null && overs && target && f !== null) {
    if (Object.prototype.hasOwnProperty.call(VENUES, q.get('g'))) { venue = VENUES[q.get('g')]; $('venue').value = q.get('g'); }
    if (['Clear', 'Overcast', 'Dew'].includes(q.get('w'))) { opts.weather = q.get('w'); $('weather').value = opts.weather; }
    challenge(overs, seed, target, f);
  } else quick();
})();
