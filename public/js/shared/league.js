// Round robin fixtures (circle method) and the standings that follow from the scores.
export function roundRobin(n) {
  const seats = Array.from({ length: n }, (_, i) => i);
  if (n % 2) seats.push(null);
  const out = [];
  for (let round = 0; round < seats.length - 1; round++) {
    for (let i = 0; i < seats.length / 2; i++) {
      const a = seats[i], b = seats[seats.length - 1 - i];
      if (a !== null && b !== null) out.push([a, b]);
    }
    seats.splice(1, 0, seats.pop());
  }
  return out;
}

export function standings({ players, fixtures }) {
  const rows = players.map(name => ({ name, played: 0, won: 0, lost: 0, diff: 0 }));
  for (const [a, b, sa, sb] of fixtures) {
    if (sa == null) continue;
    for (const [me, mine, theirs] of [[rows[a], sa, sb], [rows[b], sb, sa]]) {
      me.played++;
      me[mine > theirs ? 'won' : 'lost']++;
      me.diff += mine - theirs;
    }
  }
  return rows.sort((x, y) => y.won - x.won || y.diff - x.diff || x.lost - y.lost || x.name.localeCompare(y.name));
}
