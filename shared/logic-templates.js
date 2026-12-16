// Ready-made flows for the logic editor. Blank pickers (a door, a track) are left for the GM to fill in:
// the node shows "needs: Door" until then. Our own words throughout.

const n = (id, type, x, y, cfg = {}, wires = [[]], name = '') => ({ id, type, x, y, cfg, wires, name });

export const TEMPLATES = [
  {
    id: 'cursed-door', name: 'Cursed door',
    about: 'Opening the door is fine until someone breaks the seal (/break seal in chat). Then the lights flash red, a scream plays, the opener is told to make a Sanity roll, and you’re asked whether the creature comes.',
    flow: { name: 'Cursed door', nodes: [
      n('door', 't.door', 40, 60, { event: 'open' }, [['seal']], 'Player opens door'),
      n('seal', 'c.var', 280, 60, { scope: 'campaign', name: 'seal broken', rules: [{ op: 'yes' }], otherwise: true }, [['red'], ['calm']], 'Seal broken?'),
      n('calm', 'a.chat', 540, 200, { text: 'The door creaks open. Nothing stirs.', to: 'who', from: 'Narrator' }, [[]], 'Open normally'),
      n('red', 'a.lights', 540, 20, { act: 'lights.flash', look: { color: '#d81e1e' } }, [['scream']], 'Lights red'),
      n('scream', 'a.audio', 780, 20, { act: 'effect.play' }, [['sanity']], 'Play scream'),
      n('sanity', 'a.chat', 1020, 20, { text: '{who}, something is in there with you. Make a Sanity roll.', to: 'all', from: 'Narrator' }, [['ask']], 'Ask for a Sanity roll'),
      n('ask', 'f.gm', 1020, 160, { question: 'Release the creature on {who}?', timeout: 0 }, [['spawn'], []], 'Spawn now?'),
      n('spawn', 'a.chat', 1260, 160, { text: 'Place the creature now (Library ▸ NPCs).', to: 'gm', from: 'Logic' }, [[]], 'Spawn creature'),
      n('break', 't.command', 40, 320, { command: 'break seal' }, [['setseal']], 'Someone breaks the seal'),
      n('setseal', 'a.var', 280, 320, { scope: 'campaign', name: 'seal broken', op: 'yes' }, [['crack']], 'Seal broken'),
      n('crack', 'a.chat', 540, 320, { text: 'The wax seal cracks under {who}’s thumb. Something on the other side goes quiet.', to: 'all', from: 'Narrator' }, [[]]),
    ] },
  },
  {
    id: 'session-opener', name: 'Session opener',
    about: 'When the session begins: candlelight, your opening music, and a welcome in chat a few seconds later.',
    flow: { name: 'Session opener', nodes: [
      n('start', 't.session', 40, 60, {}, [['light']], 'Session begins'),
      n('light', 'a.lights', 280, 60, { act: 'lights.look', look: { color: '#ff9a3c', bri: 45, fx: 'flicker', fade: 3, screen: true } }, [['music']], 'Candlelight'),
      n('music', 'a.audio', 520, 60, { act: 'music.play' }, [['wait']], 'Opening music'),
      n('wait', 'f.delay', 760, 60, { seconds: 5 }, [['hello']]),
      n('hello', 'a.chat', 1000, 60, { text: 'Welcome back. Pull up a chair: the lantern is lit.', to: 'all', from: 'Narrator' }, [['mark']]),
      n('mark', 'a.event', 1240, 60, { event: 'session opened' }, [[]]),
    ] },
  },
  {
    id: 'haunted-room', name: 'Haunted room',
    about: 'Every 10 minutes there’s a 1 in 3 chance of something odd: the lights flicker, a sound plays, or a line appears in chat.',
    flow: { name: 'Haunted room', nodes: [
      n('tick', 't.timer', 40, 60, { mode: 'every', minutes: 10 }, [['chance']], 'Every 10 minutes'),
      n('chance', 'c.chance', 280, 60, { percent: 33 }, [['what'], []], '1 in 3'),
      n('what', 'f.random', 520, 60, { weights: [2, 1, 1] }, [['flicker'], ['sound'], ['line']], 'Something odd'),
      n('flicker', 'a.lights', 760, -40, { act: 'lights.look', look: { color: '#3b4f6b', bri: 25, fx: 'flicker', fade: 1, screen: true } }, [['back']], 'Lights gutter'),
      n('back', 'f.delay', 1000, -40, { seconds: 8 }, [['clear']]),
      n('clear', 'a.lights', 1240, -40, { act: 'lights.clear' }, [[]], 'Back to normal'),
      n('sound', 'a.audio', 760, 80, { act: 'effect.play' }, [[]], 'A creak'),
      n('line', 'a.chat', 760, 200, { text: 'Somewhere above, a floorboard settles. Nobody is up there.', to: 'all', from: 'Narrator' }, [[]]),
    ] },
  },
];
